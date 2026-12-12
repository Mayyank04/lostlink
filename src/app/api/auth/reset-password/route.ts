import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/auth/password';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { logger } from '@/lib/logger';
import { UserStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const resetSchema = z.object({
  token: z.string().trim().min(16, 'Reset token is required').max(256),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must not exceed 128 characters'),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`reset-pass:ip:${ip}`, 8, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Password reset service is temporarily unavailable. Please try again shortly.'
            : 'Too many password reset attempts. Please wait 15 minutes before trying again.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = resetSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Invalid input' },
        { status: 400 }
      );
    }

    const { token, password } = result.data;
    const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

    const resetToken = await prisma.passwordResetToken.findUnique({
      where: { token: hashedToken },
    });

    if (!resetToken || resetToken.consumedAt || resetToken.expiresAt < new Date()) {
      if (resetToken && resetToken.expiresAt < new Date()) {
        await prisma.passwordResetToken.delete({ where: { id: resetToken.id } }).catch(() => {});
      }
      return NextResponse.json(
        { error: 'Invalid or expired password reset link' },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: resetToken.email },
      select: { id: true, status: true },
    });

    if (!user || user.status !== UserStatus.ACTIVE) {
      return NextResponse.json(
        { error: 'Invalid or expired password reset link' },
        { status: 400 }
      );
    }

    const newHash = await hashPassword(password);

    const completed = await prisma.$transaction(async (tx) => {
      // Atomic single-use claim on reset token prevents concurrent replay race
      const consumed = await tx.passwordResetToken.updateMany({
        where: {
          id: resetToken.id,
          consumedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { consumedAt: new Date() },
      });

      if (consumed.count === 0) {
        return false;
      }

      await tx.user.update({
        where: { id: user.id },
        data: {
          passwordHash: newHash,
          mustChangePassword: false,
        },
      });

      // Revoke all active sessions across all devices and purge all reset tokens for this email
      await tx.session.deleteMany({
        where: { userId: user.id },
      });

      await tx.passwordResetToken.deleteMany({
        where: { email: resetToken.email },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          action: 'PASSWORD_RESET_COMPLETED',
          resourceType: 'USER',
          resourceId: user.id,
          ipAddress: ip,
        },
      });

      return true;
    });

    if (!completed) {
      return NextResponse.json(
        { error: 'This password reset link has already been used or has expired.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Password has been reset successfully. Please sign in with your new password.',
    });
  } catch (error) {
    logger.error('Reset password error', error);
    return NextResponse.json({ error: 'Failed to reset password' }, { status: 500 });
  }
}
