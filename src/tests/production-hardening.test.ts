import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/db';
import { validateProductionEnv } from '@/lib/config/env';
import { isSandboxModeEnabled, isSandboxOtpValid } from '@/lib/auth/sandbox';
import {
  clearTestEmailOutbox,
  getTestEmailOutbox,
  sendAdminInvitationEmail,
  sendPasswordResetEmail,
  sendVerificationOtpEmail,
} from '@/lib/email/provider';
import { checkDistributedRateLimit } from '@/lib/auth/rateLimit';
import { createSession, getCurrentUser } from '@/lib/auth/session';
import { hashPassword } from '@/lib/auth/password';
import { itemService } from '@/server/services/item.service';
import { processQueuedMatchingJobsServerless } from '@/lib/hybrid/queue';
import { GET as getAcceptInvite, POST as postAcceptInvite } from '@/app/api/auth/accept-invite/route';
import { GET as getCronMaintenance } from '@/app/api/cron/maintenance/route';
import { GET as getHealth } from '@/app/api/health/route';
import { GET as getHealthLive } from '@/app/api/health/live/route';
import { GET as getHealthReady } from '@/app/api/health/ready/route';
import { GET as getNotifPrefs, PATCH as patchNotifPrefs } from '@/app/api/notifications/preferences/route';
import { GET as getProfileMe, PATCH as patchProfileMe, DELETE as deleteProfileMe } from '@/app/api/users/me/route';
import { PATCH as patchConversationRoute } from '@/app/api/conversations/[id]/route';
import { POST as postMessageRoute } from '@/app/api/conversations/[id]/messages/route';
import { POST as initiateHandoverRoute } from '@/app/api/handovers/route';
import { POST as confirmHandoverRoute } from '@/app/api/handovers/[id]/confirm/route';
import {
  CollegeStatus,
  UserRole,
  UserStatus,
  MembershipStatus,
  ItemReportType,
  ItemStatus,
  ClaimStatus,
} from '@prisma/client';

describe('LostLink Production Hardening, Serverless & Multi-Tenant Security Suite', () => {
  let collegeA: any;
  let collegeB: any;
  let studentA: any;
  let studentA2: any;
  let studentB: any;
  let collegeAdminB: any;
  let studentAToken: string;
  let studentA2Token: string;
  let studentBToken: string;
  let collegeAdminBToken: string;
  const createdUserIds: string[] = [];
  const createdItemIds: string[] = [];
  const createdConversationIds: string[] = [];

  beforeAll(async () => {
    await prisma.rateLimitBucket.deleteMany({});
    clearTestEmailOutbox();

    collegeA = await prisma.college.upsert({
      where: { slug: 'prod-hardening-alpha' },
      update: { status: CollegeStatus.ACTIVE, domainVerificationStatus: 'VERIFIED' },
      create: {
        name: 'Hardening Alpha University',
        shortName: 'HAU',
        slug: 'prod-hardening-alpha',
        emailDomains: ['hardening-alpha.edu'],
        city: 'Greater Noida',
        state: 'Uttar Pradesh',
        country: 'India',
        status: CollegeStatus.ACTIVE,
        domainVerificationStatus: 'VERIFIED',
        campuses: {
          create: {
            name: 'Alpha Main Campus',
            code: 'HAU-MAIN',
            addressLabel: 'Knowledge Park',
          },
        },
      },
      include: { campuses: true },
    });

    collegeB = await prisma.college.upsert({
      where: { slug: 'prod-hardening-beta' },
      update: { status: CollegeStatus.ACTIVE, domainVerificationStatus: 'VERIFIED' },
      create: {
        name: 'Hardening Beta Institute',
        shortName: 'HBI',
        slug: 'prod-hardening-beta',
        emailDomains: ['hardening-beta.edu'],
        city: 'Gurugram',
        state: 'Haryana',
        country: 'India',
        status: CollegeStatus.ACTIVE,
        domainVerificationStatus: 'VERIFIED',
        campuses: {
          create: {
            name: 'Beta Main Campus',
            code: 'HBI-MAIN',
            addressLabel: 'Sector 44',
          },
        },
      },
      include: { campuses: true },
    });

    const pwHash = await hashPassword('StrongProdTestPass123!');

    studentA = await prisma.user.create({
      data: {
        email: `student.a.${Date.now()}@hardening-alpha.edu`,
        name: 'Alpha Student One',
        passwordHash: pwHash,
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        isOnboarded: true,
        memberships: {
          create: {
            collegeId: collegeA.id,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
          },
        },
      },
    });
    createdUserIds.push(studentA.id);

    studentA2 = await prisma.user.create({
      data: {
        email: `student.a2.${Date.now()}@hardening-alpha.edu`,
        name: 'Alpha Student Two',
        passwordHash: pwHash,
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        isOnboarded: true,
        memberships: {
          create: {
            collegeId: collegeA.id,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
          },
        },
      },
    });
    createdUserIds.push(studentA2.id);

    studentB = await prisma.user.create({
      data: {
        email: `student.b.${Date.now()}@hardening-beta.edu`,
        name: 'Beta Student',
        passwordHash: pwHash,
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        isOnboarded: true,
        memberships: {
          create: {
            collegeId: collegeB.id,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
          },
        },
      },
    });
    createdUserIds.push(studentB.id);

    collegeAdminB = await prisma.user.create({
      data: {
        email: `admin.b.${Date.now()}@hardening-beta.edu`,
        name: 'Beta College Admin',
        passwordHash: pwHash,
        role: UserRole.COLLEGE_ADMIN,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        memberships: {
          create: {
            collegeId: collegeB.id,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
          },
        },
      },
    });
    createdUserIds.push(collegeAdminB.id);

    studentAToken = (await createSession(studentA.id)).token;
    studentA2Token = (await createSession(studentA2.id)).token;
    studentBToken = (await createSession(studentB.id)).token;
    collegeAdminBToken = (await createSession(collegeAdminB.id)).token;
  });

  afterAll(async () => {
    for (const convId of createdConversationIds) {
      await prisma.message.deleteMany({ where: { conversationId: convId } });
      await prisma.conversationParticipant.deleteMany({ where: { conversationId: convId } });
      await prisma.conversation.delete({ where: { id: convId } }).catch(() => {});
    }
    for (const itemId of createdItemIds) {
      await prisma.handoverChallenge.deleteMany({ where: { claim: { itemId } } });
      await prisma.claim.deleteMany({ where: { itemId } });
      await prisma.match.deleteMany({ where: { OR: [{ lostItemId: itemId }, { foundItemId: itemId }] } });
      await prisma.matchingJob.deleteMany({ where: { reportId: itemId } });
      await prisma.item.delete({ where: { id: itemId } }).catch(() => {});
    }
    await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.notificationPreference.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: createdUserIds } } });
    await prisma.collegeMembership.deleteMany({ where: { userId: { in: createdUserIds } } });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
  });

  // =========================================================================
  // 1. PRODUCTION ENVIRONMENT VALIDATION & DISABLED SANDBOX MODE
  // =========================================================================
  describe('1. Production Environment Validation & Sandbox Isolation', () => {
    it('rejects missing secrets, placeholder values, test email, local storage, and Vercel localhost DB', () => {
      const invalid = validateProductionEnv({
        NODE_ENV: 'production',
        VERCEL: '1',
        DATABASE_URL: 'postgresql://postgres:pass@localhost:5432/lostlink',
        AUTH_SECRET: 'dev_secret_change_me_please_1234567890',
        EVIDENCE_ENCRYPTION_KEY: 'short',
        OTP_HMAC_SECRET: '',
        EMAIL_PROVIDER: 'test',
        STORAGE_PROVIDER: 'local',
      });

      expect(invalid.valid).toBe(false);
      expect(invalid.errors.some((e) => e.includes('localhost'))).toBe(true);
      expect(invalid.errors.some((e) => e.includes('AUTH_SECRET'))).toBe(true);
      expect(invalid.errors.some((e) => e.includes('EVIDENCE_ENCRYPTION_KEY'))).toBe(true);
      expect(invalid.errors.some((e) => e.includes('OTP_HMAC_SECRET'))).toBe(true);
      expect(invalid.errors.some((e) => e.includes('EMAIL_PROVIDER'))).toBe(true);
      expect(invalid.errors.some((e) => e.includes('STORAGE_PROVIDER'))).toBe(true);
    });

    it('accepts complete, strong production Vercel configuration (Neon + Supabase + Resend)', () => {
      const valid = validateProductionEnv({
        NODE_ENV: 'production',
        VERCEL: '1',
        DATABASE_URL: 'postgresql://user:pass@ep-cool-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require',
        DIRECT_URL: 'postgresql://user:pass@ep-cool.us-east-2.aws.neon.tech/neondb?sslmode=require',
        AUTH_SECRET: crypto.randomBytes(32).toString('hex'),
        EVIDENCE_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'),
        OTP_HMAC_SECRET: crypto.randomBytes(32).toString('hex'),
        EMAIL_PROVIDER: 'resend',
        RESEND_API_KEY: 're_live_example_key_123456',
        EMAIL_FROM: 'LostLink <noreply@campus.example.edu>',
        STORAGE_PROVIDER: 'supabase',
        SUPABASE_URL: 'https://proj.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.service_role_key',
      });

      expect(valid.valid).toBe(true);
      expect(valid.errors).toEqual([]);
    });

    it('forcibly disables sandbox auth in production and Vercel preview deployments', () => {
      const origNodeEnv = process.env.NODE_ENV;
      const origVercelEnv = process.env.VERCEL_ENV;
      const origSandbox = process.env.AUTH_SANDBOX_MODE;

      try {
        process.env.AUTH_SANDBOX_MODE = 'true';

        (process.env as any).NODE_ENV = 'production';
        process.env.VERCEL_ENV = 'production';
        expect(isSandboxModeEnabled()).toBe(false);
        expect(isSandboxOtpValid('123456')).toBe(false);

        (process.env as any).NODE_ENV = 'development';
        process.env.VERCEL_ENV = 'preview';
        expect(isSandboxModeEnabled()).toBe(false);
        expect(isSandboxOtpValid('123456')).toBe(false);
      } finally {
        (process.env as any).NODE_ENV = origNodeEnv;
        if (origVercelEnv === undefined) delete process.env.VERCEL_ENV;
        else process.env.VERCEL_ENV = origVercelEnv;
        if (origSandbox === undefined) delete process.env.AUTH_SANDBOX_MODE;
        else process.env.AUTH_SANDBOX_MODE = origSandbox;
      }
    });
  });

  // =========================================================================
  // 2. REAL EMAIL ABSTRACTION & COLLEGE ADMIN INVITATION ACCEPTANCE
  // =========================================================================
  describe('2. Email Dispatch Outbox & College Admin Invitation Flow', () => {
    it('dispatches OTP, password reset, and college admin invitation emails cleanly', async () => {
      clearTestEmailOutbox();

      const r1 = await sendVerificationOtpEmail({
        to: 'verify@hardening-alpha.edu',
        otp: '654321',
        purpose: 'REGISTRATION',
        collegeName: collegeA.name,
        expiryMinutes: 10,
      });
      const r2 = await sendPasswordResetEmail({
        to: 'reset@hardening-alpha.edu',
        resetUrl: 'https://lostlink.example/auth/reset-password?token=abc',
        expiryMinutes: 30,
      });
      const r3 = await sendAdminInvitationEmail({
        to: 'dean@hardening-alpha.edu',
        collegeName: collegeA.name,
        role: 'COLLEGE_ADMIN',
        inviteUrl: 'https://lostlink.example/auth/accept-invite?token=xyz',
        invitedBy: 'Platform Operations',
        expiresInDays: 7,
      });

      expect(r1.delivered).toBe(true);
      expect(r2.delivered).toBe(true);
      expect(r3.delivered).toBe(true);

      const outbox = getTestEmailOutbox();
      expect(outbox).toHaveLength(3);
      expect(outbox[0].text).toContain('654321');
      expect(outbox[1].text).toContain('reset-password?token=abc');
      expect(outbox[2].text).toContain('accept-invite?token=xyz');
    });

    it('accepts valid college admin invitation token, creates verified COLLEGE_ADMIN, and rejects reuse', async () => {
      const inviteToken = crypto.randomBytes(32).toString('hex');
      const inviteEmail = `invited.admin.${Date.now()}@hardening-alpha.edu`;

      const invitation = await prisma.collegeAdminInvitation.create({
        data: {
          collegeId: collegeA.id,
          email: inviteEmail,
          role: UserRole.COLLEGE_ADMIN,
          token: inviteToken,
          invitedBy: collegeAdminB.id,
          status: 'PENDING',
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });

      try {
        // 1. Inspect invite via GET
        const getRes = await getAcceptInvite(
          new Request(`http://localhost:3000/api/auth/accept-invite?token=${inviteToken}`)
        );
        expect(getRes.status).toBe(200);
        const getData = await getRes.json();
        expect(getData.invitation.email).toBe(inviteEmail);
        expect(getData.invitation.college.id).toBe(collegeA.id);

        // 2. Accept invite via POST
        const postRes = await postAcceptInvite(
          new Request('http://localhost:3000/api/auth/accept-invite', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              token: inviteToken,
              name: 'Dr. Invited Officer',
              password: 'AdminSecurePassword2026!',
            }),
          })
        );
        expect(postRes.status).toBe(200);
        const postData = await postRes.json();
        expect(postData.success).toBe(true);
        expect(postData.user.role).toBe(UserRole.COLLEGE_ADMIN);
        expect(postData.redirectTo).toBe('/college-admin');
        createdUserIds.push(postData.user.id);

        // 3. Reusing the exact same token must fail with 400
        const replayRes = await postAcceptInvite(
          new Request('http://localhost:3000/api/auth/accept-invite', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              token: inviteToken,
              name: 'Replay Attacker',
              password: 'AdminSecurePassword2026!',
            }),
          })
        );
        expect(replayRes.status).toBe(400);
      } finally {
        await prisma.collegeAdminInvitation.delete({ where: { id: invitation.id } }).catch(() => {});
      }
    });
  });

  // =========================================================================
  // 3. CONCURRENT POSTGRESQL DISTRIBUTED RATE LIMITING
  // =========================================================================
  describe('3. Atomic Concurrent PostgreSQL Rate Limiting', () => {
    it('enforces exact limit under concurrent parallel bursts without race overshoot', async () => {
      const burstKey = `concurrent-burst:${Date.now()}`;
      const limit = 5;
      const totalRequests = 12;

      const results = await Promise.all(
        Array.from({ length: totalRequests }, () =>
          checkDistributedRateLimit(burstKey, limit, 60_000)
        )
      );

      const allowedCount = results.filter((r) => r.allowed).length;
      const deniedCount = results.filter((r) => !r.allowed).length;

      expect(allowedCount).toBe(limit);
      expect(deniedCount).toBe(totalRequests - limit);

      await prisma.rateLimitBucket.deleteMany({ where: { key: burstKey } });
    });
  });

  // =========================================================================
  // 4. CROSS-TENANT ITEM ARCHIVAL, HANDOVER GUARDS & CONVERSATION BLOCKING
  // =========================================================================
  describe('4. Item Archival, Handover Anti-Abuse & Conversation Blocking', () => {
    it('blocks cross-college admin from archiving another institution report, allows owner', async () => {
      const item = await prisma.item.create({
        data: {
          reportNumber: `LL-ARCH-AUTH-${Date.now()}`,
          type: ItemReportType.LOST,
          name: 'Sony WH-1000XM5 Headphones',
          category: 'electronics',
          color: 'Silver',
          description: 'Left near Alpha library study desks',
          occurredAt: new Date(),
          collegeId: collegeA.id,
          campusId: collegeA.campuses[0].id,
          locationBuilding: 'Alpha Library',
          reporterId: studentA.id,
          status: ItemStatus.OPEN,
        },
      });
      createdItemIds.push(item.id);

      const adminBUser = await getCurrentUser(
        new Request('http://localhost:3000', {
          headers: { authorization: `Bearer ${collegeAdminBToken}` },
        })
      );
      expect(adminBUser).not.toBeNull();

      // College B admin MUST be blocked from archiving College A item
      await expect(itemService.archiveItem(adminBUser!, item.id)).rejects.toThrow(
        /not authorized to archive/i
      );

      // Owner MUST succeed
      const ownerUser = await getCurrentUser(
        new Request('http://localhost:3000', {
          headers: { authorization: `Bearer ${studentAToken}` },
        })
      );
      const archived = await itemService.archiveItem(ownerUser!, item.id);
      expect(archived.isArchived).toBe(true);
    });

    it('blocks handover initiation on unapproved claims and prevents self-confirmation', async () => {
      const foundItem = await prisma.item.create({
        data: {
          reportNumber: `LL-HND-${Date.now()}`,
          type: ItemReportType.FOUND,
          name: 'TI-84 Graphing Calculator',
          category: 'electronics',
          color: 'Black',
          description: 'Found inside lecture room 204',
          occurredAt: new Date(),
          collegeId: collegeA.id,
          campusId: collegeA.campuses[0].id,
          locationBuilding: 'Science Hall 204',
          reporterId: studentA.id,
          status: ItemStatus.OPEN,
        },
      });
      createdItemIds.push(foundItem.id);

      const pendingClaim = await prisma.claim.create({
        data: {
          referenceNumber: `CLM-HND-${Date.now()}`,
          itemId: foundItem.id,
          claimantId: studentA2.id,
          privateEvidenceReference: 'Serial number engraved on back battery lid',
          status: ClaimStatus.PENDING,
        },
      });

      // 1. Handover initiation must fail while claim is still PENDING
      const unapprovedRes = await initiateHandoverRoute(
        new Request('http://localhost:3000/api/handovers', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${studentAToken}`,
          },
          body: JSON.stringify({ claimId: pendingClaim.id }),
        })
      );
      expect(unapprovedRes.status).toBe(400);

      // 2. Approve claim; when finder initiates, plaintext exchangeOtp MUST NOT be exposed to finder
      await prisma.claim.update({
        where: { id: pendingClaim.id },
        data: { status: ClaimStatus.APPROVED },
      });

      const finderInitRes = await initiateHandoverRoute(
        new Request('http://localhost:3000/api/handovers', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${studentAToken}`,
          },
          body: JSON.stringify({ claimId: pendingClaim.id }),
        })
      );
      expect(finderInitRes.status).toBe(200);
      const finderInitData = await finderInitRes.json();
      expect(finderInitData.handover.exchangeOtp).toBeUndefined();

      // 3. Claimant (studentA2) initiates/retrieves their handover code
      const claimantInitRes = await initiateHandoverRoute(
        new Request('http://localhost:3000/api/handovers', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${studentA2Token}`,
          },
          body: JSON.stringify({ claimId: pendingClaim.id }),
        })
      );
      expect(claimantInitRes.status).toBe(200);
      const claimantInitData = await claimantInitRes.json();
      expect(claimantInitData.handover.exchangeOtp).toMatch(/^\d{6}$/);

      // 4. Claimant (presenter) cannot self-confirm their own handover code!
      const selfConfirmRes = await confirmHandoverRoute(
        new Request(`http://localhost:3000/api/handovers/${pendingClaim.id}/confirm`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${studentA2Token}`,
          },
          body: JSON.stringify({ code: claimantInitData.handover.exchangeOtp }),
        }),
        { params: Promise.resolve({ id: pendingClaim.id }) }
      );
      expect(selfConfirmRes.status).toBe(403);

      // 5. Finder (studentA) confirms with the claimant's code -> completes handover & marks item RETURNED
      const validConfirmRes = await confirmHandoverRoute(
        new Request(`http://localhost:3000/api/handovers/${pendingClaim.id}/confirm`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${studentAToken}`,
          },
          body: JSON.stringify({ code: claimantInitData.handover.exchangeOtp }),
        }),
        { params: Promise.resolve({ id: pendingClaim.id }) }
      );
      expect(validConfirmRes.status).toBe(200);

      const finalItem = await prisma.item.findUnique({ where: { id: foundItem.id } });
      expect(finalItem?.status).toBe(ItemStatus.RETURNED);
    });

    it('blocks further messages when a conversation participant blocks the thread', async () => {
      const conv = await prisma.conversation.create({
        data: {
          collegeId: collegeA.id,
          participants: {
            create: [{ userId: studentA.id }, { userId: studentA2.id }],
          },
        },
      });
      createdConversationIds.push(conv.id);

      // Student A blocks the conversation
      const blockRes = await patchConversationRoute(
        new Request(`http://localhost:3000/api/conversations/${conv.id}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${studentAToken}`,
          },
          body: JSON.stringify({ isBlocked: true }),
        }),
        { params: Promise.resolve({ id: conv.id }) }
      );
      expect(blockRes.status).toBe(200);

      // Student A2 attempting to message in blocked conversation is rejected with 403
      const msgRes = await postMessageRoute(
        new Request(`http://localhost:3000/api/conversations/${conv.id}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${studentA2Token}`,
          },
          body: JSON.stringify({ body: 'Should be blocked' }),
        }),
        { params: Promise.resolve({ id: conv.id }) }
      );
      expect(msgRes.status).toBe(403);
    });
  });

  // =========================================================================
  // 5. NOTIFICATION PREFERENCES, PROFILE SETTINGS & ACCOUNT DELETION
  // =========================================================================
  describe('5. Notification Preferences, Profile Settings & Account Deletion', () => {
    it('reads and persists notification preferences cleanly', async () => {
      const patchRes = await patchNotifPrefs(
        new Request('http://localhost:3000/api/notifications/preferences', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${studentAToken}`,
          },
          body: JSON.stringify({
            emailMatches: false,
            emailClaims: true,
            emailMessages: false,
            emailHandovers: true,
          }),
        })
      );
      expect(patchRes.status).toBe(200);

      const getRes = await getNotifPrefs(
        new Request('http://localhost:3000/api/notifications/preferences', {
          headers: { authorization: `Bearer ${studentAToken}` },
        })
      );
      expect(getRes.status).toBe(200);
      const data = await getRes.json();
      expect(data.preferences.emailMatches).toBe(false);
      expect(data.preferences.emailClaims).toBe(true);
      expect(data.preferences.emailMessages).toBe(false);
    });

    it('updates profile fields and permanently anonymizes & revokes sessions on account deletion', async () => {
      const disposableEmail = `delete.me.${Date.now()}@hardening-alpha.edu`;
      const disposableUser = await prisma.user.create({
        data: {
          email: disposableEmail,
          name: 'Disposable Student',
          passwordHash: await hashPassword('DeletePass123!'),
          role: UserRole.STUDENT,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          memberships: {
            create: {
              collegeId: collegeA.id,
              status: MembershipStatus.VERIFIED,
              verifiedAt: new Date(),
            },
          },
        },
      });
      createdUserIds.push(disposableUser.id);
      const { token } = await createSession(disposableUser.id);

      // Update display name
      const updateRes = await patchProfileMe(
        new Request('http://localhost:3000/api/users/me', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ name: 'Updated Student Name' }),
        })
      );
      expect(updateRes.status).toBe(200);

      // Verify GET /api/users/me returns updated name
      const meRes = await getProfileMe(
        new Request('http://localhost:3000/api/users/me', {
          headers: { authorization: `Bearer ${token}` },
        })
      );
      expect(meRes.status).toBe(200);
      const meData = await meRes.json();
      expect(meData.user.name).toBe('Updated Student Name');

      // Delete account requires explicit confirm + current password (M-12 re-authentication)
      const unauthDelRes = await deleteProfileMe(
        new Request('http://localhost:3000/api/users/me', {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ confirm: 'DELETE' }),
        })
      );
      expect(unauthDelRes.status).toBe(403);

      const delRes = await deleteProfileMe(
        new Request('http://localhost:3000/api/users/me', {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ confirm: 'DELETE', currentPassword: 'DeletePass123!' }),
        })
      );
      expect(delRes.status).toBe(200);

      // Session is immediately revoked
      const afterDeleteMe = await getProfileMe(
        new Request('http://localhost:3000/api/users/me', {
          headers: { authorization: `Bearer ${token}` },
        })
      );
      expect(afterDeleteMe.status).toBe(401);

      const dbUser = await prisma.user.findUnique({ where: { id: disposableUser.id } });
      expect(dbUser).toBeNull();
    });
  });

  // =========================================================================
  // 6. SERVERLESS MATCHING QUEUE, CRON MAINTENANCE & SAFE HEALTH ENDPOINTS
  // =========================================================================
  describe('6. Serverless Maintenance Cron & Health Endpoints', () => {
    it('drains matching queue without any background worker daemon', async () => {
      const result = await processQueuedMatchingJobsServerless(5);
      expect(typeof result.processed).toBe('number');
      expect(typeof result.matchesRecorded).toBe('number');
    });

    it('protects /api/cron/maintenance with CRON_SECRET and executes maintenance cleanly', async () => {
      const origCron = process.env.CRON_SECRET;
      process.env.CRON_SECRET = 'test-cron-secret-value-1234567890';
      try {
        const unauthRes = await getCronMaintenance(
          new Request('http://localhost:3000/api/cron/maintenance')
        );
        expect(unauthRes.status).toBe(401);

        const wrongRes = await getCronMaintenance(
          new Request('http://localhost:3000/api/cron/maintenance', {
            headers: { authorization: 'Bearer wrong-secret' },
          })
        );
        expect(wrongRes.status).toBe(401);

        const okRes = await getCronMaintenance(
          new Request('http://localhost:3000/api/cron/maintenance', {
            headers: { authorization: 'Bearer test-cron-secret-value-1234567890' },
          })
        );
        expect(okRes.status).toBe(200);
        const data = await okRes.json();
        expect(data.success).toBe(true);
        expect(data.summary).toBeDefined();
      } finally {
        if (origCron === undefined) delete process.env.CRON_SECRET;
        else process.env.CRON_SECRET = origCron;
      }
    });

    it('returns safe minimal health responses without leaking secrets or connection strings', async () => {
      const [h1, h2, h3] = await Promise.all([
        getHealth(),
        getHealthLive(),
        getHealthReady(),
      ]);

      expect(h1.status).toBe(200);
      expect(h2.status).toBe(200);
      expect(h3.status).toBe(200);

      const textAll = JSON.stringify([await h1.json(), await h2.json(), await h3.json()]);
      expect(textAll).not.toContain('postgresql://');
      expect(textAll).not.toContain('AUTH_SECRET');
      expect(textAll).not.toContain('RESEND_API_KEY');
    });
  });
});
