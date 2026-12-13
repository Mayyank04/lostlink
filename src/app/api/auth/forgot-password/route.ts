import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { getAppBaseUrl } from '@/lib/config/env';
import { sendPasswordResetEmail, EmailDeliveryError } from '@/lib/email/provider';
import { verifyTurnstileToken } from '@/lib/security/turnstile';
import { logger } from '@/lib/logger';
import { UserStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const forgotSchema = z.object({
  email: z.string().trim().email('Valid email required').toLowerCase(),
  turnstileToken: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const ipRate = await checkDistributedRateLimit(`forgot:ip:${ip}`, 5, 5 * 60 * 1000);
    if (!ipRate.allowed) {
      return NextResponse.json(
        {
          error: ipRate.unavailable
            ? 'Password recovery service is temporarily unavailable. Please try again shortly.'
            : 'Too many requests. Please wait a few minutes before requesting another reset.',
        },
        { status: ipRate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = forgotSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: 'Valid email required' }, { status: 400 });
    }

    const { email, turnstileToken } = result.data;

    const turnstile = await verifyTurnstileToken(turnstileToken, ip);
    if (!turnstile.verified) {
      return NextResponse.json(
        { error: turnstile.error || 'Human verification check failed.' },
        { status: 400 }
      );
    }

    // Per-email limit prevents distributed token-invalidation / email-bombing DoS
    const emailRate = await checkDistributedRateLimit(`forgot:email:${email}`, 3, 15 * 60 * 1000);
    if (!emailRate.allowed) {
      return NextResponse.json(
        {
          error: emailRate.unavailable
            ? 'Password recovery service is temporarily unavailable. Please try again shortly.'
            : 'A reset link was recently requested for this email. Please check your inbox or wait a few minutes.',
        },
        { status: emailRate.unavailable ? 503 : 429 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, email: true, status: true },
    });

    if (user && user.status === UserStatus.ACTIVE) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 60 minutes

      await prisma.passwordResetToken.deleteMany({
        where: { email },
      });

      const createdToken = await prisma.passwordResetToken.create({
        data: {
          email,
          token: hashedToken,
          expiresAt,
        },
      });

      const resetUrl = `${getAppBaseUrl(req)}/auth/reset-password?token=${encodeURIComponent(rawToken)}`;

      try {
        await sendPasswordResetEmail({
          to: email,
          resetUrl,
          expiryMinutes: 60,
        });
      } catch (err) {
        // Delete un-delivered token so the system never pretends an email was sent
        await prisma.passwordResetToken.delete({ where: { id: createdToken.id } }).catch(() => {});
        if (err instanceof EmailDeliveryError) {
          return NextResponse.json(
            { error: err.message, code: err.code },
            { status: err.statusCode }
          );
        }
        throw err;
      }

      await prisma.auditLog
        .create({
          data: {
            actorId: user.id,
            action: 'PASSWORD_RESET_REQUESTED',
            resourceType: 'USER',
            resourceId: user.id,
            ipAddress: ip,
          },
        })
        .catch(() => {});

      logger.info('Password reset email dispatched', { userId: user.id });
    }

    // Uniform response protects against account enumeration
    return NextResponse.json({
      success: true,
      message: 'If an active account matches that email address, password reset instructions have been sent.',
    });
  } catch (error) {
    logger.error('Forgot password error', error);
    return NextResponse.json(
      { error: 'Failed to process password reset request' },
      { status: 500 }
    );
  }
}
