import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, isAdminMfaRequired, errorResponse } from '@/lib/auth/tenant';
import { revokeOtherUserSessions } from '@/lib/auth/session';
import { UserRole } from '@prisma/client';
import { verifyPassword } from '@/lib/auth/password';
import { verifyTotp, verifyRecoveryCode } from '@/lib/auth/mfa';
import { decryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { checkDistributedRateLimit } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const disableSchema = z.object({
  password: z.string().min(1, 'Current password is required'),
  code: z.string().trim().min(6, 'Authenticator code or recovery code is required').max(32),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);

    // Security fix (H-4): Prevent administrators from disabling mandatory MFA in production
    if (
      isAdminMfaRequired() &&
      (user.role === UserRole.PLATFORM_ADMIN || user.role === UserRole.COLLEGE_ADMIN)
    ) {
      return NextResponse.json(
        {
          error:
            'Multi-factor authentication is mandatory for administrator accounts and cannot be disabled.',
          code: 'ADMIN_MFA_MANDATORY',
        },
        { status: 403 }
      );
    }
    const rate = await checkDistributedRateLimit(`mfa-disable:${user.id}`, 6, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many attempts. Please wait before trying again.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = disableSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Password and MFA code are required' },
        { status: 400 }
      );
    }

    const dbUser = await prisma.user.findUnique({
      where: { id: user.id },
      select: {
        id: true,
        passwordHash: true,
        mfaEnabled: true,
        mfaSecret: true,
        mfaRecoveryCodes: true,
      },
    });

    if (!dbUser?.mfaEnabled || !dbUser.mfaSecret) {
      return NextResponse.json({ error: 'MFA is not enabled on this account.' }, { status: 400 });
    }

    if (!dbUser.passwordHash || !(await verifyPassword(dbUser.passwordHash, parsed.data.password))) {
      return NextResponse.json({ error: 'Incorrect password.' }, { status: 401 });
    }

    const decrypted = decryptEvidence(dbUser.mfaSecret) as { secret?: string };
    const codeValid =
      Boolean(decrypted?.secret && verifyTotp(parsed.data.code, decrypted.secret).valid) ||
      verifyRecoveryCode(parsed.data.code, dbUser.mfaRecoveryCodes).valid;

    if (!codeValid) {
      return NextResponse.json({ error: 'Invalid MFA code or recovery code.' }, { status: 400 });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        mfaEnabled: false,
        mfaSecret: null,
        mfaRecoveryCodes: [],
      },
    });

    // Security fix (L-2): Revoke sibling sessions on other devices when MFA is disabled
    await revokeOtherUserSessions(user.id, req).catch(() => {});

    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'MFA_DISABLED',
        resourceType: 'USER',
        resourceId: user.id,
      },
    });

    return NextResponse.json({
      success: true,
      mfaEnabled: false,
      message: 'Multi-factor authentication has been disabled.',
    });
  } catch (error) {
    return errorResponse(error);
  }
}
