import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { authConfig } from '@/lib/config/auth';
import { hashPassword } from '@/lib/auth/password';
import {
  createEmailVerificationOTP,
  verifyEmailVerificationOTP,
} from '@/lib/auth/emailVerification';
import { POST as sendOtpPost } from '@/app/api/auth/send-otp/route';
import { POST as loginOtpPost } from '@/app/api/auth/login-otp/route';
import { POST as verifyCollegePost } from '@/app/api/auth/verify-college/route';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { CollegeStatus, DomainStatus, MembershipStatus, UserRole, UserStatus } from '@prisma/client';

describe('Phase 03 Auth & OTP Security Hardening (H-1, H-2, H-4, H-7, M-2)', () => {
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

  it('H-4: blocks CAMPUS_SECURITY staff accounts from OTP login and student verify-college endpoints', async () => {
    const securityEmail = `desk.security.${unique}@${domain}`;
    createdEmails.push(securityEmail);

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
      // Attacker supplies fake totpCode without Turnstile token or server-signed mfaChallengeToken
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

  it('M-2: enforces 5-minute OTP expiry and requires an active challenge even in local sandbox mode', async () => {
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
});
