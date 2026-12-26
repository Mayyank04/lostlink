import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import { prisma, normalizeDatabaseUrl, inspectDatabaseConnectionConfig } from '@/lib/db';
import { validateProductionEnv } from '@/lib/config/env';
import { classifyDatabaseError } from '@/lib/config/institution';
import {
  evaluateVerificationReadiness,
  getEmailProviderReadiness,
  getStorageReadiness,
  getStudentFriendlyStatusMessage,
} from '@/lib/api/serviceStatus';
import { GET as publicConfigGet } from '@/app/api/config/public/route';
import { GET as healthReadyGet } from '@/app/api/health/ready/route';
import { GET as cronMaintenanceGet } from '@/app/api/cron/maintenance/route';
import { claimService } from '@/server/services/claim.service';
import { hashPassword } from '@/lib/auth/password';
import { ConflictError } from '@/lib/errors';
import {
  ClaimStatus,
  CollegeStatus,
  DomainStatus,
  ItemReportType,
  ItemStatus,
  MembershipStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';

describe('Phase 01 — Database, Migration, RLS, Readiness Contract & Concurrency Verification', () => {
  const unique = `p1_${Date.now().toString(36)}`;
  let collegeId = '';
  let campusId = '';
  let locationId = '';
  let finderId = '';
  let claimant1Id = '';
  let claimant2Id = '';
  const createdItemIds: string[] = [];
  const createdConversationIds: string[] = [];

  beforeAll(async () => {
    const college = await prisma.college.create({
      data: {
        name: `Phase01 Staging Institute ${unique}`,
        shortName: 'P1SI',
        slug: `p1-staging-${unique}`,
        emailDomains: [`p1-${unique}.edu`],
        city: 'Greater Noida',
        state: 'Uttar Pradesh',
        country: 'India',
        status: CollegeStatus.ACTIVE,
        domainVerificationStatus: 'VERIFIED',
        domains: {
          create: {
            domain: `p1-${unique}.edu`,
            verificationStatus: DomainStatus.VERIFIED,
            verifiedAt: new Date(),
            isPrimary: true,
          },
        },
        campuses: {
          create: {
            name: 'Staging North Campus',
            code: `P1_${unique.slice(-5)}`,
            addressLabel: 'Knowledge Park II',
            locations: {
              create: {
                name: 'Central Library Desk',
                building: 'Library Block',
                locationType: 'library',
                hasDesk: true,
              },
            },
          },
        },
      },
      include: { campuses: { include: { locations: true } } },
    });

    collegeId = college.id;
    campusId = college.campuses[0].id;
    locationId = college.campuses[0].locations[0].id;

    const pwHash = await hashPassword('Phase01StrongPass!2026');

    const [finder, c1, c2] = await Promise.all([
      prisma.user.create({
        data: {
          name: 'Phase01 Finder',
          email: `finder.${unique}@p1-${unique}.edu`,
          passwordHash: pwHash,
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
      }),
      prisma.user.create({
        data: {
          name: 'Phase01 Claimant One',
          email: `claimant1.${unique}@p1-${unique}.edu`,
          passwordHash: pwHash,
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
      }),
      prisma.user.create({
        data: {
          name: 'Phase01 Claimant Two',
          email: `claimant2.${unique}@p1-${unique}.edu`,
          passwordHash: pwHash,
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
      }),
    ]);

    finderId = finder.id;
    claimant1Id = c1.id;
    claimant2Id = c2.id;
  });

  afterAll(async () => {
    if (createdConversationIds.length > 0) {
      await prisma.conversation.deleteMany({ where: { id: { in: createdConversationIds } } });
    }
    if (createdItemIds.length > 0) {
      await prisma.claim.deleteMany({ where: { itemId: { in: createdItemIds } } });
      await prisma.item.deleteMany({ where: { id: { in: createdItemIds } } });
    }
    const userIds = [finderId, claimant1Id, claimant2Id].filter(Boolean);
    if (userIds.length > 0) {
      await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    }
    if (collegeId) {
      await prisma.college.deleteMany({ where: { id: collegeId } });
    }
  });

  describe('1. Pooling, Direct URL Topology & Production Env Validation', () => {
    it('normalizes Supabase Transaction Pooler :6543 URLs with pgbouncer=true and serverless limits', () => {
      const prevVercel = process.env.VERCEL;
      process.env.VERCEL = '1';
      try {
        const pooled = normalizeDatabaseUrl(
          'postgresql://postgres.ref:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?sslmode=require'
        );
        expect(pooled).toContain('pgbouncer=true');
        expect(pooled).toContain('connection_limit=1');
        expect(pooled).toContain('pool_timeout=15');
        expect(pooled).toContain('connect_timeout=10');

        const direct = 'postgresql://postgres@127.0.0.1:5439/lostlink_test?schema=public';
        expect(normalizeDatabaseUrl(direct)).toBe(direct);
      } finally {
        if (prevVercel === undefined) delete process.env.VERCEL;
        else process.env.VERCEL = prevVercel;
      }
    });

    it('detects misconfigured DIRECT_URL pointing to transaction pooler :6543 without leaking credentials', () => {
      const diag = inspectDatabaseConnectionConfig(
        'postgresql://postgres.ref:supersecret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
        'postgresql://postgres.ref:supersecret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true'
      );
      expect(diag.databaseUsesPooler).toBe(true);
      expect(diag.directUsesPooler).toBe(true);
      expect(diag.warnings.some((w) => w.includes('DIRECT_URL'))).toBe(true);
      expect(JSON.stringify(diag)).not.toContain('supersecret');
    });

    it('rejects non-routable EMAIL_FROM domains in validateProductionEnv', () => {
      const res = validateProductionEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://postgres.ref:pass@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true',
        DIRECT_URL: 'postgresql://postgres.ref:pass@aws-0-ap-south-1.pooler.supabase.com:5432/postgres',
        AUTH_SECRET: 'a'.repeat(40),
        EVIDENCE_ENCRYPTION_KEY: 'b'.repeat(40),
        OTP_HMAC_SECRET: 'c'.repeat(40),
        EMAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 're_live_valid_key_1234567890',
        EMAIL_FROM: 'LostLink <noreply@lostlink.local>',
        STORAGE_PROVIDER: 'supabase',
        SUPABASE_URL: 'https://demo.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'service-role-key-value-1234567890',
      });
      expect(res.valid).toBe(false);
      expect(res.errors.some((e) => e.includes('EMAIL_FROM'))).toBe(true);
    });
  });

  describe('2. Schema Indexes, Constraints & 100% Row-Level Security Parity (C-3)', () => {
    it('covers every Prisma model plus _prisma_migrations in prisma/supabase-rls.sql', () => {
      const root = process.cwd();
      const schemaText = fs.readFileSync(path.join(root, 'prisma/schema.prisma'), 'utf8');
      const rlsSql = fs.readFileSync(path.join(root, 'prisma/supabase-rls.sql'), 'utf8');

      const models = Array.from(schemaText.matchAll(/^model\s+([A-Za-z0-9_]+)\s+\{/gm)).map(
        (m) => m[1]
      );
      expect(models.length).toBeGreaterThanOrEqual(34);
      expect(models).toContain('OutboxEvent');

      for (const modelName of [...models, '_prisma_migrations']) {
        expect(rlsSql, `prisma/supabase-rls.sql must include '${modelName}'`).toContain(
          `'${modelName}'`
        );
      }
    });

    it('verifies Phase 01 indexes, partial unique indexes, CHECK constraints, and RLS enabled in PostgreSQL', async () => {
      const idxRows = await prisma.$queryRaw<Array<{ indexname: string }>>`
        SELECT indexname FROM pg_indexes WHERE schemaname = 'public'
      `;
      const idxNames = new Set(idxRows.map((r) => r.indexname));

      for (const expectedIdx of [
        'Item_locationId_idx',
        'Item_custodyStatus_idx',
        'Item_expiresAt_idx',
        'Claim_linkedLostItemId_idx',
        'Claim_createdAt_idx',
        'Claim_one_open_claim_per_user_item_idx',
        'Claim_one_active_approval_per_item_idx',
        'MessageReport_status_createdAt_idx',
        'OutboxEvent_status_createdAt_idx',
        'CollegeAdminInvitation_expiresAt_idx',
      ]) {
        expect(idxNames.has(expectedIdx), `Missing PostgreSQL index ${expectedIdx}`).toBe(true);
      }

      const chkRows = await prisma.$queryRaw<Array<{ conname: string }>>`
        SELECT conname FROM pg_constraint WHERE contype = 'c'
      `;
      const chkNames = new Set(chkRows.map((r) => r.conname));
      expect(chkNames.has('Match_score_bounds_chk')).toBe(true);
      expect(chkNames.has('RateLimitBucket_points_nonneg_chk')).toBe(true);
      expect(chkNames.has('VerificationToken_attempts_nonneg_chk')).toBe(true);

      // Verify CHECK constraint blocks invalid negative RateLimitBucket points
      await expect(
        prisma.$executeRaw`
          INSERT INTO "RateLimitBucket" ("key", "points", "expireAt", "updatedAt")
          VALUES (${`bad_chk_${unique}`}, -5, NOW() + INTERVAL '1 minute', NOW())
        `
      ).rejects.toThrow();

      // Verify RLS is active on all public schema tables
      const rlsTables = await prisma.$queryRaw<
        Array<{ tablename: string; rowsecurity: boolean }>
      >`SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public'`;
      const unprotected = rlsTables.filter((t) => !t.rowsecurity).map((t) => t.tablename);
      expect(unprotected).toEqual([]);
    });
  });

  describe('3. Repaired Readiness Contract (/api/config/public & /api/health/ready)', () => {
    it('classifies schema/migration errors distinctly from database unavailability', () => {
      expect(classifyDatabaseError({ code: 'P2021', message: 'table missing' }).status).toBe(
        'schema_not_migrated'
      );
      expect(classifyDatabaseError({ code: '42704', message: 'type "CustodyStatus" does not exist' }).status).toBe(
        'schema_not_migrated'
      );
      expect(classifyDatabaseError({ code: 'P1001', message: 'Can not reach database server' }).status).toBe(
        'database_unavailable'
      );
      expect(getStudentFriendlyStatusMessage('verification_unavailable')).toContain(
        'Email verification is temporarily unavailable'
      );
    });

    it('reports verification_unavailable on /api/config/public and 503 on /api/health/ready when email delivery is unconfigured', async () => {
      const prevMulti = process.env.ENABLE_MULTI_UNIVERSITY;
      const prevSlug = process.env.DEFAULT_INSTITUTION_SLUG;
      const prevProvider = process.env.EMAIL_PROVIDER;
      const prevResendKey = process.env.RESEND_API_KEY;
      const prevSandbox = process.env.AUTH_SANDBOX_MODE;
      const prevNextSandbox = process.env.NEXT_PUBLIC_AUTH_SANDBOX_MODE;

      process.env.ENABLE_MULTI_UNIVERSITY = 'false';
      process.env.DEFAULT_INSTITUTION_SLUG = `p1-staging-${unique}`;
      process.env.EMAIL_PROVIDER = 'resend';
      delete process.env.RESEND_API_KEY;
      process.env.AUTH_SANDBOX_MODE = 'false';
      process.env.NEXT_PUBLIC_AUTH_SANDBOX_MODE = 'false';

      try {
        expect(getEmailProviderReadiness().configured).toBe(false);

        const cfgRes = await publicConfigGet();
        expect(cfgRes.status).toBe(200);
        const cfgBody = await cfgRes.json();
        expect(cfgBody.status).toBe('verification_unavailable');
        expect(cfgBody.emailConfigured).toBe(false);
        expect(cfgBody.registrationReady).toBe(false);
        expect(cfgBody.verificationMethods.emailOtp).toBe(false);
        expect(cfgBody.userMessage).toContain('Email verification is temporarily unavailable');
        expect(cfgBody.requestId).toMatch(/^ll_/);

        const readyRes = await healthReadyGet();
        expect(readyRes.status).toBe(503);
        const readyBody = await readyRes.json();
        expect(readyBody.status).toBe('not_ready');
        expect(readyBody.reason).toBe('verification_unavailable');
        expect(readyBody.emailConfigured).toBe(false);
        expect(readyBody.registrationReady).toBe(false);
      } finally {
        if (prevMulti === undefined) delete process.env.ENABLE_MULTI_UNIVERSITY;
        else process.env.ENABLE_MULTI_UNIVERSITY = prevMulti;
        if (prevSlug === undefined) delete process.env.DEFAULT_INSTITUTION_SLUG;
        else process.env.DEFAULT_INSTITUTION_SLUG = prevSlug;
        if (prevProvider === undefined) delete process.env.EMAIL_PROVIDER;
        else process.env.EMAIL_PROVIDER = prevProvider;
        if (prevResendKey !== undefined) process.env.RESEND_API_KEY = prevResendKey;
        if (prevSandbox === undefined) delete process.env.AUTH_SANDBOX_MODE;
        else process.env.AUTH_SANDBOX_MODE = prevSandbox;
        if (prevNextSandbox === undefined) delete process.env.NEXT_PUBLIC_AUTH_SANDBOX_MODE;
        else process.env.NEXT_PUBLIC_AUTH_SANDBOX_MODE = prevNextSandbox;
      }
    });

    it('reports registration_closed when openRegistration=false and ready when all dependencies are operational', async () => {
      const prevMulti = process.env.ENABLE_MULTI_UNIVERSITY;
      const prevSlug = process.env.DEFAULT_INSTITUTION_SLUG;
      const prevProvider = process.env.EMAIL_PROVIDER;
      const prevSetting = await prisma.platformSetting.findUnique({
        where: { key: 'openRegistration' },
      });

      process.env.ENABLE_MULTI_UNIVERSITY = 'false';
      process.env.DEFAULT_INSTITUTION_SLUG = `p1-staging-${unique}`;
      process.env.EMAIL_PROVIDER = 'test';

      try {
        await prisma.platformSetting.upsert({
          where: { key: 'openRegistration' },
          update: { value: 'false' },
          create: { key: 'openRegistration', value: 'false', isPublic: true },
        });

        const closedRes = await publicConfigGet();
        expect(closedRes.status).toBe(200);
        const closedBody = await closedRes.json();
        expect(closedBody.status).toBe('registration_closed');
        expect(closedBody.registrationOpen).toBe(false);
        expect(closedBody.registrationReady).toBe(false);

        await prisma.platformSetting.update({
          where: { key: 'openRegistration' },
          data: { value: 'true' },
        });

        const openRes = await publicConfigGet();
        expect(openRes.status).toBe(200);
        const openBody = await openRes.json();
        expect(openBody.status).toBe('ready');
        expect(openBody.registrationOpen).toBe(true);
        expect(openBody.registrationReady).toBe(true);
        expect(openBody.emailConfigured).toBe(true);
        expect(openBody.verificationAvailable).toBe(true);
        expect(openBody.verificationMethods.universityEmailAutoVerify).toBe(true);
        expect(openBody.verificationMethods.manualStudentIdReview).toBe(true);

        const readyRes = await healthReadyGet();
        expect(readyRes.status).toBe(200);
        const readyBody = await readyRes.json();
        expect(readyBody.status).toBe('ready');
        expect(readyBody.schemaReady).toBe(true);
        expect(readyBody.institutionConfigured).toBe(true);
        expect(readyBody.emailConfigured).toBe(true);
        expect(readyBody.storageConfigured).toBe(true);
      } finally {
        if (prevSetting) {
          await prisma.platformSetting.update({
            where: { key: 'openRegistration' },
            data: { value: prevSetting.value },
          });
        } else {
          await prisma.platformSetting.deleteMany({ where: { key: 'openRegistration' } });
        }
        if (prevMulti === undefined) delete process.env.ENABLE_MULTI_UNIVERSITY;
        else process.env.ENABLE_MULTI_UNIVERSITY = prevMulti;
        if (prevSlug === undefined) delete process.env.DEFAULT_INSTITUTION_SLUG;
        else process.env.DEFAULT_INSTITUTION_SLUG = prevSlug;
        if (prevProvider === undefined) delete process.env.EMAIL_PROVIDER;
        else process.env.EMAIL_PROVIDER = prevProvider;
      }
    });

    it('rejects local storage and test email provider when evaluated in production-like mode', () => {
      const prevVercelEnv = process.env.VERCEL_ENV;
      const prevEmail = process.env.EMAIL_PROVIDER;
      const prevStorage = process.env.STORAGE_PROVIDER;
      process.env.VERCEL_ENV = 'production';
      process.env.EMAIL_PROVIDER = 'test';
      process.env.STORAGE_PROVIDER = 'local';
      try {
        expect(getEmailProviderReadiness().configured).toBe(false);
        expect(getStorageReadiness().configured).toBe(false);
        const vr = evaluateVerificationReadiness({
          emailConfigured: false,
          sandboxEnabled: false,
          googleOAuthEnabled: true,
          approvedDomainsCount: 1,
        });
        expect(vr.emailOtpReady).toBe(false);
        expect(vr.registrationFormReady).toBe(false);
        expect(vr.verificationAvailable).toBe(true);
      } finally {
        if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
        else process.env.VERCEL_ENV = prevVercelEnv;
        if (prevEmail === undefined) delete process.env.EMAIL_PROVIDER;
        else process.env.EMAIL_PROVIDER = prevEmail;
        if (prevStorage === undefined) delete process.env.STORAGE_PROVIDER;
        else process.env.STORAGE_PROVIDER = prevStorage;
      }
    });
  });

  describe('4. Core Relational Persistence, Concurrency Safety & Cron Maintenance', () => {
    it('persists users, memberships, reports, claims, messages, and notifications end-to-end', async () => {
      const item = await prisma.item.create({
        data: {
          reportNumber: `FD-P1-${unique.slice(-5)}-1`,
          reporterId: finderId,
          collegeId,
          campusId,
          locationId,
          locationBuilding: 'Library Block',
          type: ItemReportType.FOUND,
          name: 'Black Casio Scientific Calculator',
          category: 'electronics',
          color: 'Black',
          description: 'Found near ground floor reading tables.',
          occurredAt: new Date(),
          status: ItemStatus.OPEN,
        },
      });
      createdItemIds.push(item.id);

      const authClaimant = {
        id: claimant1Id,
        email: `claimant1.${unique}@p1-${unique}.edu`,
        name: 'Phase01 Claimant One',
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        isOnboarded: true,
        mfaEnabled: false,
        memberships: [
          {
            collegeId,
            status: MembershipStatus.VERIFIED,
            college: { id: collegeId, status: CollegeStatus.ACTIVE, isArchived: false },
          },
        ],
      };

      const claim = await claimService.submitClaim(authClaimant as any, {
        itemId: item.id,
        verificationNotes: 'Has a small scratch near the SHIFT key and my initials inside battery cover.',
      });
      expect(claim.status).toBe(ClaimStatus.PENDING);

      const conv = await prisma.conversation.create({
        data: {
          collegeId,
          itemId: item.id,
          claimId: claim.id,
          title: 'Calculator Handover Chat',
          participants: {
            create: [{ userId: finderId }, { userId: claimant1Id }],
          },
          messages: {
            create: {
              senderId: claimant1Id,
              content: 'Can we meet at the Central Library Desk at 4 PM?',
            },
          },
        },
        include: { messages: true, participants: true },
      });
      createdConversationIds.push(conv.id);

      expect(conv.participants.length).toBe(2);
      expect(conv.messages.length).toBe(1);

      const notifs = await prisma.notification.findMany({ where: { resourceId: claim.id } });
      expect(notifs.length).toBe(2);
    });

    it('prevents duplicate concurrent claim submissions and concurrent rival approvals via row locks + partial unique indexes', async () => {
      const item = await prisma.item.create({
        data: {
          reportNumber: `FD-P1-${unique.slice(-5)}-2`,
          reporterId: finderId,
          collegeId,
          campusId,
          locationId,
          locationBuilding: 'Library Block',
          type: ItemReportType.FOUND,
          name: 'Silver USB-C Hub',
          category: 'electronics',
          color: 'Silver',
          description: 'Found inside lab 2.',
          occurredAt: new Date(),
          status: ItemStatus.OPEN,
        },
      });
      createdItemIds.push(item.id);

      const makeAuthUser = (id: string, email: string, name: string) => ({
        id,
        email,
        name,
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        isOnboarded: true,
        mfaEnabled: false,
        memberships: [
          {
            collegeId,
            status: MembershipStatus.VERIFIED,
            college: { id: collegeId, status: CollegeStatus.ACTIVE, isArchived: false },
          },
        ],
      });

      const claimant1 = makeAuthUser(claimant1Id, `claimant1.${unique}@p1-${unique}.edu`, 'Claimant 1');
      const claimant2 = makeAuthUser(claimant2Id, `claimant2.${unique}@p1-${unique}.edu`, 'Claimant 2');
      const finder = makeAuthUser(finderId, `finder.${unique}@p1-${unique}.edu`, 'Finder');

      // 6 concurrent claim submissions from the SAME student on the SAME item -> exactly 1 succeeds
      const dupResults = await Promise.allSettled(
        Array.from({ length: 6 }, () =>
          claimService.submitClaim(claimant1 as any, {
            itemId: item.id,
            verificationNotes: 'Serial suffix 9921',
          })
        )
      );
      const dupFulfilled = dupResults.filter((r) => r.status === 'fulfilled');
      const dupRejected = dupResults.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
      expect(dupFulfilled.length).toBe(1);
      expect(dupRejected.length).toBe(5);
      for (const r of dupRejected) {
        expect(r.reason).toBeInstanceOf(ConflictError);
      }

      const claim1 = (dupFulfilled[0] as PromiseFulfilledResult<{ id: string }>).value;

      // Second distinct student submits a rival claim on the same item
      const claim2 = await claimService.submitClaim(claimant2 as any, {
        itemId: item.id,
        verificationNotes: 'Rival claim proof',
      });

      // Concurrent approval of BOTH rival claims -> exactly 1 succeeds, 1 fails with ConflictError
      const approvalResults = await Promise.allSettled([
        claimService.reviewClaim(finder as any, claim1.id, { status: 'APPROVED' }),
        claimService.reviewClaim(finder as any, claim2.id, { status: 'APPROVED' }),
      ]);
      const approvedOk = approvalResults.filter((r) => r.status === 'fulfilled');
      const approvedConflict = approvalResults.filter(
        (r) => r.status === 'rejected'
      ) as PromiseRejectedResult[];

      expect(approvedOk.length).toBe(1);
      expect(approvedConflict.length).toBe(1);
      expect(approvedConflict[0].reason).toBeInstanceOf(ConflictError);

      const dbApprovedCount = await prisma.claim.count({
        where: {
          itemId: item.id,
          status: { in: [ClaimStatus.APPROVED, ClaimStatus.HANDOVER_PENDING] },
        },
      });
      expect(dbApprovedCount).toBe(1);
    });

    it('closes expired OPEN items in /api/cron/maintenance while preserving CLAIM_PENDING items', async () => {
      const past = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const openExpired = await prisma.item.create({
        data: {
          reportNumber: `LL-P1-${unique.slice(-5)}-3`,
          reporterId: finderId,
          collegeId,
          campusId,
          locationBuilding: 'Cafeteria',
          type: ItemReportType.LOST,
          name: 'Blue Water Bottle',
          category: 'water_bottles',
          color: 'Blue',
          description: 'Expired unclaimed listing.',
          occurredAt: past,
          expiresAt: past,
          status: ItemStatus.OPEN,
        },
      });
      const claimPendingExpired = await prisma.item.create({
        data: {
          reportNumber: `FD-P1-${unique.slice(-5)}-4`,
          reporterId: finderId,
          collegeId,
          campusId,
          locationBuilding: 'Cafeteria',
          type: ItemReportType.FOUND,
          name: 'Green Notebook',
          category: 'books',
          color: 'Green',
          description: 'Has an active claim so must NOT be auto-closed.',
          occurredAt: past,
          expiresAt: past,
          status: ItemStatus.CLAIM_PENDING,
        },
      });
      createdItemIds.push(openExpired.id, claimPendingExpired.id);

      const prevCron = process.env.CRON_SECRET;
      process.env.CRON_SECRET = 'phase01-cron-secret-value-12345678';
      try {
        const res = await cronMaintenanceGet(
          new Request('http://localhost:3000/api/cron/maintenance', {
            headers: { authorization: 'Bearer phase01-cron-secret-value-12345678' },
          })
        );
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.summary.expiredItemsClosed).toBeGreaterThanOrEqual(1);

        const [refreshedOpen, refreshedPending] = await Promise.all([
          prisma.item.findUnique({ where: { id: openExpired.id } }),
          prisma.item.findUnique({ where: { id: claimPendingExpired.id } }),
        ]);
        expect(refreshedOpen?.status).toBe(ItemStatus.CLOSED);
        expect(refreshedPending?.status).toBe(ItemStatus.CLAIM_PENDING);
      } finally {
        if (prevCron === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = prevCron;
      }
    });
  });
});
