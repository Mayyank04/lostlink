import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { revokeOtherUserSessions } from '@/lib/auth/session';
import { verifyTotp } from '@/lib/auth/mfa';
import { decryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { checkDistributedRateLimit } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const verifySchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Enter a valid 6-digit authenticator code'),
});

/**
 * POST /api/auth/mfa/verify
 * Confirms the user's authenticator app setup and activates TOTP MFA on the account.
 */
export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const rate = await checkDistributedRateLimit(`mfa-verify:${user.id}`, 8, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many MFA verification attempts. Please wait a few minutes.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid code' },
        { status: 400 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, mfaEnabled: true, mfaSecret: true },
    });

    if (dbUser?.mfaEnabled) {
      return NextResponse.json(
        {
          error: 'Multi-factor authentication is already active on this account.',
          code: 'MFA_ALREADY_ENABLED',
        },
        { status: 409 }
      );
    }

    if (!dbUser?.mfaSecret) {
      return NextResponse.json(
        { error: 'MFA setup has not been started. Initiate setup first.' },
        { status: 400 }
      );
    }

    const decrypted = decryptEvidence(dbUser.mfaSecret) as { secret?: string };
    const totpResult = decrypted?.secret
      ? verifyTotp(parsed.data.code, decrypted.secret)
      : { valid: false as const };
    if (!totpResult.valid) {
      return NextResponse.json(
        { error: 'Invalid authenticator code. Please check your device clock and try again.' },
        { status: 400 }
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { mfaEnabled: true },
    });

    // Security fix (L-2): Revoke sibling sessions on other devices when MFA is enabled
    await revokeOtherUserSessions(user.id, req).catch(() => {});

    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'MFA_ENABLED',
        resourceType: 'USER',
        resourceId: user.id,
      },
    });

    return NextResponse.json({
      success: true,
      mfaEnabled: true,
      message: 'Multi-factor authentication is now active on your account.',
    });
  } catch (error) {
    return errorResponse(error);
  }
}
