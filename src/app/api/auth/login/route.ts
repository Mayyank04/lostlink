import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { verifyPassword } from '@/lib/auth/password';
import { createSession, getSessionCookieOptions, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { POST as postOtpLogin } from '@/app/api/auth/login-otp/route';
import { CollegeStatus, MembershipStatus, UserRole, UserStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const loginSchema = z.object({
  email: z.string().trim().email('Invalid email address').toLowerCase(),
  password: z.string().min(1, 'Password is required').max(128, 'Password too long').optional(),
  otp: z.string().optional(),
  otpCode: z.string().optional(),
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

    const { email, password } = result.data;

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

    if (
      (user.role === UserRole.COLLEGE_ADMIN || user.role === UserRole.COLLEGE_MODERATOR) &&
      !activeVerifiedMembership
    ) {
      return NextResponse.json(
        { error: 'Your institutional administration membership is currently inactive or suspended.' },
        { status: 403 }
      );
    }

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
    } else if (user.role === UserRole.COLLEGE_ADMIN || user.role === UserRole.COLLEGE_MODERATOR) {
      redirectTo = '/college-admin';
    } else {
      if (!user.emailVerified || !activeVerifiedMembership) {
        redirectTo = '/auth/verify-college';
      } else if (!user.isOnboarded) {
        redirectTo = '/onboarding/student';
      } else if (activeVerifiedMembership.college.slug) {
        redirectTo = `/campus/${activeVerifiedMembership.college.slug}/dashboard`;
      }
    }

    const response = NextResponse.json({
      message: 'Logged in successfully',
      redirectTo,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        image: user.image,
        emailVerified: user.emailVerified,
        isOnboarded: user.isOnboarded,
        collegeId: activeVerifiedMembership?.collegeId || user.memberships[0]?.collegeId || null,
        memberships: user.memberships.map((m) => ({
          id: m.id,
          collegeId: m.collegeId,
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
