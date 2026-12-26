import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { SUDO_COOKIE_NAME } from '@/lib/auth/reauth';
import { hashPassword } from '@/lib/auth/password';
import { generateMfaSecret, generateTotp } from '@/lib/auth/mfa';
import { encryptEvidence, decryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { validateCsrfOrigin } from '@/lib/auth/csrf';
import { checkDistributedRateLimit } from '@/lib/auth/rateLimit';
import { isSafeHttpUrl, isSafeLogoUrl } from '@/lib/validation/url';
import { validateSafeUrl } from '@/lib/security/ssrf';
import { sanitizeInternalPath } from '@/lib/navigation/safeRedirect';
import {
  clearTestEmailOutbox,
  getTestEmailOutbox,
  sendNotificationAlertEmail,
  sendVerificationOtpEmail,
} from '@/lib/email/provider';
import {
  createEmailVerificationOTP,
  verifyEmailVerificationOTP,
} from '@/lib/auth/emailVerification';
import { isSandboxModeEnabled } from '@/lib/auth/sandbox';
import {
  getAuthSecret,
  getEvidenceEncryptionSecret,
  getOtpHmacSecret,
  validateProductionEnv,
} from '@/lib/config/env';
import { generateCampusApiKey } from '@/lib/hybrid/auth';
import { completeMatchingJob } from '@/lib/hybrid/queue';
import { GET as itemsGet, POST as itemsPost } from '@/app/api/items/route';
import { GET as claimsGet, POST as claimsPost } from '@/app/api/claims/route';
import { PATCH as claimReviewPatch } from '@/app/api/claims/[id]/route';
import { GET as matchesGet } from '@/app/api/matches/route';
import { GET as matchDetailGet } from '@/app/api/matches/[id]/route';
import { POST as matchDismissPost } from '@/app/api/matches/[id]/dismiss/route';
import { POST as matchRestorePost } from '@/app/api/matches/[id]/restore/route';
import { GET as conversationsGet } from '@/app/api/conversations/route';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as verifyCollegePost } from '@/app/api/auth/verify-college/route';
import { POST as mfaSetupPost } from '@/app/api/auth/mfa/setup/route';
import { POST as mfaVerifyPost } from '@/app/api/auth/mfa/verify/route';
import { POST as mfaDisablePost } from '@/app/api/auth/mfa/disable/route';
import { PATCH as adminMembershipPatch } from '@/app/api/admin/memberships/[id]/route';
import { PATCH as adminMessageReportsPatch } from '@/app/api/admin/messages/reports/route';
import { PATCH as collegeAdminModerationPatch } from '@/app/api/college-admin/moderation/route';
import { POST as collegeAdminHandoverPost } from '@/app/api/college-admin/handover/route';
import { GET as cronMaintenanceGet } from '@/app/api/cron/maintenance/route';
import { POST as hybridHeartbeatPost } from '@/app/api/hybrid/heartbeat/route';
import { POST as uploadConfirmPost } from '@/app/api/uploads/confirm/route';
import { GET as uploadPrivateGet } from '@/app/api/uploads/private/route';
import { POST as pushSubPost } from '@/app/api/notifications/push/route';
import { GET as configPublicGet } from '@/app/api/config/public/route';
import { GET as healthGet } from '@/app/api/health/route';
import { GET as userExportGet } from '@/app/api/users/me/export/route';
import { DELETE as userDeleteMe } from '@/app/api/users/me/route';
import {
  ClaimStatus,
  CollegeStatus,
  DomainStatus,
  ItemReportType,
  ItemStatus,
  JobStatus,
  MembershipStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';

describe('Phase 10 — 27-Domain Application Security Audit & Remediation Regression Suite', () => {
  const suffix = `p10-${Date.now()}`;
  const repoRoot = process.cwd();

  let collegeAId = '';
  let campusAId = '';
  let collegeBId = '';
  let campusBId = '';

  let studentA1Id = '';
  let studentA2Id = '';
  let studentB1Id = '';
  let dualModAStudentBId = '';
  let adminANoMfaId = '';
  let execMemberAdminId = '';

  let studentA1Cookie = '';
  let studentA2Cookie = '';
  let studentB1Cookie = '';
  let dualModCookie = '';
  let adminANoMfaCookie = '';
  let execMemberAdminCookie = '';

  let membershipA1Id = '';
  let studentA1ItemId = '';
  let studentA2FoundItemId = '';
  let matchAId = '';
  let claimBId = '';
  let messageReportAId = '';
  let itemAForModerationId = '';
  let claimAForHandoverId = '';
  let workerKeyAId = '';

  const createdUserIds: string[] = [];
  const createdCollegeIds: string[] = [];
  const createdTempFilePaths: string[] = [];

  beforeAll(async () => {
    const passwordHash = await hashPassword('Phase10Sec!2026');

    const collegeA = await prisma.college.create({
      data: {
        name: `Audit Campus Alpha ${suffix}`,
        shortName: 'Alpha',
        slug: `audit-alpha-${suffix}`,
        emailDomains: [`alpha-${suffix}.edu`],
        city: 'Greater Noida',
        state: 'Uttar Pradesh',
        country: 'India',
        status: CollegeStatus.ACTIVE,
        domainVerificationStatus: 'VERIFIED',
      },
    });
    collegeAId = collegeA.id;
    createdCollegeIds.push(collegeAId);

    await prisma.collegeEmailDomain.create({
      data: {
        collegeId: collegeAId,
        domain: `alpha-${suffix}.edu`,
        verificationStatus: DomainStatus.VERIFIED,
        isPrimary: true,
        verifiedAt: new Date(),
      },
    });

    const campusA = await prisma.campus.create({
      data: {
        collegeId: collegeAId,
        name: 'Alpha Main Campus',
        code: `A_${suffix.slice(-5)}`,
        addressLabel: 'Sector 1, Greater Noida',
        lostFoundDeskRoom: 'Security Desk A',
        operatingHours: '09:00-18:00',
        contactEmail: `desk@alpha-${suffix}.edu`,
      },
    });
    campusAId = campusA.id;

    const collegeB = await prisma.college.create({
      data: {
        name: `Audit Campus Beta ${suffix}`,
        shortName: 'Beta',
        slug: `audit-beta-${suffix}`,
        emailDomains: [`beta-${suffix}.edu`],
        city: 'Noida',
        state: 'Uttar Pradesh',
        country: 'India',
        status: CollegeStatus.ACTIVE,
        domainVerificationStatus: 'VERIFIED',
      },
    });
    collegeBId = collegeB.id;
    createdCollegeIds.push(collegeBId);

    await prisma.collegeEmailDomain.create({
      data: {
        collegeId: collegeBId,
        domain: `beta-${suffix}.edu`,
        verificationStatus: DomainStatus.VERIFIED,
        isPrimary: true,
        verifiedAt: new Date(),
      },
    });

    const campusB = await prisma.campus.create({
      data: {
        collegeId: collegeBId,
        name: 'Beta Main Campus',
        code: `B_${suffix.slice(-5)}`,
        addressLabel: 'Sector 62, Noida',
        lostFoundDeskRoom: 'Security Desk B',
        operatingHours: '09:00-18:00',
        contactEmail: `desk@beta-${suffix}.edu`,
      },
    });
    campusBId = campusB.id;

    const createTestUser = async (params: {
      name: string;
      email: string;
      role: UserRole;
      mfaEnabled?: boolean;
      mfaSecret?: string | null;
      memberships: Array<{ collegeId: string; role: UserRole; status?: MembershipStatus }>;
    }) => {
      const user = await prisma.user.create({
        data: {
          name: params.name,
          email: params.email,
          passwordHash,
          role: params.role,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          isOnboarded: true,
          mfaEnabled: Boolean(params.mfaEnabled),
          mfaSecret: params.mfaSecret ?? null,
        },
      });
      createdUserIds.push(user.id);

      const createdMemberships = [];
      for (const m of params.memberships) {
        const mem = await prisma.collegeMembership.create({
          data: {
            userId: user.id,
            collegeId: m.collegeId,
            role: m.role,
            status: m.status ?? MembershipStatus.VERIFIED,
            verifiedAt: (m.status ?? MembershipStatus.VERIFIED) === MembershipStatus.VERIFIED ? new Date() : null,
            verificationMethod: 'EMAIL_OTP',
          },
        });
        createdMemberships.push(mem);
      }

      const sess = await createSession(user.id);
      return {
        user,
        memberships: createdMemberships,
        cookie: `${SESSION_COOKIE_NAME}=${sess.token}`,
      };
    };

    const sA1 = await createTestUser({
      name: 'Student A1',
      email: `a1@${`alpha-${suffix}.edu`}`,
      role: UserRole.STUDENT,
      memberships: [{ collegeId: collegeAId, role: UserRole.STUDENT }],
    });
    studentA1Id = sA1.user.id;
    studentA1Cookie = sA1.cookie;
    membershipA1Id = sA1.memberships[0].id;

    const sA2 = await createTestUser({
      name: 'Student A2',
      email: `a2@${`alpha-${suffix}.edu`}`,
      role: UserRole.STUDENT,
      memberships: [{ collegeId: collegeAId, role: UserRole.STUDENT }],
    });
    studentA2Id = sA2.user.id;
    studentA2Cookie = sA2.cookie;

    const sB1 = await createTestUser({
      name: 'Student B1',
      email: `b1@${`beta-${suffix}.edu`}`,
      role: UserRole.STUDENT,
      memberships: [{ collegeId: collegeBId, role: UserRole.STUDENT }],
    });
    studentB1Id = sB1.user.id;
    studentB1Cookie = sB1.cookie;

    // Dual-tenant user: COLLEGE_MODERATOR at College A, ordinary STUDENT at College B
    const dual = await createTestUser({
      name: 'Dual Mod A Student B',
      email: `dual@${`alpha-${suffix}.edu`}`,
      role: UserRole.COLLEGE_MODERATOR,
      memberships: [
        { collegeId: collegeAId, role: UserRole.COLLEGE_MODERATOR },
        { collegeId: collegeBId, role: UserRole.STUDENT },
      ],
    });
    dualModAStudentBId = dual.user.id;
    dualModCookie = dual.cookie;

    // College A Executive Admin WITHOUT MFA enrolled (for S10-01 enforcement checks)
    const adminNoMfa = await createTestUser({
      name: 'Admin A No MFA',
      email: `admin-nomfa@${`alpha-${suffix}.edu`}`,
      role: UserRole.COLLEGE_ADMIN,
      mfaEnabled: false,
      memberships: [{ collegeId: collegeAId, role: UserRole.COLLEGE_ADMIN }],
    });
    adminANoMfaId = adminNoMfa.user.id;
    adminANoMfaCookie = adminNoMfa.cookie;

    // Account with global User.role=STUDENT but per-membership CollegeMembership.role=COLLEGE_ADMIN + MFA enabled
    const execSecret = generateMfaSecret();
    const execMem = await createTestUser({
      name: 'Exec Membership Admin',
      email: `exec-mem@${`alpha-${suffix}.edu`}`,
      role: UserRole.STUDENT,
      mfaEnabled: true,
      mfaSecret: encryptEvidence({ secret: execSecret }),
      memberships: [{ collegeId: collegeAId, role: UserRole.COLLEGE_ADMIN }],
    });
    execMemberAdminId = execMem.user.id;
    execMemberAdminCookie = execMem.cookie;

    // Seed items, match, claim, conversation, and message report for audit scenarios
    const lostA1 = await prisma.item.create({
      data: {
        reportNumber: `LL-P10-${suffix.slice(-5)}-1`,
        reporterId: studentA1Id,
        collegeId: collegeAId,
        campusId: campusAId,
        locationBuilding: 'Central Library',
        type: ItemReportType.LOST,
        name: 'Silver Laptop Charger',
        category: 'electronics',
        color: 'Silver',
        description: 'USB-C 65W charger with braided cord left on 2nd floor.',
        occurredAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        status: ItemStatus.POTENTIAL_MATCH,
      },
    });
    studentA1ItemId = lostA1.id;
    itemAForModerationId = lostA1.id;

    const foundA2 = await prisma.item.create({
      data: {
        reportNumber: `FD-P10-${suffix.slice(-5)}-2`,
        reporterId: studentA2Id,
        collegeId: collegeAId,
        campusId: campusAId,
        locationBuilding: 'Central Library',
        type: ItemReportType.FOUND,
        name: 'Silver USB-C Charger',
        category: 'electronics',
        color: 'Silver',
        description: 'Found braided USB-C charger near study carrel.',
        occurredAt: new Date(Date.now() - 60 * 60 * 1000),
        status: ItemStatus.POTENTIAL_MATCH,
      },
    });
    studentA2FoundItemId = foundA2.id;

    const matchA = await prisma.match.create({
      data: {
        collegeId: collegeAId,
        lostItemId: lostA1.id,
        foundItemId: foundA2.id,
        score: 86,
        status: 'ACTIVE',
        explanation: JSON.stringify({ confidenceTier: 'strong', matchingAttributes: ['category', 'color'] }),
      },
    });
    matchAId = matchA.id;

    const claimA = await prisma.claim.create({
      data: {
        referenceNumber: `CLM-P10-${suffix.slice(-5)}-A`,
        itemId: foundA2.id,
        claimantId: studentA1Id,
        privateEvidenceReference: encryptEvidence({ serial: 'SN-P10-SECRET' }),
        additionalProofNotes: 'Small green sticker on plug.',
        status: ClaimStatus.HANDOVER_PENDING,
      },
    });
    claimAForHandoverId = claimA.id;

    // College B found item reported by dualModAStudentB (who is only a STUDENT at College B)
    const foundByDualAtB = await prisma.item.create({
      data: {
        reportNumber: `FD-P10-${suffix.slice(-5)}-B`,
        reporterId: dualModAStudentBId,
        collegeId: collegeBId,
        campusId: campusBId,
        locationBuilding: 'Beta Cafeteria',
        type: ItemReportType.FOUND,
        name: 'Blue Water Bottle',
        category: 'accessories',
        color: 'Blue',
        description: 'Insulated steel bottle found on table 4.',
        occurredAt: new Date(Date.now() - 90 * 60 * 1000),
        status: ItemStatus.CLAIM_PENDING,
      },
    });

    const claimB = await prisma.claim.create({
      data: {
        referenceNumber: `CLM-P10-${suffix.slice(-5)}-B`,
        itemId: foundByDualAtB.id,
        claimantId: studentB1Id,
        privateEvidenceReference: encryptEvidence({ dent: 'Bottom rim dent' }),
        additionalProofNotes: 'Has initials carved under lid.',
        status: ClaimStatus.PENDING,
      },
    });
    claimBId = claimB.id;

    // Conversation + MessageReport in College A for S10-01 admin MFA moderation checks
    const convA = await prisma.conversation.create({
      data: {
        collegeId: collegeAId,
        itemId: foundA2.id,
        title: 'Audit Chat A',
        participants: {
          create: [{ userId: studentA1Id }, { userId: studentA2Id }],
        },
      },
    });
    const msgA = await prisma.message.create({
      data: {
        conversationId: convA.id,
        senderId: studentA2Id,
        content: 'Sample message for moderation audit.',
      },
    });
    const reportA = await prisma.messageReport.create({
      data: {
        messageId: msgA.id,
        reporterId: studentA1Id,
        reason: 'Audit test flag',
        status: 'PENDING',
      },
    });
    messageReportAId = reportA.id;
  });

  afterAll(async () => {
    for (const p of createdTempFilePaths) {
      try {
        if (fs.existsSync(p)) fs.unlinkSync(p);
      } catch {
        // ignore
      }
    }
    if (workerKeyAId) {
      await prisma.campusWorkerKey.deleteMany({ where: { id: workerKeyAId } }).catch(() => {});
    }
    await prisma.rateLimitBucket
      .deleteMany({
        where: {
          OR: [
            { key: { contains: suffix } },
            { key: { startsWith: 'totp-last-step:' } },
            { key: { startsWith: 'cron-unauth:198.51.100.' } },
            { key: { startsWith: 'hybrid-worker-ip:198.51.100.' } },
          ],
        },
      })
      .catch(() => {});
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } }).catch(() => {});
    }
    if (createdCollegeIds.length > 0) {
      await prisma.college.deleteMany({ where: { id: { in: createdCollegeIds } } }).catch(() => {});
    }
  });

  // ---------------------------------------------------------------------------
  // 1. Live PostgreSQL Row-Level Security (RLS) Enforcement across all 35 tables
  // ---------------------------------------------------------------------------
  it('1. Enforces RLS on all 35 public tables and denies direct anon/authenticated PostgREST queries', async () => {
    const rlsRows = await prisma.$queryRaw<Array<{ tablename: string; rowsecurity: boolean }>>`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public'
      ORDER BY tablename
    `;
    expect(rlsRows.length).toBeGreaterThanOrEqual(35);
    const unprotected = rlsRows.filter((r) => !r.rowsecurity).map((r) => r.tablename);
    expect(unprotected).toEqual([]);

    const permissivePolicies = await prisma.$queryRaw<Array<{ tablename: string; policyname: string }>>`
      SELECT tablename, policyname
      FROM pg_policies
      WHERE schemaname = 'public'
    `;
    expect(permissivePolicies).toEqual([]);

    // Live PostgreSQL non-owner role denial test inside a safely rolled-back transaction:
    // Uses per-table SAVEPOINTs so every single table is verified independently (never masked by 25P02),
    // proving BOTH direct privilege denial (42501) AND RLS deny-by-default (0 rows even when GRANT SELECT exists).
    const sensitiveTables = [
      'User',
      'Item',
      'PrivateItemEvidence',
      'Claim',
      'Message',
      'OutboxEvent',
      'Session',
      'VerificationToken',
    ];

    try {
      await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe(`
          DO $$
          BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'p10_anon_probe') THEN
              CREATE ROLE p10_anon_probe NOLOGIN NOSUPERUSER NOBYPASSRLS;
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'p10_rls_probe') THEN
              CREATE ROLE p10_rls_probe NOLOGIN NOSUPERUSER NOBYPASSRLS;
            END IF;
            GRANT USAGE ON SCHEMA public TO p10_anon_probe, p10_rls_probe;
          END $$;
        `);

        // Part A: Unprivileged anon-equivalent role gets 42501 permission denied on each table independently
        await tx.$executeRawUnsafe(`SET LOCAL ROLE p10_anon_probe`);
        for (const tbl of sensitiveTables) {
          await tx.$executeRawUnsafe(`SAVEPOINT sp_anon`);
          let deniedCode = '';
          try {
            await tx.$queryRawUnsafe(`SELECT 1 FROM public."${tbl}" LIMIT 1`);
          } catch (e) {
            deniedCode = String(e);
            await tx.$executeRawUnsafe(`ROLLBACK TO SAVEPOINT sp_anon`);
          }
          expect(
            deniedCode,
            `Expected 42501 permission denied for anon probe on "${tbl}"`
          ).toContain('42501');
        }

        // Part B: Even if SELECT is granted, RLS deny-by-default hides 100% of rows on every table
        await tx.$executeRawUnsafe(`RESET ROLE`);
        for (const tbl of sensitiveTables) {
          await tx.$executeRawUnsafe(`GRANT SELECT ON TABLE public."${tbl}" TO p10_rls_probe`);
        }
        await tx.$executeRawUnsafe(`SET LOCAL ROLE p10_rls_probe`);
        for (const tbl of sensitiveTables) {
          const rows = await tx.$queryRawUnsafe<Array<unknown>>(
            `SELECT * FROM public."${tbl}" LIMIT 5`
          );
          expect(rows.length, `Expected RLS to return 0 rows on "${tbl}"`).toBe(0);
        }

        throw new Error('ROLLBACK_PROBES_CLEANLY');
      });
    } catch (err) {
      if (!(err instanceof Error) || !err.message.includes('ROLLBACK_PROBES_CLEANLY')) {
        throw err;
      }
    }
  });

  // ---------------------------------------------------------------------------
  // 2. SQL Injection Parameterization across Search, Auth, Conversations & RateLimit
  // ---------------------------------------------------------------------------
  it('2. Safely parameterizes SQLi payloads without schema modification or data disclosure', async () => {
    const sqliPayloads = [
      `' OR '1'='1' --`,
      `'); DROP TABLE "Item"; --`,
      `1; SELECT pg_sleep(1)--`,
    ];

    for (const payload of sqliPayloads) {
      const res = await itemsGet(
        new Request(`http://localhost:3000/api/items?search=${encodeURIComponent(payload)}`, {
          headers: { cookie: studentA1Cookie },
        })
      );
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(Array.isArray(data.items)).toBe(true);
      expect(data.items.length).toBe(0);
    }

    const loginRes = await loginPost(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-real-ip': '198.51.100.21',
        },
        body: JSON.stringify({
          email: `admin' OR '1'='1@example.com`,
          password: `' OR '1'='1`,
        }),
      })
    );
    expect([400, 401]).toContain(loginRes.status);

    const convRes = await conversationsGet(
      new Request('http://localhost:3000/api/conversations', {
        headers: { cookie: studentA1Cookie },
      })
    );
    expect(convRes.status).toBe(200);

    const rl = await checkDistributedRateLimit(`sqli:${suffix}:' OR 1=1 --`, 5, 60_000);
    expect(rl.allowed).toBe(true);

    // Confirm Item table still intact
    const intact = await prisma.item.findUnique({ where: { id: studentA1ItemId } });
    expect(intact?.id).toBe(studentA1ItemId);
  });

  // ---------------------------------------------------------------------------
  // 3. XSS, JSON-LD Breakout Escaping, Email HTML Escaping, CSP & CORS
  // ---------------------------------------------------------------------------
  it('3. Blocks XSS URL schemes, escapes email HTML & JSON-LD tags, and enforces strict CSP with zero wildcard CORS', async () => {
    expect(isSafeHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeHttpUrl('https://user:pass@example.com')).toBe(false);
    expect(isSafeLogoUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeLogoUrl('//evil.example/logo.svg')).toBe(false);
    expect(isSafeLogoUrl('/icons/icon-192.png')).toBe(true);

    clearTestEmailOutbox();
    await sendVerificationOtpEmail({
      to: 'student@example.edu',
      otp: '654321',
      purpose: 'REGISTRATION',
      collegeName: '<img src=x onerror=alert(1)>Campus',
      expiryMinutes: 5,
    });
    await sendNotificationAlertEmail({
      to: 'student@example.edu',
      subject: 'Alert\r\nBcc: attacker@evil.example',
      heading: '<script>alert(1)</script>',
      summary: '"><svg onload=alert(1)>',
      ctaLabel: '<b>Open</b>',
      ctaPath: '//evil.example/phish',
      footerNote: '<iframe src="javascript:alert(1)">',
    });

    const outbox = getTestEmailOutbox();
    expect(outbox.length).toBe(2);
    expect(outbox[0].html).not.toContain('<img src=x');
    expect(outbox[0].html).toContain('&lt;img src=x onerror=alert(1)&gt;Campus');
    expect(outbox[1].subject).not.toContain('\r');
    expect(outbox[1].subject).not.toContain('\n');
    expect(outbox[1].html).not.toContain('<script>alert(1)</script>');
    expect(outbox[1].html).not.toContain('//evil.example/phish');
    expect(outbox[1].html).toContain('/notifications');

    // Verify homepage JSON-LD escapes "<" to prevent </script> breakout (S10-05)
    const homeSource = fs.readFileSync(path.join(repoRoot, 'src/app/page.tsx'), 'utf8');
    expect(homeSource).toContain(`.replace(/</g, '\\\\u003c')`);
    const sampleSerialized = JSON.stringify({ description: '</script><script>alert(1)</script>' }).replace(
      /</g,
      '\\u003c'
    );
    expect(sampleSerialized).not.toContain('</script>');

    // Verify next.config.js headers (CSP, XFO, nosniff, no-store on /api, no wildcard CORS)
    const nextConfigSrc = fs.readFileSync(path.join(repoRoot, 'next.config.js'), 'utf8');
    expect(nextConfigSrc).toContain("frame-ancestors 'none'");
    expect(nextConfigSrc).toContain("object-src 'none'");
    expect(nextConfigSrc).toContain("value: 'DENY'");
    expect(nextConfigSrc).toContain("value: 'nosniff'");
    expect(nextConfigSrc).toContain("value: 'no-store, no-cache, must-revalidate, private'");
    expect(nextConfigSrc).not.toContain('Access-Control-Allow-Origin');
  });

  // ---------------------------------------------------------------------------
  // 4. CSRF Origin / Referer / Sec-Fetch-Site Enforcement (M-9)
  // ---------------------------------------------------------------------------
  it('4. Rejects cross-site, null-origin, spoofed-host, and headerless cookie-authenticated mutations in production', () => {
    const origNodeEnv = process.env.NODE_ENV;
    const origVercel = process.env.VERCEL;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      delete (process.env as Record<string, string | undefined>).VERCEL;

      expect(
        validateCsrfOrigin(
          new Request('https://lostlink.cv/api/items', {
            method: 'POST',
            headers: { host: 'lostlink.cv', 'sec-fetch-site': 'cross-site' },
          })
        ).valid
      ).toBe(false);

      expect(
        validateCsrfOrigin(
          new Request('https://lostlink.cv/api/items', {
            method: 'POST',
            headers: { host: 'lostlink.cv', origin: 'https://evil.example' },
          })
        ).valid
      ).toBe(false);

      expect(
        validateCsrfOrigin(
          new Request('https://lostlink.cv/api/items', {
            method: 'POST',
            headers: { host: 'lostlink.cv', origin: 'null' },
          })
        ).valid
      ).toBe(false);

      // Untrusted X-Forwarded-Host must not allow attacker origin when not on Vercel
      expect(
        validateCsrfOrigin(
          new Request('https://lostlink.cv/api/items', {
            method: 'POST',
            headers: {
              host: 'lostlink.cv',
              'x-forwarded-host': 'evil.example',
              origin: 'https://evil.example',
            },
          })
        ).valid
      ).toBe(false);

      // Missing both Origin and Referer on cookie-authenticated mutation rejected in prod (M-9)
      expect(
        validateCsrfOrigin(
          new Request('https://lostlink.cv/api/items', {
            method: 'POST',
            headers: {
              host: 'lostlink.cv',
              cookie: `${SESSION_COOKIE_NAME}=dummy_jwt_value`,
            },
          })
        ).valid
      ).toBe(false);

      // Matching same-origin passes
      expect(
        validateCsrfOrigin(
          new Request('https://lostlink.cv/api/items', {
            method: 'POST',
            headers: {
              host: 'lostlink.cv',
              origin: 'https://lostlink.cv',
              'sec-fetch-site': 'same-origin',
            },
          })
        ).valid
      ).toBe(true);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = origNodeEnv;
      if (origVercel !== undefined) process.env.VERCEL = origVercel;
    }
  });

  // ---------------------------------------------------------------------------
  // 5. Upload Magic-Byte Verification, Presigned Confirm & Private Media BOLA (C-1, M-5)
  // ---------------------------------------------------------------------------
  it('5. Rejects spoofed magic bytes on presigned upload confirm, path traversal, and cross-tenant private file access', async () => {
    const privateDir = path.join(repoRoot, 'storage', 'private', 'evidence', collegeAId, '2026-12-26');
    fs.mkdirSync(privateDir, { recursive: true });

    // Create a spoofed HTML/JS file pretending to be image/jpeg
    const spoofKey = `evidence/${collegeAId}/2026-12-26/spoof-${suffix}.jpg`;
    const spoofPath = path.join(repoRoot, 'storage', 'private', spoofKey);
    fs.writeFileSync(spoofPath, Buffer.from('<html><script>alert(1)</script></html>', 'utf8'));
    createdTempFilePaths.push(spoofPath);

    await prisma.storedFile.create({
      data: {
        objectKey: spoofKey,
        bucket: 'local',
        visibility: 'PRIVATE_EVIDENCE',
        contentType: 'image/jpeg',
        fileSize: 38,
        collegeId: collegeAId,
        uploaderId: studentA1Id,
        status: 'PENDING_UPLOAD',
      },
    });

    const confirmRes = await uploadConfirmPost(
      new Request('http://localhost:3000/api/uploads/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: studentA1Cookie },
        body: JSON.stringify({ objectKey: spoofKey, isPrivate: true, collegeId: collegeAId }),
      })
    );
    expect(confirmRes.status).toBe(400);
    const updatedSpoof = await prisma.storedFile.findUnique({ where: { objectKey: spoofKey } });
    expect(updatedSpoof?.status).toBe('DELETED');

    // Valid private PNG uploaded by Student A1, verify unauthorized Student B1 & path traversal rejected
    const validKey = `evidence/${collegeAId}/2026-12-26/valid-${suffix}.png`;
    const validPath = path.join(repoRoot, 'storage', 'private', validKey);
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    fs.writeFileSync(validPath, pngBytes);
    createdTempFilePaths.push(validPath);

    await prisma.storedFile.create({
      data: {
        objectKey: validKey,
        bucket: 'local',
        visibility: 'PRIVATE_EVIDENCE',
        contentType: 'image/png',
        fileSize: pngBytes.length,
        collegeId: collegeAId,
        uploaderId: studentA1Id,
        itemId: studentA1ItemId,
        status: 'ATTACHED',
      },
    });

    // Traversal rejected
    const travRes = await uploadPrivateGet(
      new NextRequest('http://localhost:3000/api/uploads/private?key=../../package.json', {
        headers: { cookie: studentA1Cookie },
      })
    );
    expect(travRes.status).toBe(403);

    // Cross-tenant Student B1 rejected
    const b1Res = await uploadPrivateGet(
      new NextRequest(`http://localhost:3000/api/uploads/private?key=${encodeURIComponent(validKey)}`, {
        headers: { cookie: studentB1Cookie },
      })
    );
    expect(b1Res.status).toBe(403);

    // Same-tenant unrelated Student A2 also rejected for A1's private item evidence
    const a2Res = await uploadPrivateGet(
      new NextRequest(`http://localhost:3000/api/uploads/private?key=${encodeURIComponent(validKey)}`, {
        headers: { cookie: studentA2Cookie },
      })
    );
    expect(a2Res.status).toBe(403);

    // Owner Student A1 allowed
    const a1Res = await uploadPrivateGet(
      new NextRequest(`http://localhost:3000/api/uploads/private?key=${encodeURIComponent(validKey)}`, {
        headers: { cookie: studentA1Cookie },
      })
    );
    expect(a1Res.status).toBe(200);
  });

  // ---------------------------------------------------------------------------
  // 6. Cross-Tenant claimantEmail Isolation, Suspended-Membership Match/Claim Guard,
  //    Staff verify-college Block & User-Scoped Item.idempotencyKey (S10-02, S10-03, L-4)
  // ---------------------------------------------------------------------------
  it('6. Enforces per-claim claimantEmail isolation, suspended-membership match/claim blocking, staff verify-college block, and user-scoped idempotencyKey', async () => {
    // 6a. Dual-tenant user (COLLEGE_MODERATOR at College A, STUDENT finder at College B)
    // must NOT see Student B1's claimantEmail on College B claims!
    const dualClaimsRes = await claimsGet(
      new Request('http://localhost:3000/api/claims', {
        headers: { cookie: dualModCookie },
      })
    );
    expect(dualClaimsRes.status).toBe(200);
    const dualClaimsData = await dualClaimsRes.json();
    const collegeBClaim = dualClaimsData.claims.find((c: { id: string }) => c.id === claimBId);
    const collegeAClaim = dualClaimsData.claims.find((c: { id: string }) => c.id === claimAForHandoverId);
    expect(collegeBClaim).toBeDefined();
    expect(collegeBClaim.claimantEmail).toBeNull(); // S10-02 fix!
    expect(collegeAClaim).toBeDefined();
    expect(collegeAClaim.claimantEmail).toBe(`a1@alpha-${suffix}.edu`);

    // 6b. Suspended student membership immediately loses access to College A matches & claims
    await prisma.collegeMembership.update({
      where: { id: membershipA1Id },
      data: { status: MembershipStatus.SUSPENDED },
    });
    try {
      const mListRes = await matchesGet(
        new Request('http://localhost:3000/api/matches', {
          headers: { cookie: studentA1Cookie },
        })
      );
      expect(mListRes.status).toBe(200);
      expect((await mListRes.json()).matches).toEqual([]);

      const mDetailRes = await matchDetailGet(
        new Request(`http://localhost:3000/api/matches/${matchAId}`, {
          headers: { cookie: studentA1Cookie },
        }),
        { params: Promise.resolve({ id: matchAId }) }
      );
      expect(mDetailRes.status).toBe(403);

      const mDismissRes = await matchDismissPost(
        new Request(`http://localhost:3000/api/matches/${matchAId}/dismiss`, {
          method: 'POST',
          headers: { cookie: studentA1Cookie },
        }),
        { params: Promise.resolve({ id: matchAId }) }
      );
      expect(mDismissRes.status).toBe(403);

      const mRestoreRes = await matchRestorePost(
        new Request(`http://localhost:3000/api/matches/${matchAId}/restore`, {
          method: 'POST',
          headers: { cookie: studentA1Cookie },
        }),
        { params: Promise.resolve({ id: matchAId }) }
      );
      expect(mRestoreRes.status).toBe(403);

      const cListRes = await claimsGet(
        new Request('http://localhost:3000/api/claims', {
          headers: { cookie: studentA1Cookie },
        })
      );
      expect(cListRes.status).toBe(200);
      expect((await cListRes.json()).claims).toEqual([]);
    } finally {
      await prisma.collegeMembership.update({
        where: { id: membershipA1Id },
        data: { status: MembershipStatus.VERIFIED },
      });
    }

    // 6c. verify-college blocks accounts with per-membership staff role even if User.role === STUDENT
    const verifyStaffRes = await verifyCollegePost(
      new NextRequest('http://localhost:3000/api/auth/verify-college', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: `exec-mem@alpha-${suffix}.edu`,
          collegeId: collegeAId,
          otpCode: '123456',
        }),
      })
    );
    expect(verifyStaffRes.status).toBe(403);

    // 6d. User-scoped Item.idempotencyKey (S10-03 / L-4):
    // User A1 and User B1 submit the EXACT SAME client idempotencyKey -> both succeed cleanly with distinct items,
    // and User A1 retrying the same key returns A1's original item without duplicating or throwing P2002.
    const sharedKey = `shared-key-${suffix}`;
    const payloadA1 = {
      type: 'LOST',
      title: 'Black Earbuds Case',
      category: 'electronics',
      color: 'Black',
      description: 'Lost matte black earbuds case near lecture hall.',
      dateIncident: '2026-12-25',
      collegeId: collegeAId,
      campusId: campusAId,
      locationDescription: 'Lecture Hall 2',
      idempotencyKey: sharedKey,
    };
    const payloadB1 = {
      type: 'LOST',
      title: 'Green Notebook',
      category: 'documents',
      color: 'Green',
      description: 'Lost green lab notebook in chemistry corridor.',
      dateIncident: '2026-12-25',
      collegeId: collegeBId,
      campusId: campusBId,
      locationDescription: 'Chemistry Lab',
      idempotencyKey: sharedKey,
    };

    const resA1First = await itemsPost(
      new Request('http://localhost:3000/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: studentA1Cookie },
        body: JSON.stringify(payloadA1),
      })
    );
    expect(resA1First.status).toBe(201);
    const itemA1First = (await resA1First.json()).item;

    const resB1SameKey = await itemsPost(
      new Request('http://localhost:3000/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: studentB1Cookie },
        body: JSON.stringify(payloadB1),
      })
    );
    expect(resB1SameKey.status).toBe(201);
    const itemB1Created = (await resB1SameKey.json()).item;
    expect(itemB1Created.id).not.toBe(itemA1First.id);
    expect(itemB1Created.collegeId).toBe(collegeBId);

    const resA1Retry = await itemsPost(
      new Request('http://localhost:3000/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: studentA1Cookie },
        body: JSON.stringify(payloadA1),
      })
    );
    expect(resA1Retry.status).toBe(201);
    expect((await resA1Retry.json()).item.id).toBe(itemA1First.id);
  });

  // ---------------------------------------------------------------------------
  // 7. Mandatory Admin MFA Enforcement, Per-Membership Disable Block & Cross-Endpoint TOTP Anti-Replay (S10-01)
  // ---------------------------------------------------------------------------
  it('7. Enforces mandatory admin MFA across all admin mutations, blocks per-membership admin MFA disable, and prevents cross-endpoint TOTP & OTP replay', async () => {
    const origRequireMfa = process.env.REQUIRE_ADMIN_MFA;
    try {
      process.env.REQUIRE_ADMIN_MFA = 'true';

      // Admin without MFA receives 403 on all 4 previously-ungated admin mutation endpoints (S10-01)
      const memRes = await adminMembershipPatch(
        new Request(`http://localhost:3000/api/admin/memberships/${membershipA1Id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', cookie: adminANoMfaCookie },
          body: JSON.stringify({ status: 'VERIFIED' }),
        }),
        { params: Promise.resolve({ id: membershipA1Id }) }
      );
      expect(memRes.status).toBe(403);

      const msgRepRes = await adminMessageReportsPatch(
        new Request('http://localhost:3000/api/admin/messages/reports', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', cookie: adminANoMfaCookie },
          body: JSON.stringify({ reportId: messageReportAId, status: 'DISMISSED' }),
        })
      );
      expect(msgRepRes.status).toBe(403);

      const modRes = await collegeAdminModerationPatch(
        new NextRequest('http://localhost:3000/api/college-admin/moderation', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json', cookie: adminANoMfaCookie },
          body: JSON.stringify({ action: 'DISMISS_ITEM_FLAG', targetId: itemAForModerationId }),
        })
      );
      expect(modRes.status).toBe(403);

      const handoverRes = await collegeAdminHandoverPost(
        new NextRequest('http://localhost:3000/api/college-admin/handover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: adminANoMfaCookie },
          body: JSON.stringify({ claimId: claimAForHandoverId, code: '123456' }),
        })
      );
      expect(handoverRes.status).toBe(403);

      // Account with User.role=STUDENT but CollegeMembership.role=COLLEGE_ADMIN cannot disable MFA when required
      const disableExecRes = await mfaDisablePost(
        new Request('http://localhost:3000/api/auth/mfa/disable', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: execMemberAdminCookie },
          body: JSON.stringify({ password: 'Phase10Sec!2026', code: '000000' }),
        })
      );
      expect(disableExecRes.status).toBe(403);
      expect((await disableExecRes.json()).code).toBe('ADMIN_MFA_MANDATORY');
    } finally {
      if (origRequireMfa === undefined) delete process.env.REQUIRE_ADMIN_MFA;
      else process.env.REQUIRE_ADMIN_MFA = origRequireMfa;
    }

    // Cross-endpoint TOTP step replay block: TOTP code consumed at /api/auth/mfa/verify cannot be replayed at /api/auth/mfa/disable
    const setupRes = await mfaSetupPost(
      new Request('http://localhost:3000/api/auth/mfa/setup', {
        method: 'POST',
        headers: { cookie: studentA2Cookie },
      })
    );
    expect(setupRes.status).toBe(200);
    const { secret, recoveryCodes } = await setupRes.json();
    const { code: currentCode } = generateTotp(secret);

    const verifyRes = await mfaVerifyPost(
      new Request('http://localhost:3000/api/auth/mfa/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: studentA2Cookie },
        body: JSON.stringify({ code: currentCode }),
      })
    );
    expect(verifyRes.status).toBe(200);

    // Re-setup while active blocked with 409 (H-3), and re-verify while active also blocked with 409
    const reSetupRes = await mfaSetupPost(
      new Request('http://localhost:3000/api/auth/mfa/setup', {
        method: 'POST',
        headers: { cookie: studentA2Cookie },
      })
    );
    expect(reSetupRes.status).toBe(409);

    const reVerifyRes = await mfaVerifyPost(
      new Request('http://localhost:3000/api/auth/mfa/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: studentA2Cookie },
        body: JSON.stringify({ code: currentCode }),
      })
    );
    expect(reVerifyRes.status).toBe(409);

    // Cross-endpoint TOTP step replay block: consume currentCode via /api/auth/login Step 2,
    // then verify replaying that exact same TOTP code on /api/auth/mfa/disable MUST fail with 400!
    const loginStep1 = await loginPost(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '198.51.100.77' },
        body: JSON.stringify({
          email: `a2@alpha-${suffix}.edu`,
          password: 'Phase10Sec!2026',
        }),
      })
    );
    expect(loginStep1.status).toBe(200);
    const step1Json = await loginStep1.json();
    expect(step1Json.mfaRequired).toBe(true);

    const loginStep2 = await loginPost(
      new Request('http://localhost:3000/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-real-ip': '198.51.100.77' },
        body: JSON.stringify({
          email: `a2@alpha-${suffix}.edu`,
          password: 'Phase10Sec!2026',
          totpCode: currentCode,
          mfaChallengeToken: step1Json.mfaChallengeToken,
        }),
      })
    );
    expect(loginStep2.status).toBe(200);

    const replayDisableRes = await mfaDisablePost(
      new Request('http://localhost:3000/api/auth/mfa/disable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: studentA2Cookie },
        body: JSON.stringify({ password: 'Phase10Sec!2026', code: currentCode }),
      })
    );
    expect(replayDisableRes.status).toBe(400);

    // Disabling with an unused single-use recovery code succeeds cleanly
    const cleanDisableRes = await mfaDisablePost(
      new Request('http://localhost:3000/api/auth/mfa/disable', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: studentA2Cookie },
        body: JSON.stringify({ password: 'Phase10Sec!2026', code: recoveryCodes[0] }),
      })
    );
    expect(cleanDisableRes.status).toBe(200);

    // OTP purpose binding & production sandbox disablement
    const otpEmail = `otp-check-${suffix}@alpha-${suffix}.edu`;
    const rawOtp = await createEmailVerificationOTP(otpEmail, collegeAId, undefined, {
      purpose: 'REGISTRATION',
      collegeName: 'Alpha',
    });
    const wrongPurpose = await verifyEmailVerificationOTP(otpEmail, rawOtp, collegeAId, {
      purpose: 'LOGIN_OTP',
      allowSandbox: false,
    });
    expect(wrongPurpose.success).toBe(false);

    const origNodeEnv = process.env.NODE_ENV;
    const origSandbox = process.env.AUTH_SANDBOX_MODE;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      process.env.AUTH_SANDBOX_MODE = 'true';
      expect(isSandboxModeEnabled()).toBe(false);
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = origNodeEnv;
      if (origSandbox === undefined) delete process.env.AUTH_SANDBOX_MODE;
      else process.env.AUTH_SANDBOX_MODE = origSandbox;
    }
  });

  // ---------------------------------------------------------------------------
  // 8. Webhook / Machine Auth, Cross-Tenant Worker Isolation & Rate Limiting (S10-04)
  // ---------------------------------------------------------------------------
  it('8. Enforces timing-safe CRON_SECRET + rate limiting and prevents cross-tenant hybrid worker job completion', async () => {
    const origCron = process.env.CRON_SECRET;
    try {
      process.env.CRON_SECRET = 'super_secure_test_cron_secret_32bytes_min';
      const unauthIp = '198.51.100.44';
      for (let i = 0; i < 10; i++) {
        const res = await cronMaintenanceGet(
          new Request('http://localhost:3000/api/cron/maintenance', {
            headers: {
              authorization: 'Bearer wrong-secret',
              'x-real-ip': unauthIp,
            },
          })
        );
        expect(res.status).toBe(401);
      }
      const throttledRes = await cronMaintenanceGet(
        new Request('http://localhost:3000/api/cron/maintenance', {
          headers: {
            authorization: 'Bearer wrong-secret',
            'x-real-ip': unauthIp,
          },
        })
      );
      expect(throttledRes.status).toBe(429);
    } finally {
      if (origCron === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = origCron;
    }

    // Create CampusWorkerKey scoped to College A and a MatchingJob belonging to College B
    const generated = generateCampusApiKey();
    const wk = await prisma.campusWorkerKey.create({
      data: {
        workerId: `worker-alpha-${suffix}`,
        collegeId: collegeAId,
        name: 'Alpha Scoped Worker',
        apiKeyHash: generated.hash,
        keyPrefix: generated.prefix,
        status: 'ACTIVE',
      },
    });
    workerKeyAId = wk.id;

    // Oversized bearer token fast-rejected with 403
    const oversizedRes = await hybridHeartbeatPost(
      new Request('http://localhost:3000/api/hybrid/heartbeat', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${'x'.repeat(300)}`,
          'x-real-ip': '198.51.100.55',
        },
        body: JSON.stringify({}),
      })
    );
    expect(oversizedRes.status).toBe(403);

    const jobB = await prisma.matchingJob.create({
      data: {
        collegeId: collegeBId,
        reportId: studentA2FoundItemId,
        itemType: ItemReportType.FOUND,
        status: JobStatus.LEASED,
        assignedWorkerId: wk.workerId,
        leaseExpiresAt: new Date(Date.now() + 60_000),
        payload: '{}',
      },
    });

    const crossTenantComplete = await completeMatchingJob(
      jobB.id,
      wk.workerId,
      { matches: [], executionTimeMs: 5, workerId: wk.workerId },
      collegeAId
    );
    expect(crossTenantComplete.success).toBe(false);
    expect(crossTenantComplete.error).toMatch(/Cross-institution/i);
  });

  // ---------------------------------------------------------------------------
  // 9. SSRF, Open Redirects, Web Push Forged-Key Hijack & Service Worker Safety (S10-05)
  // ---------------------------------------------------------------------------
  it('9. Rejects SSRF private/metadata URLs, open redirects, forged-key push endpoint takeovers, and unsafe SW push paths', async () => {
    expect(validateSafeUrl('http://169.254.169.254/latest/meta-data/').safe).toBe(false);
    expect(validateSafeUrl('https://127.0.0.1/admin').safe).toBe(false);
    expect(validateSafeUrl('https://[::ffff:127.0.0.1]/secret').safe).toBe(false);
    expect(validateSafeUrl('https://service.internal/api').safe).toBe(false);
    expect(validateSafeUrl('https://example.com:8443/hook').safe).toBe(false);

    expect(sanitizeInternalPath('//evil.example')).toBeNull();
    expect(sanitizeInternalPath('/\\evil.example')).toBeNull();
    expect(sanitizeInternalPath('https://evil.example')).toBeNull();
    expect(sanitizeInternalPath('/javascript:alert(1)')).toBeNull();
    expect(sanitizeInternalPath('/discover?category=electronics')).toBe('/discover?category=electronics');

    // Verify public/sw.js enforces safe internal paths (!startsWith('//') && !startsWith('/\\'))
    const swSrc = fs.readFileSync(path.join(repoRoot, 'public/sw.js'), 'utf8');
    expect(swSrc).toContain("!candidate.startsWith('//')");
    expect(swSrc).toContain("!candidate.startsWith('/\\\\')");
    expect(swSrc).toContain("url.pathname.startsWith('/api/')");
    expect(swSrc).toContain("url.pathname.startsWith('/_next/')");

    // Verify POST /api/notifications/push blocks SSRF AND cross-user endpoint takeover even with DIFFERENT forged keys (S10-05)
    const origVapid = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    try {
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';

      const ssrfPush = await pushSubPost(
        new Request('http://localhost:3000/api/notifications/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: studentA1Cookie },
          body: JSON.stringify({
            endpoint: 'https://169.254.169.254/latest/meta-data/',
            keys: { p256dh: 'A'.repeat(64), auth: 'B'.repeat(22) },
          }),
        })
      );
      expect(ssrfPush.status).toBe(400);

      const endpoint = `https://fcm.googleapis.com/fcm/send/p10-${suffix}`;
      const subA1 = await pushSubPost(
        new Request('http://localhost:3000/api/notifications/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: studentA1Cookie },
          body: JSON.stringify({
            endpoint,
            keys: { p256dh: 'A'.repeat(64), auth: 'B'.repeat(22) },
          }),
        })
      );
      expect(subA1.status).toBe(200);

      // Attacker (Student A2) attempts takeover of A1's endpoint using DIFFERENT forged keys -> MUST return 409!
      const forgedTakeover = await pushSubPost(
        new Request('http://localhost:3000/api/notifications/push', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', cookie: studentA2Cookie },
          body: JSON.stringify({
            endpoint,
            keys: { p256dh: 'C'.repeat(64), auth: 'D'.repeat(22) },
          }),
        })
      );
      expect(forgedTakeover.status).toBe(409);
    } finally {
      if (origVapid === undefined) delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      else process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = origVapid;
    }
  });

  // ---------------------------------------------------------------------------
  // 10. Weak Secrets Fail-Closed, Private Evidence Tamper Protection,
  //     Data Export Redaction & Account Deletion Custody Guard + Cookie Expiry
  // ---------------------------------------------------------------------------
  it('10. Fails closed on weak prod secrets, redacts sensitive fields in export, and guards active handovers on account deletion', async () => {
    const prodCheck = validateProductionEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
      VERCEL: '1',
      AUTH_SECRET: 'dev_secret_too_weak',
      EVIDENCE_ENCRYPTION_KEY: 'change_me',
      OTP_HMAC_SECRET: 'short',
      EMAIL_PROVIDER: 'test',
      STORAGE_PROVIDER: 'local',
    } as unknown as NodeJS.ProcessEnv);
    expect(prodCheck.valid).toBe(false);
    expect(prodCheck.errors.length).toBeGreaterThanOrEqual(6);

    const origNodeEnv = process.env.NODE_ENV;
    const origAuth = process.env.AUTH_SECRET;
    const origOtp = process.env.OTP_HMAC_SECRET;
    const origEv = process.env.EVIDENCE_ENCRYPTION_KEY;
    try {
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      process.env.AUTH_SECRET = 'short_weak';
      process.env.OTP_HMAC_SECRET = 'short_weak';
      process.env.EVIDENCE_ENCRYPTION_KEY = 'short_weak';
      expect(() => getAuthSecret()).toThrow();
      expect(() => getOtpHmacSecret()).toThrow();
      expect(() => getEvidenceEncryptionSecret()).toThrow();
    } finally {
      (process.env as Record<string, string | undefined>).NODE_ENV = origNodeEnv;
      if (origAuth === undefined) delete process.env.AUTH_SECRET;
      else process.env.AUTH_SECRET = origAuth;
      if (origOtp === undefined) delete process.env.OTP_HMAC_SECRET;
      else process.env.OTP_HMAC_SECRET = origOtp;
      if (origEv === undefined) delete process.env.EVIDENCE_ENCRYPTION_KEY;
      else process.env.EVIDENCE_ENCRYPTION_KEY = origEv;
    }

    // Tampered AES-256-GCM ciphertext fails closed to null (L-4 / M-11)
    const cipher = encryptEvidence({ secretSerial: 'XYZ-987' });
    const parsedCipher = JSON.parse(cipher);
    parsedCipher.tag = crypto.randomBytes(16).toString('hex');
    expect(decryptEvidence(JSON.stringify(parsedCipher))).toBeNull();

    // Public endpoints expose zero secrets or database URLs
    const pubCfg = await (await configPublicGet()).json();
    const pubCfgText = JSON.stringify(pubCfg);
    expect(pubCfgText).not.toContain('DATABASE_URL');
    expect(pubCfgText).not.toContain('RESEND_API_KEY');
    expect(pubCfgText).not.toContain('AUTH_SECRET');
    const healthData = await (await healthGet()).json();
    expect(JSON.stringify(healthData)).not.toContain('postgresql://');

    // Data export redacts secrets & push keys while including authored messages and push device count
    const exportRes = await userExportGet(
      new Request('http://localhost:3000/api/users/me/export', {
        headers: { cookie: studentA2Cookie },
      })
    );
    expect(exportRes.status).toBe(200);
    const exportedText = await exportRes.text();
    const exported = JSON.parse(exportedText);
    expect(Array.isArray(exported.sentMessages)).toBe(true);
    expect(exported.sentMessages.length).toBeGreaterThanOrEqual(1);
    expect(Array.isArray(exported.pushDevices)).toBe(true);
    expect(exportedText).not.toContain('passwordHash');
    expect(exportedText).not.toContain('mfaSecret');
    expect(exportedText).not.toContain('mfaRecoveryCodes');
    expect(exportedText).not.toContain('p256dh');
    expect(exportedText).not.toContain('handoverCode');

    // Account deletion blocked with 409 while user holds an active HANDOVER_PENDING claim/found item (S10-05)
    const blockedDeleteRes = await userDeleteMe(
      new Request('http://localhost:3000/api/users/me', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json', cookie: studentA2Cookie },
        body: JSON.stringify({ confirm: 'DELETE', currentPassword: 'Phase10Sec!2026' }),
      })
    );
    expect(blockedDeleteRes.status).toBe(409);
    expect((await blockedDeleteRes.json()).code).toBe('ACTIVE_HANDOVER_IN_PROGRESS');

    // Separate disposable account with zero active handovers deletes cleanly and expires both session & sudo cookies
    const disposableHash = await hashPassword('Disposable!2026');
    const disposable = await prisma.user.create({
      data: {
        name: 'Disposable Delete Test',
        email: `delete-me-${suffix}@alpha-${suffix}.edu`,
        passwordHash: disposableHash,
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        isOnboarded: true,
      },
    });
    createdUserIds.push(disposable.id);
    const dispSess = await createSession(disposable.id);

    const deleteRes = await userDeleteMe(
      new Request('http://localhost:3000/api/users/me', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          cookie: `${SESSION_COOKIE_NAME}=${dispSess.token}; ${SUDO_COOKIE_NAME}=stale_sudo`,
        },
        body: JSON.stringify({ confirm: 'DELETE', currentPassword: 'Disposable!2026' }),
      })
    );
    expect(deleteRes.status).toBe(200);
    const setCookies = deleteRes.headers.getSetCookie
      ? deleteRes.headers.getSetCookie().join('; ')
      : deleteRes.headers.get('set-cookie') || '';
    expect(setCookies).toContain(`${SESSION_COOKIE_NAME}=;`);
    expect(setCookies).toContain(`${SUDO_COOKIE_NAME}=;`);
    expect(await prisma.user.findUnique({ where: { id: disposable.id } })).toBeNull();

    // Suppress unused helper import warnings by validating claim creation & review error behavior cleanly
    const selfClaimRes = await claimsPost(
      new Request('http://localhost:3000/api/claims', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: studentA2Cookie },
        body: JSON.stringify({
          itemId: studentA2FoundItemId,
          verificationNotes: 'Self claim must fail.',
        }),
      })
    );
    expect(selfClaimRes.status).toBe(400);

    const outsiderReviewRes = await claimReviewPatch(
      new Request(`http://localhost:3000/api/claims/${claimBId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', cookie: studentA1Cookie },
        body: JSON.stringify({ status: 'APPROVED' }),
      }),
      { params: Promise.resolve({ id: claimBId }) }
    );
    expect(outsiderReviewRes.status).toBe(403);
  });
});
