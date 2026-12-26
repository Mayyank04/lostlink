import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, getCustodyCollegeIds, errorResponse } from '@/lib/auth/tenant';
import { verifyPassword } from '@/lib/auth/password';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { decryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { verifyTotp } from '@/lib/auth/mfa';
import {
  consumeLoginTotpStepAtomically,
  consumeRecoveryCodeAtomically,
} from '@/lib/auth/mfaGuard';
import {
  createSudoToken,
  getSudoCookieOptions,
  getSudoStatus,
  SUDO_COOKIE_NAME,
} from '@/lib/auth/reauth';
import { UserRole } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reauthSchema = z.object({
  currentPassword: z.string().min(1, 'Administrator password is required.').max(128),
  totpCode: z.string().trim().max(32).optional(),
});

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const status = getSudoStatus(req, user);
    return NextResponse.json({
      success: true,
      sudoActive: status.active,
      sudoExpiresAt: status.expiresAt,
      viaFreshSession: status.viaFreshSession,
      mfaEnabled: Boolean(user.mfaEnabled),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);

    const isStaffOrAdmin =
      user.role === UserRole.PLATFORM_ADMIN || getCustodyCollegeIds(user).length > 0;
    if (!isStaffOrAdmin) {
      return NextResponse.json(
        { error: 'Administrative or institutional staff privileges are required.' },
        { status: 403 }
      );
    }

    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(
      `admin-reauth:${user.id}:${ip}`,
      8,
      10 * 60 * 1000
    );
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Verification service temporarily unavailable. Please try again shortly.'
            : 'Too many reauthentication attempts. Please wait a few minutes.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = reauthSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Administrator password is required.' },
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

    if (!dbUser || !dbUser.passwordHash) {
      return NextResponse.json(
        { error: 'Password reauthentication is unavailable for this account.' },
        { status: 400 }
      );
    }

    const passwordValid = await verifyPassword(dbUser.passwordHash, parsed.data.currentPassword);
    if (!passwordValid) {
      return NextResponse.json(
        { error: 'Incorrect administrator password.' },
        { status: 401 }
      );
    }

    if (dbUser.mfaEnabled && dbUser.mfaSecret) {
      const code = parsed.data.totpCode?.trim();
      if (!code) {
        return NextResponse.json(
          {
            error: 'Enter your 6-digit authenticator code or a single-use recovery code to confirm.',
            code: 'MFA_REQUIRED',
            mfaRequired: true,
          },
          { status: 401 }
        );
      }

      const decrypted = decryptEvidence(dbUser.mfaSecret) as { secret?: string } | null;
      const totpResult = decrypted?.secret
        ? verifyTotp(code, decrypted.secret)
        : { valid: false as const };

      let mfaVerified = false;
      if (totpResult.valid && typeof totpResult.matchedStep === 'number') {
        mfaVerified = await consumeLoginTotpStepAtomically(dbUser.id, totpResult.matchedStep);
        if (!mfaVerified) {
          return NextResponse.json(
            {
              error: 'This authenticator code was already used. Wait for the next 30-second code.',
              code: 'MFA_REPLAYED',
              mfaRequired: true,
            },
            { status: 401 }
          );
        }
      } else if (dbUser.mfaRecoveryCodes.length > 0) {
        mfaVerified = await consumeRecoveryCodeAtomically(dbUser.id, code);
      }

      if (!mfaVerified) {
        return NextResponse.json(
          {
            error: 'Invalid authenticator code or recovery code.',
            code: 'MFA_INVALID',
            mfaRequired: true,
          },
          { status: 401 }
        );
      }
    }

    const sessionId = user.sessionId || `sess-${user.id}`;
    const { token, expiresAt } = createSudoToken(user.id, sessionId);

    await prisma.auditLog
      .create({
        data: {
          actorId: user.id,
          collegeId: getCustodyCollegeIds(user)[0] || null,
          action: 'ADMIN_REAUTHENTICATED',
          resourceType: 'USER',
          resourceId: user.id,
          ipAddress: ip,
          metadata: JSON.stringify({
            mfaVerified: Boolean(dbUser.mfaEnabled),
            sudoExpiresAt: expiresAt.toISOString(),
          }),
        },
      })
      .catch(() => {});

    const response = NextResponse.json({
      success: true,
      sudoActive: true,
      sudoExpiresAt: expiresAt.toISOString(),
      sudoToken: token,
      message: 'Administrator identity verified for 15 minutes.',
    });

    response.cookies.set(SUDO_COOKIE_NAME, token, getSudoCookieOptions(expiresAt));
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
