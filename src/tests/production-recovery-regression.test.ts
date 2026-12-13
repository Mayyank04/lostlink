import fs from 'fs';
import path from 'path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma, normalizeDatabaseUrl } from '@/lib/db';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { hashPassword } from '@/lib/auth/password';
import { getTurnstileConfigState, verifyTurnstileToken } from '@/lib/security/turnstile';
import { validateProductionEnv } from '@/lib/config/env';
import { resolveDefaultInstitutionStatus } from '@/lib/config/institution';
import { getStorageConfig } from '@/lib/storage/objectStorage';
import { storageConfig } from '@/lib/config/storage';
import { GET as publicConfigGet } from '@/app/api/config/public/route';
import { POST as registerPost } from '@/app/api/auth/register/route';
import { POST as verifyCollegePost } from '@/app/api/auth/verify-college/route';
import { POST as resendOtpPost } from '@/app/api/auth/resend-otp/route';
import { GET as itemsGet } from '@/app/api/items/route';
import { PATCH as approveStudentPatch } from '@/app/api/college-admin/students/[id]/route';
import { POST as inviteAdminPost } from '@/app/api/platform-admin/colleges/[id]/invite-admin/route';
import { GET as cronMaintenanceGet } from '@/app/api/cron/maintenance/route';
import {
  CollegeStatus,
  DomainStatus,
  MembershipStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';

describe('Critical Production Recovery & Registration Regression Suite', () => {
  const unique = `rec${Date.now()}`;
  const iilmSlug = `iilm-recovery-${unique}`;
  const iilmDomain = `iilm-${unique}.edu`;
  const otherSlug = `other-uni-${unique}`;
  let iilmCollegeId = '';
  let otherCollegeId = '';
  let platformAdminId = '';
  let platformAdminCookie = '';
  let collegeAdminId = '';
  let collegeAdminCookie = '';
  let suspendedUserId = '';
  const createdEmails: string[] = [];

  beforeAll(async () => {
    const iilm = await prisma.college.create({
      data: {
        name: 'IILM University, Greater Noida',
        shortName: 'IILM',
        slug: iilmSlug,
        emailDomains: [iilmDomain],
        domainVerificationStatus: 'VERIFIED',
        city: 'Greater Noida',
        state: 'Uttar Pradesh',
        country: 'India',
        status: CollegeStatus.ACTIVE,
        domains: {
          create: {
            domain: iilmDomain,
            verificationStatus: DomainStatus.VERIFIED,
            verifiedAt: new Date(),
            isPrimary: true,
          },
        },
        campuses: {
          create: {
            name: 'Greater Noida Campus',
            code: `IILM_${unique.slice(-5)}`,
            addressLabel: 'Knowledge Park II, Greater Noida',
            lostFoundDeskRoom: 'Campus Security Desk',
            operatingHours: '09:00 - 18:00 IST',
            contactEmail: `desk@${iilmDomain}`,
          },
        },
      },
    });
    iilmCollegeId = iilm.id;

    const other = await prisma.college.create({
      data: {
        name: 'Unrelated Other University',
        shortName: 'OTHER',
        slug: otherSlug,
        emailDomains: [`other-${unique}.edu`],
        domainVerificationStatus: 'VERIFIED',
        city: 'Mumbai',
        state: 'Maharashtra',
        country: 'India',
        status: CollegeStatus.ACTIVE,
      },
    });
    otherCollegeId = other.id;

    const pwHash = await hashPassword('RecoveryTestPass!2026');

    const pAdmin = await prisma.user.create({
      data: {
        name: 'Platform Admin Recovery',
        email: `padmin-${unique}@lostlink.cv`,
        passwordHash: pwHash,
        role: UserRole.PLATFORM_ADMIN,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        isOnboarded: true,
      },
    });
    platformAdminId = pAdmin.id;
    createdEmails.push(pAdmin.email);
    platformAdminCookie = `${SESSION_COOKIE_NAME}=${(await createSession(pAdmin.id)).token}`;

    const cAdmin = await prisma.user.create({
      data: {
        name: 'IILM Coordinator',
        email: `cadmin-${unique}@${iilmDomain}`,
        passwordHash: pwHash,
        role: UserRole.COLLEGE_ADMIN,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        isOnboarded: true,
        memberships: {
          create: {
            collegeId: iilmCollegeId,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
          },
        },
      },
    });
    collegeAdminId = cAdmin.id;
    createdEmails.push(cAdmin.email);
    collegeAdminCookie = `${SESSION_COOKIE_NAME}=${(await createSession(cAdmin.id)).token}`;

    const suspended = await prisma.user.create({
      data: {
        name: 'Suspended Account',
        email: `suspended-${unique}@${iilmDomain}`,
        passwordHash: pwHash,
        role: UserRole.STUDENT,
        status: UserStatus.SUSPENDED,
        emailVerified: new Date(),
        isOnboarded: true,
      },
    });
    suspendedUserId = suspended.id;
    createdEmails.push(suspended.email);
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { in: createdEmails } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);

    await prisma.verificationToken.deleteMany({ where: { identifier: { in: createdEmails } } });
    await prisma.collegeAdminInvitation.deleteMany({
      where: { collegeId: { in: [iilmCollegeId, otherCollegeId] } },
    });
    await prisma.auditLog.deleteMany({
      where: { OR: [{ actorId: { in: userIds } }, { collegeId: { in: [iilmCollegeId, otherCollegeId] } }] },
    });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.collegeMembership.deleteMany({
      where: { OR: [{ userId: { in: userIds } }, { collegeId: { in: [iilmCollegeId, otherCollegeId] } }] },
    });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.collegeEmailDomain.deleteMany({
      where: { collegeId: { in: [iilmCollegeId, otherCollegeId] } },
    });
    await prisma.campus.deleteMany({ where: { collegeId: { in: [iilmCollegeId, otherCollegeId] } } });
    await prisma.college.deleteMany({ where: { id: { in: [iilmCollegeId, otherCollegeId] } } });
  });

  describe('1. Supabase Pooler URL Normalization & Turnstile Consistency', () => {
    it('automatically appends pgbouncer=true on Supabase Transaction Pooler (:6543) URLs', () => {
      const raw = 'postgresql://postgres.ref:pass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require';
      const normalized = normalizeDatabaseUrl(raw);
      expect(normalized).toContain('pgbouncer=true');
      expect(normalized).toContain('sslmode=require');
    });

    it('detects half-configured Cloudflare Turnstile keys and fails closed', async () => {
      const prevSite = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
      const prevSecret = process.env.TURNSTILE_SECRET_KEY;
      process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = '0x4AAAAAA_only_site_key';
      delete process.env.TURNSTILE_SECRET_KEY;
      try {
        const state = getTurnstileConfigState();
        expect(state.misconfigured).toBe(true);
        expect(state.enabled).toBe(false);

        const check = await verifyTurnstileToken('dummy-token-1234567890');
        expect(check.verified).toBe(false);
        expect(check.misconfigured).toBe(true);

        const envValidation = validateProductionEnv(process.env);
        expect(envValidation.errors.some((e) => e.toLowerCase().includes('turnstile'))).toBe(true);
      } finally {
        if (prevSite === undefined) delete process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
        else process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = prevSite;
        if (prevSecret === undefined) delete process.env.TURNSTILE_SECRET_KEY;
        else process.env.TURNSTILE_SECRET_KEY = prevSecret;
      }
    });
  });

  describe('2. Strict Single-University IILM Resolution & /api/config/public States', () => {
    it('resolves initialized IILM institution cleanly via /api/config/public', async () => {
      const prevMulti = process.env.ENABLE_MULTI_UNIVERSITY;
      const prevSlug = process.env.DEFAULT_INSTITUTION_SLUG;
      process.env.ENABLE_MULTI_UNIVERSITY = 'false';
      process.env.DEFAULT_INSTITUTION_SLUG = iilmSlug;
      try {
        const res = await publicConfigGet();
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.status).toBe('ready');
        expect(body.defaultInstitution.id).toBe(iilmCollegeId);
        expect(body.defaultInstitution.emailDomains).toContain(iilmDomain);
      } finally {
        if (prevMulti === undefined) delete process.env.ENABLE_MULTI_UNIVERSITY;
        else process.env.ENABLE_MULTI_UNIVERSITY = prevMulti;
        if (prevSlug === undefined) delete process.env.DEFAULT_INSTITUTION_SLUG;
        else process.env.DEFAULT_INSTITUTION_SLUG = prevSlug;
      }
    });

    it('NEVER falls back to an unrelated college when configured IILM slug is missing', async () => {
      const prevMulti = process.env.ENABLE_MULTI_UNIVERSITY;
      const prevSlug = process.env.DEFAULT_INSTITUTION_SLUG;
      process.env.ENABLE_MULTI_UNIVERSITY = 'false';
      process.env.DEFAULT_INSTITUTION_SLUG = `nonexistent-iilm-${unique}`;
      try {
        const resolution = await resolveDefaultInstitutionStatus();
        expect(resolution.status).toBe('institution_not_initialized');
        expect(resolution.institution).toBeNull();

        const res = await publicConfigGet();
        const body = await res.json();
        expect(body.status).toBe('institution_not_initialized');
        expect(body.defaultInstitution).toBeNull();

        // Register API also returns explicit 503 INSTITUTION_NOT_INITIALIZED
        const regRes = await registerPost(
          new Request('http://localhost:3000/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: 'Blocked Student',
              email: `blocked-${unique}@gmail.com`,
              password: 'StrongPassword!2026',
              registrationMode: 'manual_review',
              studentId: '23CS9999',
            }),
          })
        );
        expect(regRes.status).toBe(503);
        const regBody = await regRes.json();
        expect(regBody.code).toBe('INSTITUTION_NOT_INITIALIZED');
      } finally {
        if (prevMulti === undefined) delete process.env.ENABLE_MULTI_UNIVERSITY;
        else process.env.ENABLE_MULTI_UNIVERSITY = prevMulti;
        if (prevSlug === undefined) delete process.env.DEFAULT_INSTITUTION_SLUG;
        else process.env.DEFAULT_INSTITUTION_SLUG = prevSlug;
      }
    });
  });

  describe('3. Registration Modes (Method A vs Method B), Pending Recovery & Email Failure Resilience', () => {
    it('rejects an approved university email submitted in manual_review mode and suggests university_email', async () => {
      const prevMulti = process.env.ENABLE_MULTI_UNIVERSITY;
      const prevSlug = process.env.DEFAULT_INSTITUTION_SLUG;
      process.env.ENABLE_MULTI_UNIVERSITY = 'false';
      process.env.DEFAULT_INSTITUTION_SLUG = iilmSlug;
      try {
        const res = await registerPost(
          new Request('http://localhost:3000/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: 'Mode Mismatch Student',
              email: `mismatch-${unique}@${iilmDomain}`,
              password: 'StrongPassword!2026',
              registrationMode: 'manual_review',
              studentId: '23CS1001',
            }),
          })
        );
        expect(res.status).toBe(400);
        const body = await res.json();
        expect(body.code).toBe('USE_UNIVERSITY_EMAIL_MODE');
        expect(body.suggestedMode).toBe('university_email');
      } finally {
        if (prevMulti === undefined) delete process.env.ENABLE_MULTI_UNIVERSITY;
        else process.env.ENABLE_MULTI_UNIVERSITY = prevMulti;
        if (prevSlug === undefined) delete process.env.DEFAULT_INSTITUTION_SLUG;
        else process.env.DEFAULT_INSTITUTION_SLUG = prevSlug;
      }
    });

    it('handles Method B (manual personal email): blocks campus access while pending, then unlocks after admin approval', async () => {
      const prevMulti = process.env.ENABLE_MULTI_UNIVERSITY;
      const prevSlug = process.env.DEFAULT_INSTITUTION_SLUG;
      process.env.ENABLE_MULTI_UNIVERSITY = 'false';
      process.env.DEFAULT_INSTITUTION_SLUG = iilmSlug;
      const manualEmail = `manual.student.${unique}@gmail.com`;
      createdEmails.push(manualEmail);

      try {
        const regRes = await registerPost(
          new Request('http://localhost:3000/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: 'Manual Review Student',
              email: manualEmail,
              password: 'StrongPassword!2026',
              registrationMode: 'manual_review',
              studentId: '23IILM0042',
            }),
          })
        );
        expect(regRes.status).toBe(201);
        const regBody = await regRes.json();
        expect(regBody.membershipStatus).toBe('PENDING');
        expect(regBody.redirectTo).toContain('mode=manual');

        const cookieHeader = regRes.headers.get('set-cookie')?.split(';')[0] || '';
        expect(cookieHeader).toContain(SESSION_COOKIE_NAME);

        // Pending student MUST NOT access campus reports (403)
        const blockedItemsRes = await itemsGet(
          new Request(`http://localhost:3000/api/items?collegeId=${iilmCollegeId}`, {
            headers: { cookie: cookieHeader },
          })
        );
        expect(blockedItemsRes.status).toBe(403);

        // College Admin approves the pending membership
        const membership = await prisma.collegeMembership.findFirst({
          where: { user: { email: manualEmail }, collegeId: iilmCollegeId },
        });
        expect(membership).not.toBeNull();

        const approveRes = await approveStudentPatch(
          new NextRequest(`http://localhost:3000/api/college-admin/students/${membership!.id}`, {
            method: 'PATCH',
            headers: { cookie: collegeAdminCookie, 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'VERIFIED' }),
          }),
          { params: Promise.resolve({ id: membership!.id }) }
        );
        expect(approveRes.status).toBe(200);

        // Now approved student can read campus reports (200)
        const allowedItemsRes = await itemsGet(
          new Request(`http://localhost:3000/api/items?collegeId=${iilmCollegeId}`, {
            headers: { cookie: cookieHeader },
          })
        );
        expect(allowedItemsRes.status).toBe(200);
      } finally {
        if (prevMulti === undefined) delete process.env.ENABLE_MULTI_UNIVERSITY;
        else process.env.ENABLE_MULTI_UNIVERSITY = prevMulti;
        if (prevSlug === undefined) delete process.env.DEFAULT_INSTITUTION_SLUG;
        else process.env.DEFAULT_INSTITUTION_SLUG = prevSlug;
      }
    });

    it('gracefully survives email provider failure during registration and recovers pending account on retry', async () => {
      const prevMulti = process.env.ENABLE_MULTI_UNIVERSITY;
      const prevSlug = process.env.DEFAULT_INSTITUTION_SLUG;
      const prevProvider = process.env.EMAIL_PROVIDER;
      const prevKey = process.env.RESEND_API_KEY;

      process.env.ENABLE_MULTI_UNIVERSITY = 'false';
      process.env.DEFAULT_INSTITUTION_SLUG = iilmSlug;
      // Simulate broken Resend config so email delivery throws EmailDeliveryError
      process.env.EMAIL_PROVIDER = 'resend';
      delete process.env.RESEND_API_KEY;

      const email = `recovery.student.${unique}@${iilmDomain}`;
      createdEmails.push(email);

      try {
        const firstRes = await registerPost(
          new Request('http://localhost:3000/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: 'Email Failure Student',
              email,
              password: 'StrongPassword!2026',
              registrationMode: 'university_email',
            }),
          })
        );
        // Account created safely instead of crashing with raw 500
        expect(firstRes.status).toBe(201);
        const firstBody = await firstRes.json();
        expect(firstBody.emailDispatched).toBe(false);
        expect(firstBody.redirectTo).toContain('emailFailed=1');

        // Restore working test email provider and retry registration -> pending account recovers cleanly!
        await prisma.rateLimitBucket.deleteMany({});
        process.env.EMAIL_PROVIDER = 'test';
        const retryRes = await registerPost(
          new Request('http://localhost:3000/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: 'Email Failure Student',
              email,
              password: 'StrongPassword!2026',
              registrationMode: 'university_email',
            }),
          })
        );
        expect(retryRes.status).toBe(200);
        const retryBody = await retryRes.json();
        expect(retryBody.recovered).toBe(true);
        expect(retryBody.emailDispatched).toBe(true);

        // OTP resend endpoint works cleanly
        const resendRes = await resendOtpPost(
          new NextRequest('http://localhost:3000/api/auth/resend-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email }),
          })
        );
        expect([200, 429]).toContain(resendRes.status);

        // Wrong password on existing unverified account returns 409 (no unauthorized recovery)
        const wrongPwRes = await registerPost(
          new Request('http://localhost:3000/api/auth/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: 'Attacker',
              email,
              password: 'WrongPassword!2026',
              registrationMode: 'university_email',
            }),
          })
        );
        expect(wrongPwRes.status).toBe(409);
      } finally {
        if (prevMulti === undefined) delete process.env.ENABLE_MULTI_UNIVERSITY;
        else process.env.ENABLE_MULTI_UNIVERSITY = prevMulti;
        if (prevSlug === undefined) delete process.env.DEFAULT_INSTITUTION_SLUG;
        else process.env.DEFAULT_INSTITUTION_SLUG = prevSlug;
        if (prevProvider === undefined) delete process.env.EMAIL_PROVIDER;
        else process.env.EMAIL_PROVIDER = prevProvider;
        if (prevKey !== undefined) process.env.RESEND_API_KEY = prevKey;
      }
    });
  });

  describe('4. Administrator Invitation Security Guard', () => {
    it('refuses assigning college administrator role to a suspended account', async () => {
      const suspendedUser = await prisma.user.findUnique({ where: { id: suspendedUserId } });
      const res = await inviteAdminPost(
        new NextRequest(
          `http://localhost:3000/api/platform-admin/colleges/${iilmCollegeId}/invite-admin`,
          {
            method: 'POST',
            headers: { cookie: platformAdminCookie, 'Content-Type': 'application/json' },
            body: JSON.stringify({
              email: suspendedUser!.email,
              role: 'COLLEGE_ADMIN',
            }),
          }
        ),
        { params: Promise.resolve({ id: iilmCollegeId }) }
      );
      expect(res.status).toBe(400);
    });
  });

  describe('5. Vercel Build Safety, Camera Policy, Storage Aliases & Cron Auth', () => {
    it('bundles self-hosted WOFF2 fonts and eliminates build-time next/font/google network dependency', () => {
      const root = process.cwd();
      const layoutSource = fs.readFileSync(path.join(root, 'src/app/layout.tsx'), 'utf8');
      expect(layoutSource).not.toMatch(/from\s+['"]next\/font\/google['"]/);
      expect(layoutSource).toMatch(/from\s+['"]next\/font\/local['"]/);

      for (const rel of [
        'src/app/fonts/inter-latin.woff2',
        'src/app/fonts/plus-jakarta-sans-latin.woff2',
        'src/app/fonts/jetbrains-mono-latin.woff2',
      ]) {
        const buf = fs.readFileSync(path.join(root, rel));
        expect(buf.subarray(0, 4).toString('ascii')).toBe('wOF2');
        expect(buf.length).toBeGreaterThan(10_000);
      }
    });

    it('permits same-origin camera capture while blocking microphone/geolocation and avoiding redirect loops', () => {
      const nextConfigSrc = fs.readFileSync(path.join(process.cwd(), 'next.config.js'), 'utf8');
      expect(nextConfigSrc).toContain(
        'camera=(self), microphone=(), geolocation=(), browsing-topics=()'
      );
      expect(nextConfigSrc).not.toMatch(/async\s+redirects\s*\(\)/);
    });

    it('resolves canonical and alias bucket environment variables identically across storage helpers', () => {
      const prevBucket = process.env.STORAGE_BUCKET_NAME;
      const prevPublicAlias = process.env.STORAGE_PUBLIC_BUCKET;
      const prevPrivate = process.env.STORAGE_PRIVATE_BUCKET_NAME;
      const prevPrivateAlias = process.env.STORAGE_PRIVATE_BUCKET;

      try {
        delete process.env.STORAGE_BUCKET_NAME;
        delete process.env.STORAGE_PRIVATE_BUCKET_NAME;
        process.env.STORAGE_PUBLIC_BUCKET = 'lostlink-public-alias';
        process.env.STORAGE_PRIVATE_BUCKET = 'lostlink-private-alias';

        expect(getStorageConfig().bucket).toBe('lostlink-public-alias');
        expect(storageConfig.bucketName).toBe('lostlink-public-alias');
        expect(getStorageConfig().privateBucket).toBe('lostlink-private-alias');
        expect(storageConfig.privateBucketName).toBe('lostlink-private-alias');
      } finally {
        if (prevBucket === undefined) delete process.env.STORAGE_BUCKET_NAME;
        else process.env.STORAGE_BUCKET_NAME = prevBucket;
        if (prevPublicAlias === undefined) delete process.env.STORAGE_PUBLIC_BUCKET;
        else process.env.STORAGE_PUBLIC_BUCKET = prevPublicAlias;
        if (prevPrivate === undefined) delete process.env.STORAGE_PRIVATE_BUCKET_NAME;
        else process.env.STORAGE_PRIVATE_BUCKET_NAME = prevPrivate;
        if (prevPrivateAlias === undefined) delete process.env.STORAGE_PRIVATE_BUCKET;
        else process.env.STORAGE_PRIVATE_BUCKET = prevPrivateAlias;
      }
    });

    it('rejects unauthorized requests to /api/cron/maintenance with HTTP 401', async () => {
      const prevCron = process.env.CRON_SECRET;
      try {
        process.env.CRON_SECRET = 'cron-test-secret-0123456789abcdef';
        const unauthRes = await cronMaintenanceGet(
          new Request('http://localhost:3000/api/cron/maintenance')
        );
        expect(unauthRes.status).toBe(401);

        const wrongRes = await cronMaintenanceGet(
          new Request('http://localhost:3000/api/cron/maintenance', {
            headers: { authorization: 'Bearer wrong-secret-value' },
          })
        );
        expect(wrongRes.status).toBe(401);
      } finally {
        if (prevCron === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = prevCron;
      }
    });
  });
});
