import { NextResponse } from 'next/server';
import { z } from 'zod';
import { UserRole } from '@prisma/client';
import { prisma } from '@/lib/db';
import { requireAuth, getVerifiedCollegeIds, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { isMembershipNotificationType } from '@/server/services/notification.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const toggleReadSchema = z.object({
  isRead: z.boolean().optional(),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `notif-read:${user.id}:${getClientIp(req)}`,
      60,
      60 * 1000,
      { failClosed: false }
    );
    if (rateLimited) return rateLimited;

    const { id } = await params;

    let desiredRead = true;
    const contentLength = req.headers.get('content-length');
    const contentType = req.headers.get('content-type') || '';
    if (contentType.includes('application/json') && contentLength !== '0') {
      const body = await req.json().catch(() => null);
      if (body !== null) {
        const parsed = toggleReadSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json({ error: 'Invalid read state payload' }, { status: 400 });
        }
        if (typeof parsed.data.isRead === 'boolean') {
          desiredRead = parsed.data.isRead;
        }
      }
    }

    const existing = await prisma.notification.findFirst({
      where: { id, userId: user.id },
      select: { id: true, collegeId: true, type: true },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
    }

    if (
      user.role !== UserRole.PLATFORM_ADMIN &&
      existing.collegeId &&
      !isMembershipNotificationType(existing.type) &&
      !getVerifiedCollegeIds(user).includes(existing.collegeId)
    ) {
      return NextResponse.json({ error: 'Notification not found' }, { status: 404 });
    }

    await prisma.notification.update({
      where: { id: existing.id },
      data: { isRead: desiredRead },
    });

    return NextResponse.json({
      success: true,
      isRead: desiredRead,
      message: desiredRead ? 'Notification marked as read' : 'Notification marked as unread',
    });
  } catch (error) {
    return errorResponse(error);
  }
}
