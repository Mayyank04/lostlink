import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  getVerifiedCollegeIds,
  requireCollegeMembership,
  isCollegeAdminFor,
  errorResponse,
} from '@/lib/auth/tenant';
import { checkDistributedRateLimit } from '@/lib/auth/rateLimit';
import { assertNotInMaintenanceMode } from '@/lib/config/platformSettings';
import { broadcastConversationPing } from '@/lib/realtime/supabaseRealtime';
import {
  recordInAppNotification,
  dispatchExternalAlerts,
  QueuedExternalAlert,
} from '@/server/services/notification.service';
import { isStaffRole } from '@/server/services/messaging.service';
import { MembershipStatus, Prisma, UserRole, UserStatus } from '@prisma/client';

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
    const requestedCollegeId = searchParams.get('collegeId')?.trim() || undefined;

    if (requestedCollegeId) {
      requireCollegeMembership(user, requestedCollegeId);
    }

    const verifiedCollegeIds = getVerifiedCollegeIds(user);
    if (user.role !== UserRole.PLATFORM_ADMIN && verifiedCollegeIds.length === 0) {
      return NextResponse.json({
        conversations: [],
        nextCursor: null,
        hasMore: false,
        totalUnread: 0,
      });
    }

    const activeCollegeIds = requestedCollegeId ? [requestedCollegeId] : verifiedCollegeIds;

    const tenantScope: Prisma.ConversationWhereInput =
      user.role === UserRole.PLATFORM_ADMIN
        ? requestedCollegeId
          ? {
              OR: [
                { collegeId: requestedCollegeId },
                { item: { collegeId: requestedCollegeId } },
                { claim: { item: { collegeId: requestedCollegeId } } },
              ],
            }
          : {}
        : {
            OR: [
              { collegeId: { in: activeCollegeIds } },
              {
                collegeId: null,
                item: { collegeId: { in: activeCollegeIds } },
              },
              {
                collegeId: null,
                claim: { item: { collegeId: { in: activeCollegeIds } } },
              },
            ],
          };

    const baseWhere: Prisma.ConversationWhereInput = {
      participants: {
        some: { userId: user.id },
      },
      ...tenantScope,
    };

    const rows = await prisma.conversation.findMany({
      where: baseWhere,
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
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: 1,
          include: {
            sender: { select: { id: true, name: true } },
          },
        },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: limit + 1,
    });

    const hasMore = rows.length > limit;
    const conversations = hasMore ? rows.slice(0, limit) : rows;

    // Exact SQL GROUP BY unread counts for current page (eliminates legacy take: 500 truncation bug)
    const unreadByConv = new Map<string, number>();
    if (conversations.length > 0) {
      const convIds = conversations.map((c) => c.id);
      const counts = await prisma.$queryRaw<Array<{ conversationId: string; unreadCount: number }>>`
        SELECT m."conversationId", COUNT(*)::int AS "unreadCount"
        FROM "Message" m
        INNER JOIN "ConversationParticipant" cp
          ON cp."conversationId" = m."conversationId"
          AND cp."userId" = ${user.id}
        WHERE m."conversationId" IN (${Prisma.join(convIds)})
          AND m."senderId" <> ${user.id}
          AND m."createdAt" > cp."lastReadAt"
        GROUP BY m."conversationId"
      `;
      for (const row of counts) {
        unreadByConv.set(row.conversationId, Number(row.unreadCount) || 0);
      }
    }

    // Total unread across all tenant-scoped active conversations (for Navbar / MobileBottomNav badge sync)
    let totalUnread = 0;
    if (user.role === UserRole.PLATFORM_ADMIN && !requestedCollegeId) {
      const [agg] = await prisma.$queryRaw<Array<{ total: number }>>`
        SELECT COUNT(*)::int AS "total"
        FROM "Message" m
        INNER JOIN "ConversationParticipant" cp
          ON cp."conversationId" = m."conversationId"
          AND cp."userId" = ${user.id}
        WHERE m."senderId" <> ${user.id}
          AND m."createdAt" > cp."lastReadAt"
      `;
      totalUnread = Number(agg?.total) || 0;
    } else if (activeCollegeIds.length > 0) {
      const [agg] = await prisma.$queryRaw<Array<{ total: number }>>`
        SELECT COUNT(*)::int AS "total"
        FROM "Message" m
        INNER JOIN "ConversationParticipant" cp
          ON cp."conversationId" = m."conversationId"
          AND cp."userId" = ${user.id}
        INNER JOIN "Conversation" c
          ON c."id" = m."conversationId"
        LEFT JOIN "Item" i ON i."id" = c."itemId"
        LEFT JOIN "Claim" cl ON cl."id" = c."claimId"
        LEFT JOIN "Item" ci ON ci."id" = cl."itemId"
        WHERE m."senderId" <> ${user.id}
          AND m."createdAt" > cp."lastReadAt"
          AND COALESCE(c."collegeId", i."collegeId", ci."collegeId") IN (${Prisma.join(activeCollegeIds)})
      `;
      totalUnread = Number(agg?.total) || 0;
    }

    const formatted = conversations.map((conv) => {
      const me = conv.participants.find((p) => p.userId === user.id);
      const blockedByMe = Boolean(me?.isBlocked);
      const isBlockedByAnyone = conv.participants.some((p) => p.isBlocked);
      const blockedByOther = conv.participants.some((p) => p.userId !== user.id && p.isBlocked);

      const otherParticipants = conv.participants
        .filter((p) => p.userId !== user.id)
        .map((p) => ({
          id: p.user.id,
          name: p.user.name,
          role: p.user.role,
        }));

      const latest = conv.messages[0];
      const latestMsg = latest
        ? {
            id: latest.id,
            content: latest.content,
            hasAttachment: Boolean(latest.attachmentKey),
            senderId: latest.senderId,
            senderName: latest.sender.name,
            createdAt: latest.createdAt.toISOString(),
          }
        : null;

      return {
        id: conv.id,
        collegeId: conv.collegeId,
        claimId: conv.claimId,
        itemId: conv.itemId,
        title: conv.title || (conv.item ? conv.item.name : 'Campus Conversation'),
        isBlocked: isBlockedByAnyone,
        blockedByMe,
        blockedByOther,
        item: conv.item
          ? {
              id: conv.item.id,
              name: conv.item.name,
              reportNumber: conv.item.reportNumber,
              status: conv.item.status,
              category: conv.item.category,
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

    const nextCursor = hasMore ? conversations[conversations.length - 1]?.id ?? null : null;

    return NextResponse.json({
      conversations: formatted,
      nextCursor,
      hasMore,
      totalUnread,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    await assertNotInMaintenanceMode(user);
    const rate = await checkDistributedRateLimit(`conv-create:${user.id}`, 15, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many conversation requests. Please wait a few minutes.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const callerColleges = new Set(getVerifiedCollegeIds(user));
    if (user.role !== UserRole.PLATFORM_ADMIN && callerColleges.size === 0) {
      return NextResponse.json(
        { error: 'Active verified campus membership is required before messaging.' },
        { status: 403 }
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
          select: {
            collegeId: true,
            status: true,
            college: { select: { id: true, status: true, isArchived: true } },
          },
        },
      },
    });

    if (!recipient || recipient.status !== UserStatus.ACTIVE) {
      return NextResponse.json({ error: 'Recipient user does not exist.' }, { status: 404 });
    }

    // STRICT TENANT ISOLATION: Verify shared verified institution (unless platform admin)
    let scopedCollegeId: string | null = null;
    const recipientColleges = new Set(recipient.memberships.map((m) => m.collegeId));
    if (user.role !== UserRole.PLATFORM_ADMIN && recipient.role !== UserRole.PLATFORM_ADMIN) {
      const sharedCollege = recipient.memberships.find((m) => callerColleges.has(m.collegeId));
      if (!sharedCollege) {
        return NextResponse.json(
          { error: 'Cross-institution direct messaging is prohibited.' },
          { status: 403 }
        );
      }
      scopedCollegeId = sharedCollege.collegeId;
    }

    const recipientAsAuth = {
      id: recipient.id,
      role: recipient.role,
      status: recipient.status,
      memberships: recipient.memberships.map((m) => ({
        collegeId: m.collegeId,
        status: m.status,
        college: m.college,
      })),
    } as Parameters<typeof isCollegeAdminFor>[0];

    // STRICT OWNERSHIP & TENANT VALIDATION FOR LINKED CLAIM / ITEM (closes M-4 DM owner check)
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
        isCollegeAdminFor(user, claim.item.collegeId);

      const recipientOnClaim =
        claim.claimantId === recipientId ||
        claim.item.reporterId === recipientId ||
        recipient.role === UserRole.PLATFORM_ADMIN ||
        isCollegeAdminFor(recipientAsAuth, claim.item.collegeId);

      if (!isParticipantOnClaim || !recipientOnClaim) {
        return NextResponse.json(
          { error: 'You are not authorized to link this claim to a conversation.' },
          { status: 403 }
        );
      }

      verifiedClaimId = claim.id;
      verifiedItemId = claim.itemId;
      scopedCollegeId = claim.item.collegeId;
      title = `${claim.item.name} (${claim.referenceNumber})`;
    } else if (itemId) {
      const item = await prisma.item.findUnique({
        where: { id: itemId },
        select: {
          id: true,
          name: true,
          reportNumber: true,
          reporterId: true,
          collegeId: true,
          isArchived: true,
        },
      });

      if (!item || item.isArchived) {
        return NextResponse.json({ error: 'Referenced item not found.' }, { status: 404 });
      }

      requireCollegeMembership(user, item.collegeId);
      if (recipient.role !== UserRole.PLATFORM_ADMIN && !recipientColleges.has(item.collegeId)) {
        return NextResponse.json(
          { error: 'Recipient does not belong to this item’s campus.' },
          { status: 403 }
        );
      }

      // M-4 DM Owner Check: at least one participant must be the item reporter or authorized campus staff
      const callerIsItemOwnerOrStaff =
        user.id === item.reporterId ||
        user.role === UserRole.PLATFORM_ADMIN ||
        isCollegeAdminFor(user, item.collegeId) ||
        (user.role === UserRole.CAMPUS_SECURITY && callerColleges.has(item.collegeId));
      const recipientIsItemOwnerOrStaff =
        recipientId === item.reporterId ||
        recipient.role === UserRole.PLATFORM_ADMIN ||
        isCollegeAdminFor(recipientAsAuth, item.collegeId) ||
        (recipient.role === UserRole.CAMPUS_SECURITY && recipientColleges.has(item.collegeId));

      if (!callerIsItemOwnerOrStaff && !recipientIsItemOwnerOrStaff) {
        return NextResponse.json(
          {
            error:
              'Item inquiries must involve the item reporter or an authorized campus custodian.',
          },
          { status: 403 }
        );
      }

      verifiedItemId = item.id;
      scopedCollegeId = item.collegeId;
      title = `${item.name} (${item.reportNumber})`;
    } else {
      // Unlinked direct conversations require at least one campus/platform staff participant
      const callerStaff = isStaffRole(user.role);
      const recipientStaff = isStaffRole(recipient.role);
      if (!callerStaff && !recipientStaff) {
        return NextResponse.json(
          {
            error:
              'Start student conversations from a campus item listing or ownership claim.',
          },
          { status: 403 }
        );
      }
      if (!scopedCollegeId) {
        scopedCollegeId = Array.from(callerColleges)[0] || Array.from(recipientColleges)[0] || null;
      }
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

    const queuedAlerts: QueuedExternalAlert[] = [];

    if (existing) {
      if (existing.participants.some((p) => p.isBlocked)) {
        return NextResponse.json(
          { error: 'Messaging is disabled for this conversation.' },
          { status: 403 }
        );
      }

      if (initialMessage && initialMessage.length > 0) {
        const now = new Date();
        await prisma.$transaction(async (tx) => {
          await tx.message.create({
            data: {
              conversationId: existing.id,
              senderId: user.id,
              content: initialMessage,
              createdAt: now,
            },
          });
          await tx.conversation.update({
            where: { id: existing.id },
            data: { updatedAt: now },
          });
          await tx.conversationParticipant.updateMany({
            where: { conversationId: existing.id, userId: user.id },
            data: { lastReadAt: now },
          });
          // L-4 Privacy Invariant: NEVER leak raw initialMessage content in notifications/emails/push
          const recorded = await recordInAppNotification(tx, {
            userId: recipientId,
            collegeId: scopedCollegeId || existing.collegeId,
            type: 'new_message',
            title: `New message from ${user.name}`,
            message: 'You have a new message in your LostLink item recovery conversation.',
            externalSummary:
              'A campus participant sent you a message on LostLink. Sign in to read and reply securely.',
            resourceId: existing.id,
            linkUrl: `/messages?conversationId=${existing.id}`,
            ctaLabel: 'Open conversation',
          });
          if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
        });

        await broadcastConversationPing(existing.id);
        if (queuedAlerts.length > 0) {
          await dispatchExternalAlerts(queuedAlerts).catch(() => {});
        }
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

    const now = new Date();
    const newConversation = await prisma.$transaction(async (tx) => {
      const conv = await tx.conversation.create({
        data: {
          collegeId: scopedCollegeId,
          claimId: verifiedClaimId,
          itemId: verifiedItemId,
          title,
          participants: {
            create: [
              { userId: user.id, lastReadAt: now },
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
            createdAt: now,
          },
        });

        // L-4 Privacy Invariant: NEVER embed raw initialMessage text in notifications/emails/push
        const recorded = await recordInAppNotification(tx, {
          userId: recipientId,
          collegeId: scopedCollegeId,
          type: 'new_message',
          title: `New message from ${user.name}`,
          message: 'You have a new message in your LostLink item recovery conversation.',
          externalSummary:
            'A campus participant started a conversation with you on LostLink. Sign in to read and reply securely.',
          resourceId: conv.id,
          linkUrl: `/messages?conversationId=${conv.id}`,
          ctaLabel: 'Open conversation',
        });
        if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
      }

      return conv;
    });

    if (initialMessage && initialMessage.length > 0) {
      await broadcastConversationPing(newConversation.id);
      if (queuedAlerts.length > 0) {
        await dispatchExternalAlerts(queuedAlerts).catch(() => {});
      }
    }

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
