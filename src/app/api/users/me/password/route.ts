import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { hashPassword, verifyPassword } from '@/lib/auth/password';
import {
  createSession,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from '@/lib/auth/session';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const changePasswordSchema = z
  .object({
    currentPassword: z.string().max(128).optional(),
    newPassword: z
      .string()
      .min(8, 'New password must be at least 8 characters long.')
      .max(128, 'New password must be 128 characters or fewer.'),
    confirmPassword: z.string().max(128).optional(),
  })
  .refine(
    (data) => !data.confirmPassword || data.newPassword === data.confirmPassword,
    { message: 'New password and confirmation do not match.', path: ['confirmPassword'] }
  );

/**
 * POST /api/users/me/password
 * Changes or sets the authenticated user's password, clears mustChangePassword,
 * revokes all prior sessions, and issues a fresh rotated session cookie.
 */
export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);

    const rate = await checkDistributedRateLimit(`change-password:${user.id}:${ip}`, 8, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Password service temporarily unavailable. Please try again shortly.'
            : 'Too many password change attempts. Please wait 15 minutes before trying again.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = changePasswordSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid password payload.' },
        { status: 400 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, passwordHash: true, mustChangePassword: true },
    });

    if (!dbUser) {
      return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
    }

    if (dbUser.passwordHash) {
      if (!parsed.data.currentPassword) {
        return NextResponse.json(
          { error: 'Current password is required.' },
          { status: 400 }
        );
      }

      const validCurrent = await verifyPassword(dbUser.passwordHash, parsed.data.currentPassword);
      if (!validCurrent) {
        return NextResponse.json(
          { error: 'Current password is incorrect.' },
          { status: 403 }
        );
      }

      if (parsed.data.currentPassword === parsed.data.newPassword) {
        return NextResponse.json(
          { error: 'New password must be different from your current password.' },
          { status: 400 }
        );
      }
    }

    const nextHash = await hashPassword(parsed.data.newPassword);

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash: nextHash,
          mustChangePassword: false,
        },
      });

      // Revoke all existing sessions so stolen tokens cannot survive a password change
      await tx.session.deleteMany({ where: { userId: user.id } });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: dbUser.passwordHash ? 'PASSWORD_CHANGED' : 'PASSWORD_SET',
          resourceType: 'USER',
          resourceId: user.id,
          ipAddress: ip,
          metadata: JSON.stringify({
            clearedMandatoryReset: Boolean(dbUser.mustChangePassword),
          }),
        },
      });
    });

    const { token, expiresAt } = await createSession(user.id, req);

    const response = NextResponse.json({
      success: true,
      message: dbUser.passwordHash
        ? 'Password updated and other active sessions signed out.'
        : 'Password set successfully.',
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(expiresAt));
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
