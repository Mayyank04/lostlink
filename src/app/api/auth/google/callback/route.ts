import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getAppBaseUrl } from '@/lib/config/env';
import { resolveCollegeFromEmail } from '@/lib/college/resolve-college';
import { getDefaultInstitution, isMultiUniversityEnabled } from '@/lib/config/institution';
import {
  createSession,
  destroyRequestSessionRecord,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from '@/lib/auth/session';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { CollegeStatus, MembershipStatus, UserRole, UserStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const OAUTH_STATE_COOKIE = 'lostlink_google_oauth';

function clearOAuthCookie(res: NextResponse) {
  res.cookies.set(OAUTH_STATE_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/api/auth/google/callback',
    maxAge: 0,
  });
  return res;
}

/**
 * GET /api/auth/google/callback
 * Verifies Google OAuth authorization code + PKCE verifier, validates verified email,
 * and enforces university membership (never treats personal Gmail as proof of campus enrollment).
 */
export async function GET(req: NextRequest) {
  const appOrigin = getAppBaseUrl(req);
  const ip = getClientIp(req);

  const rate = await checkDistributedRateLimit(`google-oauth:ip:${ip}`, 15, 5 * 60 * 1000);
  if (!rate.allowed) {
    return clearOAuthCookie(
      NextResponse.redirect(`${appOrigin}/login?error=too_many_attempts`)
    );
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    return clearOAuthCookie(
      NextResponse.redirect(`${appOrigin}/login?error=google_not_configured`)
    );
  }

  const code = req.nextUrl.searchParams.get('code');
  const state = req.nextUrl.searchParams.get('state');
  const oauthError = req.nextUrl.searchParams.get('error');

  if (oauthError || !code || !state) {
    return clearOAuthCookie(
      NextResponse.redirect(`${appOrigin}/login?error=google_cancelled`)
    );
  }

  const rawCookie = req.cookies.get(OAUTH_STATE_COOKIE)?.value;
  if (!rawCookie) {
    return clearOAuthCookie(
      NextResponse.redirect(`${appOrigin}/login?error=oauth_state_expired`)
    );
  }

  let stored: { state?: string; codeVerifier?: string };
  try {
    stored = JSON.parse(rawCookie);
  } catch {
    return clearOAuthCookie(
      NextResponse.redirect(`${appOrigin}/login?error=oauth_state_invalid`)
    );
  }

  if (!stored.state || stored.state !== state || !stored.codeVerifier) {
    return clearOAuthCookie(
      NextResponse.redirect(`${appOrigin}/login?error=oauth_state_mismatch`)
    );
  }

  try {
    const redirectUri = `${appOrigin}/api/auth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: stored.codeVerifier,
      }).toString(),
    });

    if (!tokenRes.ok) {
      return clearOAuthCookie(
        NextResponse.redirect(`${appOrigin}/login?error=google_token_exchange_failed`)
      );
    }

    const tokens = (await tokenRes.json()) as { access_token?: string };
    if (!tokens.access_token) {
      return clearOAuthCookie(
        NextResponse.redirect(`${appOrigin}/login?error=google_token_missing`)
      );
    }

    const userinfoRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });

    if (!userinfoRes.ok) {
      return clearOAuthCookie(
        NextResponse.redirect(`${appOrigin}/login?error=google_profile_failed`)
      );
    }

    const profile = (await userinfoRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
    };

    if (!profile.sub || !profile.email || !profile.email_verified) {
      return clearOAuthCookie(
        NextResponse.redirect(`${appOrigin}/login?error=google_email_unverified`)
      );
    }

    const email = profile.email.trim().toLowerCase();
    const displayName = (profile.name || email.split('@')[0]).trim().slice(0, 100);

    // 1. Check existing account first (supports admin-approved non-institutional emails cleanly)
    let user = await prisma.user.findFirst({
      where: {
        OR: [{ googleSub: profile.sub }, { email }],
      },
      include: {
        studentProfile: true,
        memberships: { include: { college: true } },
      },
    });

    if (user) {
      if (user.status !== UserStatus.ACTIVE) {
        return clearOAuthCookie(
          NextResponse.redirect(`${appOrigin}/login?error=account_suspended`)
        );
      }

      // Security fix (H-4 & C-2): Block ALL non-STUDENT roles (global or membership-scoped) and MFA accounts from passwordless Google OAuth
      const hasStaffMembershipRole = user.memberships.some(
        (m) => m.role != null && m.role !== UserRole.STUDENT
      );
      if (user.mfaEnabled || user.role !== UserRole.STUDENT || hasStaffMembershipRole) {
        return clearOAuthCookie(
          NextResponse.redirect(`${appOrigin}/login?error=admin_password_mfa_required`)
        );
      }

      if (!user.googleSub) {
        await prisma.user.update({
          where: { id: user.id },
          data: {
            googleSub: profile.sub,
            emailVerified: user.emailVerified || new Date(),
            lastLoginAt: new Date(),
          },
        });
      }

      const verifiedMembership = user.memberships.find(
        (m) =>
          m.status === MembershipStatus.VERIFIED &&
          m.college.status === CollegeStatus.ACTIVE &&
          !m.college.isArchived
      );

      if (!verifiedMembership) {
        const hasDeclinedOrSuspended = user.memberships.some(
          (m) =>
            m.status === MembershipStatus.SUSPENDED || m.status === MembershipStatus.REJECTED
        );
        return clearOAuthCookie(
          NextResponse.redirect(
            `${appOrigin}/login?error=${
              hasDeclinedOrSuspended ? 'membership_declined' : 'membership_pending_approval'
            }`
          )
        );
      }

      await destroyRequestSessionRecord(req);
      const { token, expiresAt } = await createSession(user.id, req);
      const isOnboarded = Boolean(user.isOnboarded || user.studentProfile?.isOnboardingDone);
      const target = isOnboarded ? '/dashboard' : '/onboarding/student';
      const res = clearOAuthCookie(NextResponse.redirect(`${appOrigin}${target}`));
      res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(expiresAt));
      return res;
    }

    // Security fix (M-8): Respect PlatformSetting.openRegistration before creating a new student account
    const regSetting = await prisma.platformSetting.findUnique({
      where: { key: 'openRegistration' },
      select: { value: true },
    });
    if (regSetting && regSetting.value === 'false') {
      return clearOAuthCookie(
        NextResponse.redirect(`${appOrigin}/login?error=registration_closed`)
      );
    }

    // 2. New user via Google OAuth: MUST match a verified institutional email domain!
    // Never treat a personal @gmail.com account as proof of university membership.
    const resolution = await resolveCollegeFromEmail(email);
    if (!resolution.success) {
      const params = new URLSearchParams({
        manual: 'true',
        email,
        name: displayName,
        notice: 'institutional_verification_required',
      });
      return clearOAuthCookie(
        NextResponse.redirect(`${appOrigin}/register?${params.toString()}`)
      );
    }

    // In university-first mode, restrict auto-registration strictly to the active launch institution
    if (!isMultiUniversityEnabled()) {
      const launchInstitution = await getDefaultInstitution();
      if (launchInstitution && resolution.collegeId !== launchInstitution.id) {
        return clearOAuthCookie(
          NextResponse.redirect(`${appOrigin}/login?error=institution_not_active_in_pilot`)
        );
      }
    }

    // Create verified student user (NEVER assigns administrator privileges based on email domain)
    user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: displayName,
          email,
          googleSub: profile.sub,
          emailVerified: new Date(),
          role: UserRole.STUDENT,
          status: UserStatus.ACTIVE,
          isOnboarded: false,
          lastLoginAt: new Date(),
        },
        include: {
          studentProfile: true,
          memberships: { include: { college: true } },
        },
      });

      await tx.collegeMembership.create({
        data: {
          userId: created.id,
          collegeId: resolution.collegeId,
          role: UserRole.STUDENT,
          status: MembershipStatus.VERIFIED,
          verifiedAt: new Date(),
          verificationMethod: 'GOOGLE_OAUTH_INSTITUTIONAL',
          verifiedBy: 'SYSTEM_GOOGLE_DOMAIN',
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: created.id,
          collegeId: resolution.collegeId,
          action: 'STUDENT_REGISTERED_VIA_GOOGLE',
          resourceType: 'USER',
          resourceId: created.id,
          ipAddress: ip,
        },
      });

      return created;
    });

    await destroyRequestSessionRecord(req);
    const { token, expiresAt } = await createSession(user.id, req);
    const res = clearOAuthCookie(NextResponse.redirect(`${appOrigin}/onboarding/student`));
    res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(expiresAt));
    return res;
  } catch (err) {
    console.error('[GoogleOAuth] Callback error:', err);
    return clearOAuthCookie(
      NextResponse.redirect(`${appOrigin}/login?error=google_auth_failed`)
    );
  }
}
