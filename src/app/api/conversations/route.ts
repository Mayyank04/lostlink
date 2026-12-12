import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  getVerifiedCollegeIds,
  requireCollegeMembership,
  errorResponse,
} from '@/lib/auth/tenant';
import { checkDistributedRateLimit } from '@/lib/auth/rateLimit';
import { MembershipStatus, UserRole, UserStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createConversationSchema = z.object({
  recipientId: z.string().min(1, 'Recipient ID is required'),
  claimId: z.string().optional().nullable(),
  itemId: z.string().optional().nullable(),
  initialMessage: z.string().trim().max(2000).optional(),
});

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const rawLimit = parseInt(searchParams.get('limit') || '30', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, rawLimit)) : 30;
    const cursor = searchParams.get('cursor') || undefined;

    const conversations = await prisma.conversation.findMany({
      where: {
        participants: {
          some: { userId: user.id },
        },
      },
      include: {
        participants: {
          include: {
            user: { select: { id: true, name: true, role: true } },
          },
        },
        claim: {
          select: {
            id: true,
            referenceNumber: true,
            status: true,
            itemId: true,
          },
        },
        item: {
          select: {
            id: true,
            name: true,
            reportNumber: true,
            status: true,
            category: true,
            images: {
              where: { visibility: 'PUBLIC' },
              take: 1,
              select: { url: true },
            },
          },
        },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          include: {
            sender: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: limit,
    });

    // Compute unread counts in a single batched query instead of N+1
    const unreadByConv = new Map<string, number>();
    if (conversations.length > 0) {
      const convIds = conversations.map((c) => c.id);
      const lastReadMap = new Map<string, Date>();
      for (const conv of conversations) {
        const me = conv.participants.find((p) => p.userId === user.id);
        lastReadMap.set(conv.id, me?.lastReadAt || new Date(0));
      }

      const recentIncoming = await prisma.message.findMany({
        where: {
          conversationId: { in: convIds },
          senderId: { not: user.id },
        },
        select: { conversationId: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 500,
      });

      for (const msg of recentIncoming) {
        const lastRead = lastReadMap.get(msg.conversationId) || new Date(0);
        if (msg.createdAt > lastRead) {
          unreadByConv.set(msg.conversationId, (unreadByConv.get(msg.conversationId) || 0) + 1);
        }
      }
    }

    const formatted = conversations.map((conv) => {
      const me = conv.participants.find((p) => p.userId === user.id);
      const isBlockedByAnyone = conv.participants.some((p) => p.isBlocked);

      const otherParticipants = conv.participants
        .filter((p) => p.userId !== user.id)
        .map((p) => ({
          id: p.user.id,
          name: p.user.name,
          role: p.user.role,
        }));

      const latestMsg = conv.messages[0]
        ? {
            id: conv.messages[0].id,
            content: conv.messages[0].content,
            senderId: conv.messages[0].senderId,
            senderName: conv.messages[0].sender.name,
            createdAt: conv.messages[0].createdAt.toISOString(),
          }
        : null;

      return {
        id: conv.id,
        claimId: conv.claimId,
        itemId: conv.itemId,
        title: conv.title || (conv.item ? conv.item.name : 'Campus Conversation'),
        isBlocked: isBlockedByAnyone,
        blockedByMe: Boolean(me?.isBlocked),
        item: conv.item
          ? {
              id: conv.item.id,
              name: conv.item.name,
              reportNumber: conv.item.reportNumber,
              status: conv.item.status,
              imageUrl: conv.item.images[0]?.url || null,
            }
          : null,
        claim: conv.claim
          ? {
              id: conv.claim.id,
              referenceNumber: conv.claim.referenceNumber,
              status: conv.claim.status,
            }
          : null,
        participants: otherParticipants,
        latestMessage: latestMsg,
        unreadCount: unreadByConv.get(conv.id) || 0,
        createdAt: conv.createdAt.toISOString(),
        updatedAt: conv.updatedAt.toISOString(),
      };
    });

    const nextCursor =
      conversations.length === limit ? conversations[conversations.length - 1]?.id : null;

    return NextResponse.json({ conversations: formatted, nextCursor });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const rate = await checkDistributedRateLimit(`conv-create:${user.id}`, 15, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many conversation requests. Please wait a few minutes.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = createConversationSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Invalid input' },
        { status: 400 }
      );
    }

    const { recipientId, claimId, itemId, initialMessage } = result.data;

    if (recipientId === user.id) {
      return NextResponse.json(
        { error: 'Cannot initiate a conversation with yourself.' },
        { status: 400 }
      );
    }

    const recipient = await prisma.user.findUnique({
      where: { id: recipientId },
      include: {
        memberships: {
          where: { status: MembershipStatus.VERIFIED },
          select: { collegeId: true },
        },
      },
    });

    if (!recipient || recipient.status !== UserStatus.ACTIVE) {
      return NextResponse.json({ error: 'Recipient user does not exist.' }, { status: 404 });
    }

    // STRICT TENANT ISOLATION: Verify shared verified institution (unless platform admin)
    let scopedCollegeId: string | null = null;
    if (user.role !== UserRole.PLATFORM_ADMIN && recipient.role !== UserRole.PLATFORM_ADMIN) {
      const callerColleges = new Set(getVerifiedCollegeIds(user));
      const sharedCollege = recipient.memberships.find((m) => callerColleges.has(m.collegeId));
      if (!sharedCollege) {
        return NextResponse.json(
          { error: 'Cross-institution direct messaging is prohibited.' },
          { status: 403 }
        );
      }
      scopedCollegeId = sharedCollege.collegeId;
    }

    // STRICT OWNERSHIP & TENANT VALIDATION FOR LINKED CLAIM / ITEM
    let title = 'Campus Message';
    let verifiedClaimId: string | null = null;
    let verifiedItemId: string | null = null;

    if (claimId) {
      const claim = await prisma.claim.findUnique({
        where: { id: claimId },
        include: { item: { select: { id: true, name: true, reporterId: true, collegeId: true } } },
      });

      if (!claim) {
        return NextResponse.json({ error: 'Referenced claim not found.' }, { status: 404 });
      }

      requireCollegeMembership(user, claim.item.collegeId);
      const isParticipantOnClaim =
        claim.claimantId === user.id ||
        claim.item.reporterId === user.id ||
        user.role === UserRole.PLATFORM_ADMIN ||
        user.role === UserRole.COLLEGE_ADMIN ||
        user.role === UserRole.COLLEGE_MODERATOR;

      const recipientOnClaim =
        claim.claimantId === recipientId ||
        claim.item.reporterId === recipientId ||
        recipient.role === UserRole.COLLEGE_ADMIN ||
        recipient.role === UserRole.COLLEGE_MODERATOR ||
        recipient.role === UserRole.PLATFORM_ADMIN;

      if (!isParticipantOnClaim || !recipientOnClaim) {
        return NextResponse.json(
          { error: 'You are not authorized to link this claim to a conversation.' },
          { status: 403 }
        );
      }

      verifiedClaimId = claim.id;
      verifiedItemId = claim.itemId;
      scopedCollegeId = claim.item.collegeId;
      title = `Inquiry: ${claim.item.name} (${claim.referenceNumber})`;
    } else if (itemId) {
      const item = await prisma.item.findUnique({
        where: { id: itemId },
        select: { id: true, name: true, reportNumber: true, collegeId: true, isArchived: true },
      });

      if (!item || item.isArchived) {
        return NextResponse.json({ error: 'Referenced item not found.' }, { status: 404 });
      }

      requireCollegeMembership(user, item.collegeId);
      verifiedItemId = item.id;
      scopedCollegeId = item.collegeId;
      title = `Inquiry: ${item.name} (${item.reportNumber})`;
    }

    // Look up existing matching conversation between these exact two users
    const existing = await prisma.conversation.findFirst({
      where: {
        claimId: verifiedClaimId,
        itemId: verifiedItemId,
        AND: [
          { participants: { some: { userId: user.id } } },
          { participants: { some: { userId: recipientId } } },
        ],
      },
      include: {
        participants: {
          include: { user: { select: { id: true, name: true, role: true } } },
        },
      },
    });

    if (existing) {
      if (existing.participants.some((p) => p.isBlocked)) {
        return NextResponse.json(
          { error: 'Messaging is disabled for this conversation.' },
          { status: 403 }
        );
      }

      if (initialMessage && initialMessage.length > 0) {
        await prisma.$transaction(async (tx) => {
          await tx.message.create({
            data: {
              conversationId: existing.id,
              senderId: user.id,
              content: initialMessage,
            },
          });
          await tx.conversation.update({
            where: { id: existing.id },
            data: { updatedAt: new Date() },
          });
          await tx.notification.create({
            data: {
              userId: recipientId,
              type: 'new_message',
              title: `New Message from ${user.name}`,
              message:
                initialMessage.length > 80 ? `${initialMessage.slice(0, 77)}...` : initialMessage,
              resourceId: existing.id,
              linkUrl: `/messages?conversationId=${existing.id}`,
            },
          });
        });
      }

      return NextResponse.json({
        message: 'Conversation retrieved',
        conversation: {
          id: existing.id,
          title: existing.title,
          claimId: existing.claimId,
          itemId: existing.itemId,
        },
      });
    }

    const newConversation = await prisma.$transaction(async (tx) => {
      const conv = await tx.conversation.create({
        data: {
          collegeId: scopedCollegeId,
          claimId: verifiedClaimId,
          itemId: verifiedItemId,
          title,
          participants: {
            create: [
              { userId: user.id, lastReadAt: new Date() },
              { userId: recipientId, lastReadAt: new Date(0) },
            ],
          },
        },
      });

      if (initialMessage && initialMessage.length > 0) {
        await tx.message.create({
          data: {
            conversationId: conv.id,
            senderId: user.id,
            content: initialMessage,
          },
        });

        await tx.notification.create({
          data: {
            userId: recipientId,
            type: 'new_message',
            title: `New Message from ${user.name}`,
            message:
              initialMessage.length > 80 ? `${initialMessage.slice(0, 77)}...` : initialMessage,
            resourceId: conv.id,
            linkUrl: `/messages?conversationId=${conv.id}`,
          },
        });
      }

      return conv;
    });

    return NextResponse.json(
      {
        message: 'Conversation initialized successfully',
        conversation: {
          id: newConversation.id,
          title: newConversation.title,
          claimId: newConversation.claimId,
          itemId: newConversation.itemId,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
