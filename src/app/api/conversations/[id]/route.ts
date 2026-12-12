import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, isCollegeAdminFor, errorResponse } from '@/lib/auth/tenant';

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
            images: { where: { visibility: 'PUBLIC' }, take: 1, select: { url: true } },
          },
        },
      },
    });

    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const isParticipant = conversation.participants.some((p) => p.userId === user.id);
    const collegeId =
      conversation.collegeId || conversation.claim?.item.collegeId || conversation.item?.collegeId;
    const isAdmin = Boolean(collegeId) && isCollegeAdminFor(user, collegeId!);

    if (!isParticipant && !isAdmin) {
      return NextResponse.json(
        { error: 'You are not authorized to access this conversation.' },
        { status: 403 }
      );
    }

    const me = conversation.participants.find((p) => p.userId === user.id);

    // Return sanitized view (NEVER exposes privateEvidenceReference, handoverCode, or participant emails!)
    return NextResponse.json({
      conversation: {
        id: conversation.id,
        title: conversation.title,
        claimId: conversation.claimId,
        itemId: conversation.itemId,
        isBlocked: conversation.participants.some((p) => p.isBlocked),
        blockedByMe: Boolean(me?.isBlocked),
        participants: conversation.participants.map((p) => ({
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
        item: conversation.item
          ? {
              id: conversation.item.id,
              name: conversation.item.name,
              reportNumber: conversation.item.reportNumber,
              status: conversation.item.status,
              imageUrl: conversation.item.images[0]?.url || null,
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
 * PATCH /api/conversations/[id] - Block or unblock a conversation
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const body = await req.json().catch(() => null);
    const parsed = blockSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'isBlocked boolean is required' }, { status: 400 });
    }

    const participant = await prisma.conversationParticipant.findUnique({
      where: {
        conversationId_userId: {
          conversationId: id,
          userId: user.id,
        },
      },
    });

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

    await prisma.auditLog
      .create({
        data: {
          actorId: user.id,
          action: parsed.data.isBlocked ? 'CONVERSATION_BLOCKED' : 'CONVERSATION_UNBLOCKED',
          resourceType: 'CONVERSATION',
          resourceId: id,
        },
      })
      .catch(() => {});

    return NextResponse.json({
      success: true,
      isBlocked: parsed.data.isBlocked,
      message: parsed.data.isBlocked
        ? 'Conversation blocked. No further messages can be sent.'
        : 'Conversation unblocked.',
    });
  } catch (error) {
    return errorResponse(error);
  }
}
