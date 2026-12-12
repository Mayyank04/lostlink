import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reportSchema = z.object({
  reason: z.string().trim().min(5, 'Please provide a brief reason for reporting this message').max(500),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const rate = await checkDistributedRateLimit(`msg-report:${user.id}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many message reports. Please wait before submitting another.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const message = await prisma.message.findUnique({
      where: { id },
      include: {
        conversation: {
          include: { participants: true, item: { select: { collegeId: true } } },
        },
      },
    });

    if (!message) {
      return NextResponse.json({ error: 'Message not found' }, { status: 404 });
    }

    const isParticipant = message.conversation.participants.some((p) => p.userId === user.id);
    if (!isParticipant) {
      return NextResponse.json(
        { error: 'You are not authorized to report messages outside your conversations.' },
        { status: 403 }
      );
    }

    if (message.senderId === user.id) {
      return NextResponse.json(
        { error: 'You cannot report your own message.' },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = reportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Report reason is required' },
        { status: 400 }
      );
    }

    const existing = await prisma.messageReport.findFirst({
      where: { messageId: id, reporterId: user.id },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: 'You have already reported this message for moderation review.' },
        { status: 409 }
      );
    }

    const report = await prisma.$transaction(async (tx) => {
      const created = await tx.messageReport.create({
        data: {
          messageId: id,
          reporterId: user.id,
          reason: parsed.data.reason,
          status: 'PENDING',
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId:
            message.conversation.collegeId || message.conversation.item?.collegeId || null,
          action: 'MESSAGE_REPORTED',
          resourceType: 'MESSAGE',
          resourceId: id,
          metadata: JSON.stringify({ reportId: created.id }),
        },
      });

      return created;
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Message reported to campus moderators for review.',
        reportId: report.id,
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
