import { NextResponse } from 'next/server';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit } from '@/lib/auth/rateLimit';
import { assertNotInMaintenanceMode } from '@/lib/config/platformSettings';
import { broadcastConversationPing } from '@/lib/realtime/supabaseRealtime';
import {
  extractStorageObjectKeyFromUrl,
  verifyAndActivateStoredFile,
} from '@/lib/storage/objectStorage';
import { authorizeConversationAccess } from '@/server/services/messaging.service';
import {
  recordInAppNotification,
  dispatchExternalAlerts,
  QueuedExternalAlert,
} from '@/server/services/notification.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const sendMessageSchema = z.object({
  content: z
    .string()
    .trim()
    .max(2000, 'Message cannot exceed 2000 characters')
    .optional()
    .default(''),
  attachmentKey: z.string().trim().min(3).max(512).optional().nullable(),
  attachmentUrl: z.string().trim().max(1024).optional().nullable(),
  clientMessageId: z
    .string()
    .trim()
    .min(4)
    .max(80)
    .regex(/^[a-zA-Z0-9._:-]+$/, 'Invalid clientMessageId format')
    .optional(),
});

function formatMessage(
  m: {
    id: string;
    conversationId: string;
    senderId: string;
    content: string;
    clientMessageId: string | null;
    attachmentKey: string | null;
    attachmentMimeType: string | null;
    attachmentSize: number | null;
    createdAt: Date;
    sender: { id: string; name: string; image?: string | null; role: string };
  },
  viewerUserId: string,
  otherLastRead: Date | null
) {
  return {
    id: m.id,
    conversationId: m.conversationId,
    senderId: m.senderId,
    senderName: m.sender.name,
    senderRole: m.sender.role,
    senderAvatar: m.sender.image ?? null,
    content: m.content,
    clientMessageId: m.clientMessageId,
    attachment: m.attachmentKey
      ? {
          key: m.attachmentKey,
          url: `/api/uploads/private?key=${encodeURIComponent(m.attachmentKey)}`,
          mimeType: m.attachmentMimeType || 'image/jpeg',
          size: m.attachmentSize || 0,
        }
      : null,
    isSender: m.senderId === viewerUserId,
    isReadByRecipient:
      m.senderId === viewerUserId && otherLastRead ? m.createdAt <= otherLastRead : false,
    createdAt: m.createdAt.toISOString(),
  };
}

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

    const { isParticipant } = authorizeConversationAccess(user, conversation, {
      allowAdminRead: true,
    });

    const { searchParams } = new URL(req.url);
    const rawLimit = parseInt(searchParams.get('limit') || '50', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 50;
    const beforeCursor = searchParams.get('before') || searchParams.get('cursor') || undefined;
    const afterCursor = searchParams.get('after') || undefined;
    const hasExplicitOffset = searchParams.has('offset') && !beforeCursor && !afterCursor;
    const rawOffset = parseInt(searchParams.get('offset') || '0', 10);
    const offset = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0;
    const shouldMarkRead = isParticipant && searchParams.get('markRead') !== 'false';

    const total = await prisma.message.count({ where: { conversationId: id } });

    let orderedMessages: Array<{
      id: string;
      conversationId: string;
      senderId: string;
      content: string;
      clientMessageId: string | null;
      attachmentKey: string | null;
      attachmentMimeType: string | null;
      attachmentSize: number | null;
      createdAt: Date;
      sender: { id: string; name: string; image: string | null; role: string };
    }> = [];
    let hasMore = false;
    let nextCursor: string | null = null;

    if (afterCursor) {
      // Incremental reconnect / poll sync: fetch only messages strictly newer than `afterCursor`
      const anchor = await prisma.message.findFirst({
        where: { id: afterCursor, conversationId: id },
        select: { id: true, createdAt: true },
      });

      if (anchor) {
        orderedMessages = await prisma.message.findMany({
          where: {
            conversationId: id,
            OR: [
              { createdAt: { gt: anchor.createdAt } },
              { createdAt: anchor.createdAt, id: { gt: anchor.id } },
            ],
          },
          include: {
            sender: { select: { id: true, name: true, image: true, role: true } },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: 100,
        });
      }
      hasMore = false;
      nextCursor = null;
    } else if (hasExplicitOffset) {
      orderedMessages = await prisma.message.findMany({
        where: { conversationId: id },
        include: {
          sender: { select: { id: true, name: true, image: true, role: true } },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: offset,
        take: limit,
      });
      hasMore = offset + orderedMessages.length < total;
      nextCursor = hasMore ? orderedMessages[orderedMessages.length - 1]?.id ?? null : null;
    } else {
      // A-18 fix: reverse-chronological cursor pagination so latest messages (#51+) load first
      // and `?before=<oldestId>` / `?cursor=<oldestId>` cleanly paginates older history.
      const rows = await prisma.message.findMany({
        where: { conversationId: id },
        include: {
          sender: { select: { id: true, name: true, image: true, role: true } },
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...(beforeCursor ? { cursor: { id: beforeCursor }, skip: 1 } : {}),
        take: limit + 1,
      });

      hasMore = rows.length > limit;
      const pageSlice = hasMore ? rows.slice(0, limit) : rows;
      orderedMessages = pageSlice.reverse(); // Chronological ascending for chat thread rendering
      nextCursor = hasMore ? orderedMessages[0]?.id ?? null : null;
    }

    const me = conversation.participants.find((p) => p.userId === user.id);
    if (shouldMarkRead) {
      const hadUnreadIncoming = orderedMessages.some(
        (m) => m.senderId !== user.id && (!me?.lastReadAt || m.createdAt > me.lastReadAt)
      );
      await prisma.conversationParticipant.updateMany({
        where: { conversationId: id, userId: user.id },
        data: { lastReadAt: new Date() },
      });
      if (hadUnreadIncoming) {
        await broadcastConversationPing(id);
      }
    }

    const otherParticipants = conversation.participants.filter((p) => p.userId !== user.id);
    const otherLastRead = otherParticipants[0]?.lastReadAt || null;
    const blockedByMe = Boolean(me?.isBlocked);
    const blockedByOther = otherParticipants.some((p) => p.isBlocked);

    const formatted = orderedMessages.map((m) => formatMessage(m, user.id, otherLastRead));

    return NextResponse.json({
      messages: formatted,
      isBlocked: blockedByMe || blockedByOther,
      blockedByMe,
      blockedByOther,
      recipientLastReadAt: otherLastRead ? otherLastRead.toISOString() : null,
      nextCursor,
      pagination: {
        total,
        limit,
        offset,
        hasMore,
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
    await assertNotInMaintenanceMode(user);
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

    // Keep blocked check BEFORE body validation so blocked attempts always return 403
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

    const { content, attachmentKey, attachmentUrl, clientMessageId } = result.data;

    let resolvedAttachmentKey: string | null = attachmentKey?.trim() || null;
    if (!resolvedAttachmentKey && attachmentUrl) {
      resolvedAttachmentKey = extractStorageObjectKeyFromUrl(attachmentUrl, 'PRIVATE_EVIDENCE');
      if (!resolvedAttachmentKey) {
        return NextResponse.json(
          { error: 'Chat attachments must be uploaded as private files.' },
          { status: 400 }
        );
      }
    }

    if (!content && !resolvedAttachmentKey) {
      return NextResponse.json(
        { error: 'Message cannot be empty unless a private image is attached.' },
        { status: 400 }
      );
    }

    const otherParticipants = conversation.participants.filter((p) => p.userId !== user.id);
    const otherLastRead = otherParticipants[0]?.lastReadAt || null;

    // Idempotent retry lookup: prevents duplicate rows if a timed-out send actually committed
    if (clientMessageId) {
      const existingMsg = await prisma.message.findFirst({
        where: {
          conversationId: id,
          senderId: user.id,
          clientMessageId,
        },
        include: {
          sender: { select: { id: true, name: true, image: true, role: true } },
        },
      });
      if (existingMsg) {
        return NextResponse.json(
          {
            message: 'Message already delivered',
            deduplicated: true,
            data: formatMessage(existingMsg, user.id, otherLastRead),
          },
          { status: 200 }
        );
      }
    }

    // Verify private attachment ownership, tenant scope, and magic bytes before transaction
    let verifiedAttachment: {
      objectKey: string;
      contentType: string;
      fileSize: number;
    } | null = null;
    if (resolvedAttachmentKey) {
      const stored = await verifyAndActivateStoredFile({
        objectKey: resolvedAttachmentKey,
        uploaderId: user.id,
        collegeId,
        expectedVisibility: 'PRIVATE_EVIDENCE',
        allowAlreadyAttachedConversationId: id,
      });
      verifiedAttachment = {
        objectKey: stored.objectKey,
        contentType: stored.contentType,
        fileSize: stored.fileSize,
      };
    }

    const now = new Date();
    const queuedAlerts: QueuedExternalAlert[] = [];

    let createdMessage;
    try {
      createdMessage = await prisma.$transaction(async (tx) => {
        const msg = await tx.message.create({
          data: {
            conversationId: id,
            senderId: user.id,
            content,
            clientMessageId: clientMessageId || null,
            attachmentKey: verifiedAttachment?.objectKey || null,
            attachmentMimeType: verifiedAttachment?.contentType || null,
            attachmentSize: verifiedAttachment?.fileSize ?? null,
            createdAt: now,
          },
          include: {
            sender: { select: { id: true, name: true, image: true, role: true } },
          },
        });

        if (verifiedAttachment) {
          await tx.storedFile.updateMany({
            where: {
              objectKey: verifiedAttachment.objectKey,
              uploaderId: user.id,
              visibility: 'PRIVATE_EVIDENCE',
            },
            data: {
              conversationId: id,
              messageId: msg.id,
              status: 'ATTACHED',
            },
          });
        }

        await tx.conversation.update({
          where: { id },
          data: { updatedAt: now },
        });

        await tx.conversationParticipant.updateMany({
          where: { conversationId: id, userId: user.id },
          data: { lastReadAt: now },
        });

        for (const p of otherParticipants) {
          if (p.user.status === 'ACTIVE') {
            const recorded = await recordInAppNotification(tx, {
              userId: p.userId,
              collegeId,
              type: 'new_message',
              title: `New message from ${user.name}`,
              message: 'You have a new message in your LostLink item recovery conversation.',
              externalSummary:
                'A campus participant sent you a message on LostLink. Sign in to read and reply securely.',
              resourceId: id,
              linkUrl: `/messages?conversationId=${id}`,
              ctaLabel: 'Open conversation',
            });
            if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
          }
        }

        return msg;
      });
    } catch (err) {
      // Handle concurrent duplicate retry hitting partial unique index Message_conv_sender_clientMsgId_key
      if (
        clientMessageId &&
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const existingMsg = await prisma.message.findFirst({
          where: { conversationId: id, senderId: user.id, clientMessageId },
          include: {
            sender: { select: { id: true, name: true, image: true, role: true } },
          },
        });
        if (existingMsg) {
          return NextResponse.json(
            {
              message: 'Message already delivered',
              deduplicated: true,
              data: formatMessage(existingMsg, user.id, otherLastRead),
            },
            { status: 200 }
          );
        }
      }
      throw err;
    }

    // Metadata-only Supabase Realtime ping (never broadcasts private message text)
    await broadcastConversationPing(id);
    if (queuedAlerts.length > 0) {
      await dispatchExternalAlerts(queuedAlerts).catch(() => {});
    }

    return NextResponse.json(
      {
        message: 'Message sent successfully',
        data: formatMessage(createdMessage, user.id, otherLastRead),
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
