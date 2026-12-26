import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { verifyPassword } from '@/lib/auth/password';
import {
  createSession,
  destroyRequestSessionRecord,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from '@/lib/auth/session';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { POST as postOtpLogin } from '@/app/api/auth/login-otp/route';
import { verifyTurnstileToken } from '@/lib/security/turnstile';
import { verifyTotp } from '@/lib/auth/mfa';
import {
  consumeLoginTotpStepAtomically,
  consumeRecoveryCodeAtomically,
} from '@/lib/auth/mfaGuard';
import { decryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { authConfig } from '@/lib/config/auth';
import { CollegeStatus, MembershipStatus, UserRole, UserStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MFA_CHALLENGE_TTL_MS = 3 * 60 * 1000;

function signMfaChallengeToken(userId: string, email: string, ip: string): string {
  const exp = Date.now() + MFA_CHALLENGE_TTL_MS;
  const payload = `${userId}|${email.toLowerCase()}|${ip}|${exp}`;
  const sig = crypto
    .createHmac('sha256', authConfig.getSecretKey())
    .update(`mfa-step2:${payload}`)
    .digest('hex');
  return Buffer.from(`${payload}|${sig}`, 'utf8').toString('base64url');
}

function verifyMfaChallengeToken(token: string, expectedEmail: string, expectedIp: string): boolean {
  try {
    const decoded = Buffer.from(token, 'base64url').toString('utf8');
    const parts = decoded.split('|');
    if (parts.length !== 5) return false;
    const [userId, email, ip, expStr, sig] = parts;
    const exp = Number(expStr);
    if (!userId || !Number.isFinite(exp) || exp <= Date.now()) return false;
    if (email !== expectedEmail.toLowerCase() || ip !== expectedIp) return false;
    const expectedSig = crypto
      .createHmac('sha256', authConfig.getSecretKey())
      .update(`mfa-step2:${userId}|${email}|${ip}|${expStr}`)
      .digest('hex');
    const sigBuf = Buffer.from(sig, 'hex');
    const expBuf = Buffer.from(expectedSig, 'hex');
    if (sigBuf.length !== expBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expBuf);
  } catch {
    return false;
  }
}

const loginSchema = z.object({
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required').max(128, 'Password too long').optional(),
  otp: z.string().optional(),
  otpCode: z.string().optional(),
  totpCode: z.string().trim().max(32).optional(),
  mfaChallengeToken: z.string().trim().max(512).optional(),
  turnstileToken: z.string().optional(),
  collegeId: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const ipRate = await checkDistributedRateLimit(`login:ip:${ip}`, 15, 60 * 1000);
    if (!ipRate.allowed) {
      return NextResponse.json(
        {
          error: ipRate.unavailable
            ? 'Authentication service is temporarily unavailable. Please try again shortly.'
            : 'Too many login attempts. Please wait a minute before trying again.',
        },
        { status: ipRate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    // Delegate OTP logins while preserving original client IP / Origin headers
    if (body.otp || body.otpCode) {
      const forwardedHeaders = new Headers();
      forwardedHeaders.set('Content-Type', 'application/json');
      for (const h of [
        'x-vercel-forwarded-for',
        'cf-connecting-ip',
        'x-real-ip',
        'x-forwarded-for',
        'origin',
        'referer',
        'sec-fetch-site',
        'user-agent',
      ]) {
        const val = req.headers.get(h);
        if (val) forwardedHeaders.set(h, val);
      }

      const otpRequest = new Request(req.url, {
        method: 'POST',
        headers: forwardedHeaders,
        body: JSON.stringify({
          email: body.email,
          otp: body.otp || body.otpCode,
          collegeId: body.collegeId,
        }),
      });
      return postOtpLogin(otpRequest);
    }

    const result = loginSchema.safeParse(body);
    if (!result.success || !result.data.password) {
      return NextResponse.json(
        {
          error: result.success
            ? 'Password is required'
            : result.error.issues[0]?.message || 'Invalid credentials',
        },
        { status: 400 }
      );
    }

    const { email, password, totpCode, mfaChallengeToken, turnstileToken } = result.data;

    // Security fix (H-7): Never allow arbitrary totpCode to bypass Cloudflare Turnstile.
    // Turnstile is skipped ONLY when presenting a valid server-signed Step-1 mfaChallengeToken.
    const hasValidMfaStep2Challenge = Boolean(
      totpCode && mfaChallengeToken && verifyMfaChallengeToken(mfaChallengeToken, email, ip)
    );

    if (!hasValidMfaStep2Challenge) {
      const turnstile = await verifyTurnstileToken(turnstileToken, ip);
      if (!turnstile.verified) {
        return NextResponse.json(
          { error: turnstile.error || 'Human verification check failed.' },
          { status: turnstile.misconfigured ? 503 : 400 }
        );
      }
    }

    // Per-account distributed rate limit
    const accountRate = await checkDistributedRateLimit(`login:email:${email}`, 10, 5 * 60 * 1000);
    if (!accountRate.allowed) {
      return NextResponse.json(
        {
          error: accountRate.unavailable
            ? 'Authentication service is temporarily unavailable. Please try again shortly.'
            : 'Too many sign-in attempts for this account. Please wait a few minutes.',
        },
        { status: accountRate.unavailable ? 503 : 429 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          include: {
            college: true,
          },
        },
      },
    });

    if (!user || !user.passwordHash) {
      return NextResponse.json(
        { error: 'Invalid email or password' },
        { status: 401 }
      );
    }

    // Verify password BEFORE exposing account status to prevent unauthenticated account enumeration
    const isValid = await verifyPassword(user.passwordHash, password);
    if (!isValid) {
      return NextResponse.json(
        { error: 'Invalid email or password' },
        { status: 401 }
      );
    }

    if (user.status === UserStatus.SUSPENDED) {
      return NextResponse.json(
        { error: 'Your account has been suspended. Please contact institutional support.' },
        { status: 403 }
      );
    }

    if (user.status !== UserStatus.ACTIVE) {
      return NextResponse.json(
        { error: 'Your account is not active. Please contact institutional support.' },
        { status: 403 }
      );
    }

    const activeVerifiedMembership = user.memberships.find(
      (m) =>
        m.status === MembershipStatus.VERIFIED &&
        m.college.status === CollegeStatus.ACTIVE &&
        !m.college.isArchived
    );

    const hasStaffMembershipRole = user.memberships.some(
      (m) =>
        m.status === MembershipStatus.VERIFIED &&
        m.college.status === CollegeStatus.ACTIVE &&
        !m.college.isArchived &&
        m.role != null &&
        m.role !== UserRole.STUDENT
    );

    if (
      (user.role === UserRole.COLLEGE_ADMIN ||
        user.role === UserRole.COLLEGE_MODERATOR ||
        user.role === UserRole.CAMPUS_SECURITY) &&
      !activeVerifiedMembership
    ) {
      return NextResponse.json(
        { error: 'Your institutional staff membership is currently inactive or suspended.' },
        { status: 403 }
      );
    }

    // Enforce TOTP MFA whenever enabled on the account (especially administrators & moderators)
    if (user.mfaEnabled && user.mfaSecret) {
      if (!totpCode) {
        return NextResponse.json(
          {
            mfaRequired: true,
            mfaChallengeToken: signMfaChallengeToken(user.id, email, ip),
            message: 'Enter your 6-digit authenticator code or a single-use recovery code to finish signing in.',
          },
          { status: 200 }
        );
      }

      const decrypted = decryptEvidence(user.mfaSecret) as { secret?: string };
      const totpResult = decrypted?.secret
        ? verifyTotp(totpCode, decrypted.secret)
        : { valid: false as const };

      let mfaVerified = false;
      if (totpResult.valid && typeof totpResult.matchedStep === 'number') {
        mfaVerified = await consumeLoginTotpStepAtomically(user.id, totpResult.matchedStep);
        if (!mfaVerified) {
          return NextResponse.json(
            {
              error:
                'This authenticator code was already used. Wait for the next 30-second code or use a recovery code.',
              mfaRequired: true,
            },
            { status: 401 }
          );
        }
      } else if (user.mfaRecoveryCodes.length > 0) {
        mfaVerified = await consumeRecoveryCodeAtomically(user.id, totpCode);
      }

      if (!mfaVerified) {
        return NextResponse.json(
          { error: 'Invalid authenticator code or recovery code.', mfaRequired: true },
          { status: 401 }
        );
      }
    }

    // Rotate away any prior session cookie carried on the request (L-2)
    await destroyRequestSessionRecord(req);
    const { token, expiresAt } = await createSession(user.id, req);

    await Promise.all([
      prisma.user
        .update({
          where: { id: user.id },
          data: { lastLoginAt: new Date() },
        })
        .catch(() => {}),
      prisma.auditLog
        .create({
          data: {
            actorId: user.id,
            collegeId: activeVerifiedMembership?.collegeId || null,
            action: 'USER_LOGIN',
            resourceType: 'USER',
            resourceId: user.id,
            ipAddress: ip,
            metadata: JSON.stringify({ method: 'PASSWORD', role: user.role }),
          },
        })
        .catch(() => {}),
    ]);

    let redirectTo = '/dashboard';
    if (user.role === UserRole.PLATFORM_ADMIN) {
      redirectTo = '/platform-admin';
    } else if (
      user.role === UserRole.COLLEGE_ADMIN ||
      user.role === UserRole.COLLEGE_MODERATOR ||
      user.role === UserRole.CAMPUS_SECURITY ||
      hasStaffMembershipRole
    ) {
      redirectTo = '/college-admin';
    } else {
      const primaryMembership = activeVerifiedMembership || user.memberships[0];
      if (!user.emailVerified) {
        const verifyParams = new URLSearchParams({
          email: user.email,
          ...(primaryMembership?.collegeId ? { college: primaryMembership.collegeId } : {}),
          ...(primaryMembership?.verificationMethod === 'ADMIN_MANUAL_REVIEW'
            ? { mode: 'manual' }
            : {}),
        });
        redirectTo = `/auth/verify-college?${verifyParams.toString()}`;
      } else if (!activeVerifiedMembership) {
        // Email is verified, but campus membership is PENDING admin review (or DECLINED/SUSPENDED):
        // route directly to /onboarding/student which displays Step 3 Profile or Step 4 Membership Outcome.
        redirectTo = '/onboarding/student';
      } else if (!user.isOnboarded) {
        redirectTo = '/onboarding/student';
      } else if (activeVerifiedMembership.college.slug) {
        redirectTo = `/campus/${activeVerifiedMembership.college.slug}/dashboard`;
      }
    }

    if (user.mustChangePassword) {
      redirectTo = '/profile?passwordChangeRequired=1';
    }

    const response = NextResponse.json({
      message: 'Logged in successfully',
      redirectTo,
      mustChangePassword: Boolean(user.mustChangePassword),
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        mfaEnabled: Boolean(user.mfaEnabled),
        mustChangePassword: Boolean(user.mustChangePassword),
        image: user.image,
        emailVerified: user.emailVerified,
        isOnboarded: user.isOnboarded,
        collegeId: activeVerifiedMembership?.collegeId || user.memberships[0]?.collegeId || null,
        memberships: user.memberships.map((m) => ({
          id: m.id,
          collegeId: m.collegeId,
          role: m.role,
          status: m.status,
          verifiedAt: m.verifiedAt,
          college: {
            id: m.college.id,
            name: m.college.name,
            slug: m.college.slug,
            logoUrl: m.college.logoUrl,
            city: m.college.city,
            state: m.college.state,
            status: m.college.status,
            isArchived: m.college.isArchived,
          },
        })),
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(expiresAt));
    return response;
  } catch (error) {
    console.error('Login error:', error);
    return NextResponse.json(
      { error: 'An unexpected error occurred during login' },
      { status: 500 }
    );
  }
}
