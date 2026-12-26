import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { authorizeConversationAccess } from '@/server/services/messaging.service';
import { broadcastConversationPing } from '@/lib/realtime/supabaseRealtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const blockSchema = z.object({
  isBlocked: z.boolean(),
});

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const conversation = await prisma.conversation.findUnique({
      where: { id },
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
            item: {
              select: {
                id: true,
                name: true,
                reportNumber: true,
                collegeId: true,
                status: true,
                category: true,
                images: { where: { visibility: 'PUBLIC' }, take: 1, select: { url: true } },
              },
            },
          },
        },
        item: {
          select: {
            id: true,
            name: true,
            reportNumber: true,
            collegeId: true,
            status: true,
            category: true,
            images: { where: { visibility: 'PUBLIC' }, take: 1, select: { url: true } },
          },
        },
      },
    });

    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    authorizeConversationAccess(user, conversation, { allowAdminRead: true });

    const me = conversation.participants.find((p) => p.userId === user.id);
    const blockedByMe = Boolean(me?.isBlocked);
    const blockedByOther = conversation.participants.some(
      (p) => p.userId !== user.id && p.isBlocked
    );

    const linkedItem = conversation.item || conversation.claim?.item || null;

    // Return sanitized view (NEVER exposes privateEvidenceReference, handoverCode, or participant emails!)
    return NextResponse.json({
      conversation: {
        id: conversation.id,
        title: conversation.title || (linkedItem ? linkedItem.name : 'Campus Conversation'),
        claimId: conversation.claimId,
        itemId: conversation.itemId || linkedItem?.id || null,
        isBlocked: blockedByMe || blockedByOther,
        blockedByMe,
        blockedByOther,
        participants: conversation.participants
          .filter((p) => p.userId !== user.id)
          .map((p) => ({
            id: p.user.id,
            name: p.user.name,
            role: p.user.role,
          })),
        claim: conversation.claim
          ? {
              id: conversation.claim.id,
              referenceNumber: conversation.claim.referenceNumber,
              status: conversation.claim.status,
            }
          : null,
        item: linkedItem
          ? {
              id: linkedItem.id,
              name: linkedItem.name,
              reportNumber: linkedItem.reportNumber,
              status: linkedItem.status,
              category: linkedItem.category,
              imageUrl: linkedItem.images[0]?.url || null,
            }
          : null,
        createdAt: conversation.createdAt.toISOString(),
        updatedAt: conversation.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * PATCH /api/conversations/[id] - Block or unblock a conversation (own participant record only)
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `conv-block:${user.id}:${getClientIp(req)}`,
      20,
      10 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const { id } = await params;

    const body = await req.json().catch(() => null);
    const parsed = blockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'isBlocked boolean is required' }, { status: 400 });
    }

    const conversation = await prisma.conversation.findUnique({
      where: { id },
      include: {
        participants: true,
        claim: { include: { item: { select: { collegeId: true } } } },
        item: { select: { collegeId: true } },
      },
    });

    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const { collegeId } = authorizeConversationAccess(user, conversation, {
      allowAdminRead: false,
    });

    const participant = conversation.participants.find((p) => p.userId === user.id);
    if (!participant) {
      return NextResponse.json(
        { error: 'Only conversation participants can update block settings.' },
        { status: 403 }
      );
    }

    await prisma.conversationParticipant.update({
      where: { id: participant.id },
      data: { isBlocked: parsed.data.isBlocked },
    });

    const refreshedParticipants = await prisma.conversationParticipant.findMany({
      where: { conversationId: id },
      select: { userId: true, isBlocked: true },
    });

    const blockedByMe = parsed.data.isBlocked;
    const blockedByOther = refreshedParticipants.some(
      (p) => p.userId !== user.id && p.isBlocked
    );
    const isBlocked = blockedByMe || blockedByOther;

    await prisma.auditLog
      .create({
        data: {
          actorId: user.id,
          collegeId: collegeId || null,
          action: parsed.data.isBlocked ? 'CONVERSATION_BLOCKED' : 'CONVERSATION_UNBLOCKED',
          resourceType: 'CONVERSATION',
          resourceId: id,
        },
      })
      .catch(() => {});

    await broadcastConversationPing(id);

    return NextResponse.json({
      success: true,
      isBlocked,
      blockedByMe,
      blockedByOther,
      message: parsed.data.isBlocked
        ? 'Conversation blocked. No further messages can be sent.'
        : blockedByOther
        ? 'Your block was removed, but the other participant still has messaging disabled.'
        : 'Conversation unblocked.',
    });
  } catch (error) {
    return errorResponse(error);
  }
}
