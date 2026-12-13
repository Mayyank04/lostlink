import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, isCollegeAdminFor, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit } from '@/lib/auth/rateLimit';
import { broadcastConversationPing } from '@/lib/realtime/supabaseRealtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const sendMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(2000, 'Message cannot exceed 2000 characters'),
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
        participants: true,
        claim: { include: { item: { select: { collegeId: true } } } },
        item: { select: { collegeId: true } },
      },
    });

    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const isParticipant = conversation.participants.some((p) => p.userId === user.id);
    const collegeId =
      conversation.collegeId || conversation.claim?.item.collegeId || conversation.item?.collegeId;
    const isCollegeAdmin = Boolean(collegeId) && isCollegeAdminFor(user, collegeId!);

    if (!isParticipant && !isCollegeAdmin) {
      return NextResponse.json(
        { error: 'You are not authorized to view messages in this conversation.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const rawLimit = parseInt(searchParams.get('limit') || '50', 10);
    const rawOffset = parseInt(searchParams.get('offset') || '0', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 50;
    const offset = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0;
    const cursor = searchParams.get('cursor') || undefined;

    const [total, messages] = await Promise.all([
      prisma.message.count({ where: { conversationId: id } }),
      prisma.message.findMany({
        where: { conversationId: id },
        include: {
          sender: { select: { id: true, name: true, image: true, role: true } },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : { skip: offset }),
        take: limit,
      }),
    ]);

    if (isParticipant) {
      await prisma.conversationParticipant.updateMany({
        where: { conversationId: id, userId: user.id },
        data: { lastReadAt: new Date() },
      });
    }

    const otherParticipants = conversation.participants.filter((p) => p.userId !== user.id);
    const otherLastRead = otherParticipants[0]?.lastReadAt || null;

    const formatted = messages.map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      senderId: m.senderId,
      senderName: m.sender.name,
      senderRole: m.sender.role,
      senderAvatar: m.sender.image,
      content: m.content,
      isSender: m.senderId === user.id,
      isReadByRecipient:
        m.senderId === user.id && otherLastRead ? m.createdAt <= otherLastRead : false,
      createdAt: m.createdAt.toISOString(),
    }));

    const nextCursor = messages.length === limit ? messages[messages.length - 1]?.id : null;

    return NextResponse.json({
      messages: formatted,
      isBlocked: conversation.participants.some((p) => p.isBlocked),
      nextCursor,
      pagination: {
        total,
        limit,
        offset,
        hasMore: cursor ? Boolean(nextCursor) : offset + limit < total,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const rate = await checkDistributedRateLimit(`msg-send:${user.id}`, 30, 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Message rate limit exceeded. Please pause briefly before sending more messages.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const conversation = await prisma.conversation.findUnique({
      where: { id },
      include: {
        participants: {
          include: { user: { select: { id: true, status: true } } },
        },
      },
    });

    if (!conversation) {
      return NextResponse.json({ error: 'Conversation not found' }, { status: 404 });
    }

    const isParticipant = conversation.participants.some((p) => p.userId === user.id);
    if (!isParticipant) {
      return NextResponse.json(
        { error: 'Only conversation participants can send messages.' },
        { status: 403 }
      );
    }

    if (conversation.participants.some((p) => p.isBlocked)) {
      return NextResponse.json(
        { error: 'Messaging is currently blocked in this conversation.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = sendMessageSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Invalid input' },
        { status: 400 }
      );
    }

    const { content } = result.data;
    const now = new Date();

    const createdMessage = await prisma.$transaction(async (tx) => {
      const msg = await tx.message.create({
        data: {
          conversationId: id,
          senderId: user.id,
          content,
          createdAt: now,
        },
        include: {
          sender: { select: { id: true, name: true, role: true } },
        },
      });

      await tx.conversation.update({
        where: { id },
        data: { updatedAt: now },
      });

      await tx.conversationParticipant.updateMany({
        where: { conversationId: id, userId: user.id },
        data: { lastReadAt: now },
      });

      const otherParticipants = conversation.participants.filter((p) => p.userId !== user.id);
      for (const p of otherParticipants) {
        if (p.user.status === 'ACTIVE') {
          await tx.notification.create({
            data: {
              userId: p.userId,
              type: 'new_message',
              title: `New Message from ${user.name}`,
              message: 'You have a new message in your LostLink item recovery conversation.',
              resourceId: id,
              linkUrl: `/messages?conversationId=${id}`,
            },
          });
        }
      }

      return msg;
    });

    // Metadata-only Supabase Realtime ping (never broadcasts private message text)
    await broadcastConversationPing(id);

    return NextResponse.json(
      {
        message: 'Message sent successfully',
        data: {
          id: createdMessage.id,
          conversationId: createdMessage.conversationId,
          senderId: createdMessage.senderId,
          senderName: createdMessage.sender.name,
          senderRole: createdMessage.sender.role,
          content: createdMessage.content,
          isSender: true,
          createdAt: createdMessage.createdAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
