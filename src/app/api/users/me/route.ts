import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { destroySession, revokeAllUserSessions, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updateProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120).optional(),
  phone: z.string().trim().max(24).optional().nullable(),
  department: z.string().trim().max(120).optional().nullable(),
  course: z.string().trim().max(120).optional().nullable(),
  section: z.string().trim().max(32).optional().nullable(),
});

/**
 * GET /api/users/me - Fetch current user's profile and privacy settings
 */
export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    return NextResponse.json({ user });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * PATCH /api/users/me - Update authenticated user's profile fields
 */
export async function PATCH(req: Request) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`profile-update:${user.id}:${ip}`, 15, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many profile updates. Please wait a moment.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid profile update' },
        { status: 400 }
      );
    }

    const { name, phone, department, course, section } = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: user.id },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(phone !== undefined ? { phone } : {}),
          ...(department !== undefined ? { department } : {}),
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          department: true,
          gradYear: true,
          role: true,
        },
      });

      if (user.studentProfile && (department !== undefined || course !== undefined || section !== undefined || phone !== undefined)) {
        await tx.studentProfile.update({
          where: { userId: user.id },
          data: {
            ...(department ? { department } : {}),
            ...(course ? { course } : {}),
            ...(section !== undefined ? { section } : {}),
            ...(phone !== undefined ? { phoneNumber: phone } : {}),
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: 'PROFILE_UPDATED',
          resourceType: 'USER',
          resourceId: user.id,
          ipAddress: ip,
        },
      });

      return updatedUser;
    });

    return NextResponse.json({
      success: true,
      message: 'Profile updated successfully.',
      user: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * DELETE /api/users/me - Privacy-compliant self-service account deletion
 * Deletes user account, active sessions, notifications, and private evidence references.
 */
export async function DELETE(req: Request) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);

    if (user.role === 'PLATFORM_ADMIN') {
      const adminCount = await prisma.user.count({
        where: { role: 'PLATFORM_ADMIN', status: 'ACTIVE' },
      });
      if (adminCount <= 1) {
        return NextResponse.json(
          { error: 'Cannot delete the sole active platform administrator account.' },
          { status: 400 }
        );
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.auditLog.create({
        data: {
          actorId: null,
          action: 'USER_ACCOUNT_DELETED_BY_SELF',
          resourceType: 'USER',
          resourceId: user.id,
          ipAddress: ip,
          metadata: JSON.stringify({ role: user.role, timestamp: new Date().toISOString() }),
        },
      });

      await tx.session.deleteMany({ where: { userId: user.id } });
      await tx.verificationToken.deleteMany({ where: { identifier: user.email } });
      await tx.passwordResetToken.deleteMany({ where: { email: user.email } });
      await tx.user.delete({ where: { id: user.id } });
    });

    await revokeAllUserSessions(user.id).catch(() => {});
    await destroySession(req).catch(() => {});

    const response = NextResponse.json({
      success: true,
      message: 'Your account and associated personal data have been permanently deleted.',
    });

    response.cookies.set(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      expires: new Date(0),
      maxAge: 0,
    });

    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
