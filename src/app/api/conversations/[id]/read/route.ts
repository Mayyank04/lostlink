import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { authorizeConversationAccess } from '@/server/services/messaging.service';
import { broadcastConversationPing } from '@/lib/realtime/supabaseRealtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `conv-read:${user.id}:${getClientIp(req)}`,
      120,
      60 * 1000,
      { failClosed: false }
    );
    if (rateLimited) return rateLimited;

    const { id } = await params;

    const conversation = await prisma.conversation.findUnique({
      where: { id },
      include: {
        participants: true,
        claim: { include: { item: { select: { collegeId: true } } } },
        item: { select: { collegeId: true } },
      },
    });

    if (!conversation) {
      return NextResponse.json(
        { error: 'Conversation not found or you are not a participant.' },
        { status: 404 }
      );
    }

    authorizeConversationAccess(user, conversation, { allowAdminRead: false });

    const now = new Date();
    await prisma.conversationParticipant.updateMany({
      where: {
        conversationId: id,
        userId: user.id,
      },
      data: {
        lastReadAt: now,
      },
    });

    await broadcastConversationPing(id);

    return NextResponse.json({
      success: true,
      lastReadAt: now.toISOString(),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
