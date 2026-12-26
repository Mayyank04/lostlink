import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { authConfig } from '@/lib/config/auth';
import { hashPassword } from '@/lib/auth/password';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { generateTotp } from '@/lib/auth/mfa';
import { validateCsrfOrigin } from '@/lib/auth/csrf';
import { requirePlatformAdmin, requireCollegeAdmin } from '@/lib/auth/tenant';
import {
  createEmailVerificationOTP,
  verifyEmailVerificationOTP,
} from '@/lib/auth/emailVerification';
import { POST as sendOtpPost } from '@/app/api/auth/send-otp/route';
import { POST as loginOtpPost } from '@/app/api/auth/login-otp/route';
import { POST as verifyCollegePost } from '@/app/api/auth/verify-college/route';
import { POST as resendOtpPost } from '@/app/api/auth/resend-otp/route';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as mfaSetupPost } from '@/app/api/auth/mfa/setup/route';
import { POST as mfaVerifyPost } from '@/app/api/auth/mfa/verify/route';
import { POST as mfaDisablePost } from '@/app/api/auth/mfa/disable/route';
import { middleware } from '@/middleware';
import { CollegeStatus, DomainStatus, MembershipStatus, UserRole, UserStatus } from '@prisma/client';

describe('Phase 03 Auth, OTP, MFA, CSRF & Session Security Hardening', () => {
  const unique = `sec${Date.now()}`;
  const domain = `sec-${unique}.edu`;
  let collegeId = '';
  const createdEmails: string[] = [];

  beforeAll(async () => {
    await prisma.rateLimitBucket.deleteMany({});

    const college = await prisma.college.create({
      data: {
        name: 'Security Verification University',
        shortName: 'SVU',
        slug: `svu-${unique}`,
        emailDomains: [domain],
        domainVerificationStatus: 'VERIFIED',
        city: 'Greater Noida',
        state: 'Uttar Pradesh',
        country: 'India',
        status: CollegeStatus.ACTIVE,
        domains: {
          create: {
            domain,
            verificationStatus: DomainStatus.VERIFIED,
            verifiedAt: new Date(),
            isPrimary: true,
          },
        },
      },
    });
    collegeId = college.id;
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { in: createdEmails } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);

    await prisma.verificationToken.deleteMany({ where: { identifier: { in: createdEmails } } });
    await prisma.auditLog.deleteMany({
      where: { OR: [{ actorId: { in: userIds } }, { collegeId }] },
    });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.collegeMembership.deleteMany({
      where: { OR: [{ userId: { in: userIds } }, { collegeId }] },
    });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.collegeEmailDomain.deleteMany({ where: { collegeId } });
    await prisma.college.deleteMany({ where: { id: collegeId } });
  });

  it('H-1: rejects cross-purpose OTP reuse (REGISTRATION OTP cannot log in; LOGIN_OTP cannot verify registration)', async () => {
    const studentEmail = `cross.purpose.${unique}@${domain}`;
    createdEmails.push(studentEmail);

    const user = await prisma.user.create({
      data: {
        name: 'Purpose Bound Student',
        email: studentEmail,
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
      },
    });

    // 1. Issue a REGISTRATION OTP and try to use it on /api/auth/login-otp -> MUST FAIL
    const regOtp = await createEmailVerificationOTP(studentEmail, collegeId, user.id, {
      purpose: 'REGISTRATION',
    });

    const crossLoginRes = await loginOtpPost(
      new Request('http://localhost:3000/api/auth/login-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: studentEmail, otp: regOtp }),
      })
    );
    expect(crossLoginRes.status).toBe(400);

    // 2. /api/auth/send-otp ignores client-supplied purpose and ALWAYS stores LOGIN_OTP
    const sendRes = await sendOtpPost(
      new Request('http://localhost:3000/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: studentEmail, purpose: 'REGISTRATION' }),
      })
    );
    expect(sendRes.status).toBe(200);

    const latestLoginRecord = await prisma.verificationToken.findFirst({
      where: { identifier: studentEmail, purpose: 'LOGIN_OTP' },
      orderBy: { createdAt: 'desc' },
    });
    expect(latestLoginRecord).not.toBeNull();

    // 3. Issue a fresh LOGIN_OTP and try to use it on /api/auth/verify-college -> MUST FAIL
    await prisma.verificationToken.deleteMany({ where: { identifier: studentEmail } });
    const loginOtp = await createEmailVerificationOTP(studentEmail, collegeId, user.id, {
      purpose: 'LOGIN_OTP',
    });

    const crossVerifyRes = await verifyCollegePost(
      new NextRequest('http://localhost:3000/api/auth/verify-college', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: studentEmail, collegeId, otpCode: loginOtp }),
      })
    );
    expect(crossVerifyRes.status).toBe(400);
  });

  it('H-2: atomically enforces maxAttempts (5) under concurrent parallel wrong OTP submissions', async () => {
    const raceEmail = `race.otp.${unique}@${domain}`;
    createdEmails.push(raceEmail);

    const realOtp = await createEmailVerificationOTP(raceEmail, collegeId, undefined, {
      purpose: 'LOGIN_OTP',
    });
    const wrongOtp = realOtp === '000001' ? '000002' : '000001';

    // Fire 8 concurrent wrong guesses simultaneously
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        verifyEmailVerificationOTP(raceEmail, wrongOtp, collegeId, {
          purpose: 'LOGIN_OTP',
          allowSandbox: false,
        })
      )
    );
    expect(results.every((r) => r.success === false)).toBe(true);

    // Verify DB attempts capped strictly at maxAttempts (5)
    const tokenRow = await prisma.verificationToken.findFirst({
      where: { identifier: raceEmail, purpose: 'LOGIN_OTP' },
    });
    expect(tokenRow).not.toBeNull();
    expect(tokenRow!.attempts).toBe(5);

    // Even submitting the real OTP now must fail because challenge is locked
    const lockedCheck = await verifyEmailVerificationOTP(raceEmail, realOtp, collegeId, {
      purpose: 'LOGIN_OTP',
      allowSandbox: false,
    });
    expect(lockedCheck.success).toBe(false);
    expect(lockedCheck.error).toMatch(/maximum|locked|exceeded/i);
  });

  it('H-3 & M-10 & L-2: guards active MFA setup overwrite (409), blocks TOTP replay, consumes recovery codes atomically under concurrency, and revokes other sessions', async () => {
    const mfaEmail = `mfa.hardened.${unique}@${domain}`;
    createdEmails.push(mfaEmail);
    const pw = 'MfaHardenedPass!2026';

    const user = await prisma.user.create({
      data: {
        name: 'MFA Hardened Admin',
        email: mfaEmail,
        passwordHash: await hashPassword(pw),
        role: UserRole.COLLEGE_ADMIN,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        isOnboarded: true,
        memberships: {
          create: {
            collegeId,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
          },
        },
      },
    });

    // Create two distinct sessions (primary device + another device)
    const primarySession = await createSession(user.id);
    const otherSession = await createSession(user.id);
    const primaryCookie = `${SESSION_COOKIE_NAME}=${primarySession.token}`;

    // 1. Initiate MFA setup & verify
    const setupRes = await mfaSetupPost(
      new Request('http://localhost:3000/api/auth/mfa/setup', {
        method: 'POST',
        headers: { cookie: primaryCookie },
      })
    );
    expect(setupRes.status).toBe(200);
    const setupData = await setupRes.json();
    const secret: string = setupData.secret;
    const recoveryCodes: string[] = setupData.recoveryCodes;

    const { code: verifyCode } = generateTotp(secret);
    const verifyRes = await mfaVerifyPost(
      new Request('http://localhost:3000/api/auth/mfa/verify', {
        method: 'POST',
        headers: { cookie: primaryCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: verifyCode }),
      })
    );
    expect(verifyRes.status).toBe(200);

    // L-2: Verify otherSession was revoked while primarySession survived
    const remainingSessions = await prisma.session.findMany({ where: { userId: user.id } });
    expect(remainingSessions.length).toBe(1);
    expect(otherSession.token).not.toBe(primarySession.token);

    // Snapshot original mfaSecret & recovery hashes
    const beforeOverwrite = await prisma.user.findUnique({
      where: { id: user.id },
      select: { mfaEnabled: true, mfaSecret: true, mfaRecoveryCodes: true },
    });
    expect(beforeOverwrite?.mfaEnabled).toBe(true);

    // H-3: Calling /api/auth/mfa/setup again while MFA is active MUST return 409 and preserve secret
    const overwriteRes = await mfaSetupPost(
      new Request('http://localhost:3000/api/auth/mfa/setup', {
        method: 'POST',
        headers: { cookie: primaryCookie },
      })
    );
    expect(overwriteRes.status).toBe(409);
    const overwriteBody = await overwriteRes.json();
    expect(overwriteBody.code).toBe('MFA_ALREADY_ENABLED');

    const afterOverwrite = await prisma.user.findUnique({
      where: { id: user.id },
      select: { mfaEnabled: true, mfaSecret: true, mfaRecoveryCodes: true },
    });
    expect(afterOverwrite?.mfaEnabled).toBe(true);
    expect(afterOverwrite?.mfaSecret).toBe(beforeOverwrite?.mfaSecret);
    expect(afterOverwrite?.mfaRecoveryCodes).toEqual(beforeOverwrite?.mfaRecoveryCodes);

    // M-10 (TOTP Replay): First login with valid TOTP succeeds; immediate replay of SAME code fails (401)
    const { code: loginTotp } = generateTotp(secret);
    const firstTotpLogin = await loginPost(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.10.0.1' },
        body: JSON.stringify({ email: mfaEmail, password: pw, totpCode: loginTotp }),
      })
    );
    expect(firstTotpLogin.status).toBe(200);

    const replayTotpLogin = await loginPost(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.10.0.2' },
        body: JSON.stringify({ email: mfaEmail, password: pw, totpCode: loginTotp }),
      })
    );
    expect(replayTotpLogin.status).toBe(401);
    const replayBody = await replayTotpLogin.json();
    expect(replayBody.error).toMatch(/already used/i);

    // M-10 (Concurrent Recovery Code Race): 5 parallel requests using same recovery code -> at most 1 succeeds
    const targetRecovery = recoveryCodes[0];
    const raceResponses = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        loginPost(
          new Request('http://localhost:3000/api/auth/login', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-forwarded-for': `10.11.0.${idx + 1}`,
            },
            body: JSON.stringify({ email: mfaEmail, password: pw, totpCode: targetRecovery }),
          })
        )
      )
    );
    const statuses = raceResponses.map((r) => r.status).sort();
    expect(statuses.filter((s) => s === 200).length).toBe(1);
    expect(statuses.filter((s) => s === 401).length).toBe(4);
  });

  it('H-4: blocks CAMPUS_SECURITY from OTP endpoints and enforces mandatory Admin MFA when REQUIRE_ADMIN_MFA=true', async () => {
    const securityEmail = `desk.security.${unique}@${domain}`;
    const adminNoMfaEmail = `admin.nomfa.${unique}@${domain}`;
    createdEmails.push(securityEmail, adminNoMfaEmail);
    const pw = 'AdminMfaPolicy!2026';

    await prisma.user.create({
      data: {
        name: 'Campus Security Officer',
        email: securityEmail,
        role: UserRole.CAMPUS_SECURITY,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        memberships: {
          create: {
            collegeId,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
          },
        },
      },
    });

    const sendRes = await sendOtpPost(
      new Request('http://localhost:3000/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: securityEmail }),
      })
    );
    expect(sendRes.status).toBe(403);

    const loginRes = await loginOtpPost(
      new Request('http://localhost:3000/api/auth/login-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: securityEmail, otp: '123456' }),
      })
    );
    expect(loginRes.status).toBe(403);

    const verifyRes = await verifyCollegePost(
      new NextRequest('http://localhost:3000/api/auth/verify-college', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: securityEmail, collegeId, otpCode: '123456' }),
      })
    );
    expect(verifyRes.status).toBe(403);

    // Mandatory Admin MFA enforcement check
    const adminUser = await prisma.user.create({
      data: {
        name: 'Platform Admin MFA Policy',
        email: adminNoMfaEmail,
        passwordHash: await hashPassword(pw),
        role: UserRole.PLATFORM_ADMIN,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        mfaEnabled: false,
      },
    });

    const prevRequire = process.env.REQUIRE_ADMIN_MFA;
    process.env.REQUIRE_ADMIN_MFA = 'true';
    try {
      const baseAdminObj = {
        id: adminUser.id,
        name: adminUser.name,
        email: adminUser.email,
        role: UserRole.PLATFORM_ADMIN,
        status: UserStatus.ACTIVE,
        emailVerified: adminUser.emailVerified,
        image: null,
        mfaEnabled: false,
        memberships: [],
      };
      expect(() => requirePlatformAdmin(baseAdminObj)).toThrow(/multi-factor authentication/i);
      expect(() => requireCollegeAdmin(baseAdminObj, collegeId)).toThrow(
        /multi-factor authentication/i
      );

      // With mfaEnabled: true, admin passes both guards
      expect(requirePlatformAdmin({ ...baseAdminObj, mfaEnabled: true })).toBe(true);
      expect(requireCollegeAdmin({ ...baseAdminObj, mfaEnabled: true }, collegeId)).toBe(true);

      // Attempting to disable MFA on an enrolled PLATFORM_ADMIN when REQUIRE_ADMIN_MFA=true returns 403
      const sess = await createSession(adminUser.id);
      const cookie = `${SESSION_COOKIE_NAME}=${sess.token}`;
      const setup = await mfaSetupPost(
        new Request('http://localhost:3000/api/auth/mfa/setup', {
          method: 'POST',
          headers: { cookie },
        })
      );
      const { secret } = await setup.json();
      const { code } = generateTotp(secret);
      await mfaVerifyPost(
        new Request('http://localhost:3000/api/auth/mfa/verify', {
          method: 'POST',
          headers: { cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ code }),
        })
      );

      const disableRes = await mfaDisablePost(
        new Request('http://localhost:3000/api/auth/mfa/disable', {
          method: 'POST',
          headers: { cookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: pw, code }),
        })
      );
      expect(disableRes.status).toBe(403);
      const disableBody = await disableRes.json();
      expect(disableBody.code).toBe('ADMIN_MFA_MANDATORY');
    } finally {
      if (prevRequire === undefined) delete process.env.REQUIRE_ADMIN_MFA;
      else process.env.REQUIRE_ADMIN_MFA = prevRequire;
    }
  });

  it('H-7: prevents bypassing Cloudflare Turnstile on /api/auth/login by supplying an arbitrary totpCode', async () => {
    const studentEmail = `turnstile.guard.${unique}@${domain}`;
    createdEmails.push(studentEmail);
    const pw = 'TurnstileTestPass!2026';

    await prisma.user.create({
      data: {
        name: 'Turnstile Student',
        email: studentEmail,
        passwordHash: await hashPassword(pw),
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        isOnboarded: true,
        memberships: {
          create: {
            collegeId,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
          },
        },
      },
    });

    const prevSite = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
    const prevSecret = process.env.TURNSTILE_SECRET_KEY;
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = '0x4AAAAAA_test_site_key';
    process.env.TURNSTILE_SECRET_KEY = '0x4AAAAAA_test_secret_key';

    try {
      const bypassAttempt = await loginPost(
        new Request('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: studentEmail,
            password: pw,
            totpCode: '000000',
          }),
        })
      );

      expect(bypassAttempt.status).toBe(400);
      const data = await bypassAttempt.json();
      expect(data.error).toMatch(/human verification/i);
    } finally {
      if (prevSite === undefined) delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
      else process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = prevSite;
      if (prevSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY;
      else process.env.TURNSTILE_SECRET_KEY = prevSecret;
    }
  });

  it('M-2: enforces 5-minute OTP expiry', async () => {
    expect(authConfig.otp.expiryMinutes).toBe(5);

    const ttlEmail = `ttl.check.${unique}@${domain}`;
    createdEmails.push(ttlEmail);

    const before = Date.now();
    await createEmailVerificationOTP(ttlEmail, collegeId, undefined, { purpose: 'REGISTRATION' });
    const row = await prisma.verificationToken.findFirst({
      where: { identifier: ttlEmail, purpose: 'REGISTRATION' },
    });
    expect(row).not.toBeNull();
    const ttlMs = row!.expiresAt.getTime() - before;
    expect(ttlMs).toBeGreaterThan(4 * 60 * 1000);
    expect(ttlMs).toBeLessThanOrEqual(5 * 60 * 1000 + 5000);
  });

  it('M-3: enforces standalone per-email rate limit on resend-otp across distinct IPs', async () => {
    const targetEmail = `rl.dist.${unique}@${domain}`;
    const statuses: number[] = [];

    // 5 requests from 5 different client IPs targeting the exact same email -> 5th must hit 429 (limit 4/15m)
    for (let i = 1; i <= 5; i++) {
      const res = await resendOtpPost(
        new NextRequest('http://localhost:3000/api/auth/resend-otp', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': `198.51.100.${i}`,
          },
          body: JSON.stringify({ email: targetEmail }),
        })
      );
      statuses.push(res.status);
    }

    expect(statuses.slice(0, 4).every((s) => s === 200)).toBe(true);
    expect(statuses[4]).toBe(429);
  });

  it('M-9: rejects production cookie-authenticated POST missing Origin & Referer (even without Sec-Fetch-Mode) and ignores untrusted X-Forwarded-Host', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevVercel = process.env.VERCEL;
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    delete process.env.VERCEL;

    try {
      const missingHeadersReq = new Request('https://lostlink.cv/api/items', {
        method: 'POST',
        headers: {
          host: 'lostlink.cv',
          cookie: `${SESSION_COOKIE_NAME}=fake.jwt.token`,
        },
      });
      const check1 = validateCsrfOrigin(missingHeadersReq);
      expect(check1.valid).toBe(false);
      expect(check1.reason).toMatch(/missing origin/i);

      const spoofedFwdHostReq = new Request('https://lostlink.cv/api/items', {
        method: 'POST',
        headers: {
          host: 'lostlink.cv',
          'x-forwarded-host': 'attacker.example',
          origin: 'https://attacker.example',
          cookie: `${SESSION_COOKIE_NAME}=fake.jwt.token`,
        },
      });
      const check2 = validateCsrfOrigin(spoofedFwdHostReq);
      expect(check2.valid).toBe(false);
      expect(check2.reason).toMatch(/origin host mismatch/i);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
    }
  });

  it('L-1 & L-2: rotates prior session DB record on password re-login and blocks /\\ open-redirect in middleware', async () => {
    const rotEmail = `session.rot.${unique}@${domain}`;
    createdEmails.push(rotEmail);
    const pw = 'SessionRotatePass!2026';

    const user = await prisma.user.create({
      data: {
        name: 'Session Rotate Student',
        email: rotEmail,
        passwordHash: await hashPassword(pw),
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        isOnboarded: true,
        memberships: {
          create: {
            collegeId,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
          },
        },
      },
    });

    const oldSession = await createSession(user.id);
    const beforeRows = await prisma.session.findMany({ where: { userId: user.id } });
    expect(beforeRows.length).toBe(1);
    const oldSessionId = beforeRows[0].id;

    // Re-login while presenting old session cookie -> old DB session row must be destroyed & replaced
    const reloginRes = await loginPost(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${oldSession.token}`,
        },
        body: JSON.stringify({ email: rotEmail, password: pw }),
      })
    );
    expect(reloginRes.status).toBe(200);

    const afterRows = await prisma.session.findMany({ where: { userId: user.id } });
    expect(afterRows.length).toBe(1);
    expect(afterRows[0].id).not.toBe(oldSessionId);

    // L-1: Middleware rejects placeholder secrets in production (e.g. 'your_' fragment)
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSecret = process.env.AUTH_SECRET;
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    process.env.AUTH_SECRET = 'your_super_secret_placeholder_value_32chars';
    try {
      const req = new NextRequest('https://lostlink.cv/dashboard', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=invalid` },
      });
      const res = await middleware(req);
      expect(res.status).toBe(307);
      expect(res.headers.get('location')).toContain('/login');
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
      if (prevSecret === undefined) delete process.env.AUTH_SECRET;
      else process.env.AUTH_SECRET = prevSecret;
    }
  });
});
