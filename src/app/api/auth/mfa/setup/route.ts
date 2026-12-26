import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import {
  generateMfaSecret,
  getOtpAuthUri,
  generateRecoveryCodes,
  hashRecoveryCode,
} from '@/lib/auth/mfa';
import { encryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { checkDistributedRateLimit } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/mfa/setup
 * Initiates TOTP multi-factor authentication enrollment for an authenticated user
 * (strongly recommended for University Admins, Moderators, Campus Security, and Platform Admins).
 */
export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const rate = await checkDistributedRateLimit(`mfa-setup:${user.id}`, 5, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many MFA setup requests. Please wait a few minutes.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    // Security fix (H-3): Never silently disable or overwrite an already-enabled MFA configuration
    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { mfaEnabled: true },
    });
    if (dbUser?.mfaEnabled) {
      return NextResponse.json(
        {
          error:
            'Multi-factor authentication is already active on this account. Disable MFA with your password and current authenticator code before re-enrolling.',
          code: 'MFA_ALREADY_ENABLED',
        },
        { status: 409 }
      );
    }

    const secret = generateMfaSecret();
    const recoveryCodes = generateRecoveryCodes(8);
    const hashedCodes = recoveryCodes.map(hashRecoveryCode);
    const encryptedSecret = encryptEvidence({ secret });
    const otpauthUri = getOtpAuthUri(user.email, 'LostLink', secret);

    // Store encrypted secret while keeping mfaEnabled = false until confirmed via /api/auth/mfa/verify
    await prisma.user.update({
      where: { id: user.id },
      data: {
        mfaSecret: encryptedSecret,
        mfaRecoveryCodes: hashedCodes,
        mfaEnabled: false,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'MFA_SETUP_INITIATED',
        resourceType: 'USER',
        resourceId: user.id,
      },
    });

    return NextResponse.json({
      success: true,
      secret,
      otpauthUri,
      recoveryCodes,
      message:
        'Scan this secret in your authenticator app and enter a 6-digit code to activate MFA. Store your recovery codes safely — they will only be shown once.',
    });
  } catch (error) {
    return errorResponse(error);
  }
}
