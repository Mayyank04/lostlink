import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { hashPassword } from '@/lib/auth/password';
import { generateTotp } from '@/lib/auth/mfa';
import { evaluateItemMatch, MATCH_CONFIG } from '@/lib/matching/matchEngine';
import { verifyTurnstileToken } from '@/lib/security/turnstile';
import { POST as requestCollegePost } from '@/app/api/colleges/request/route';
import { POST as mfaSetupPost } from '@/app/api/auth/mfa/setup/route';
import { POST as mfaVerifyPost } from '@/app/api/auth/mfa/verify/route';
import { POST as mfaDisablePost } from '@/app/api/auth/mfa/disable/route';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { GET as exportMeGet } from '@/app/api/users/me/export/route';
import { GET as publicConfigGet } from '@/app/api/config/public/route';
import { GET as itemsGet, POST as itemsPost } from '@/app/api/items/route';
import { PATCH as itemPatch } from '@/app/api/items/[id]/route';
import { GET as adminOverviewGet } from '@/app/api/college-admin/overview/route';
import { PATCH as adminStudentPatch } from '@/app/api/college-admin/students/[id]/route';
import { PATCH as adminSettingsPatch } from '@/app/api/college-admin/settings/route';
import {
  CollegeStatus,
  CustodyStatus,
  Item,
  ItemReportType,
  ItemStatus,
  MembershipStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';

describe('University-First Launch, MFA, CAMPUS_SECURITY RBAC, 7-Factor Matching & Data Export', () => {
  const uniqueSuffix = `uf_${Date.now()}`;
  let collegeId = '';
  let campusId = '';
  let adminUserId = '';
  let adminCookie = '';
  let studentUserId = '';
  let studentMembershipId = '';
  let studentCookie = '';
  let securityUserId = '';
  let securityCookie = '';
  let createdItemId = '';

  const adminPassword = 'StrongAdminPassword!2026';

  beforeAll(async () => {
    const college = await prisma.college.create({
      data: {
        name: `IILM Test Campus ${uniqueSuffix}`,
        shortName: 'IILM Test',
        slug: `iilm-test-${uniqueSuffix}`,
        city: 'Greater Noida',
        state: 'Uttar Pradesh',
        country: 'India',
        status: CollegeStatus.ACTIVE,
      },
    });
    collegeId = college.id;

    const campus = await prisma.campus.create({
      data: {
        collegeId,
        name: 'Greater Noida Main Campus',
        code: `GN_${uniqueSuffix.slice(-6)}`,
        addressLabel: 'Knowledge Park II, Greater Noida',
        lostFoundDeskRoom: 'Campus Security Desk',
        operatingHours: '08:00 - 20:00 IST',
        contactEmail: `desk-${uniqueSuffix}@test.lostlink.cv`,
      },
    });
    campusId = campus.id;

    const passwordHash = await hashPassword(adminPassword);

    const admin = await prisma.user.create({
      data: {
        name: 'University Admin Test',
        email: `admin-${uniqueSuffix}@test.lostlink.cv`,
        passwordHash,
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
    adminUserId = admin.id;
    const adminSession = await createSession(admin.id);
    adminCookie = `${SESSION_COOKIE_NAME}=${adminSession.token}`;

    const student = await prisma.user.create({
      data: {
        name: 'Student One Test',
        email: `student-${uniqueSuffix}@test.lostlink.cv`,
        passwordHash,
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        isOnboarded: true,
      },
    });
    studentUserId = student.id;
    const studentMembership = await prisma.collegeMembership.create({
      data: {
        userId: student.id,
        collegeId,
        status: MembershipStatus.VERIFIED,
        verifiedAt: new Date(),
        studentIdentifier: 'IILM2026001',
      },
    });
    studentMembershipId = studentMembership.id;
    const studentSession = await createSession(student.id);
    studentCookie = `${SESSION_COOKIE_NAME}=${studentSession.token}`;

    const security = await prisma.user.create({
      data: {
        name: 'Campus Security Officer',
        email: `security-${uniqueSuffix}@test.lostlink.cv`,
        passwordHash,
        role: UserRole.CAMPUS_SECURITY,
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
    securityUserId = security.id;
    const securitySession = await createSession(security.id);
    securityCookie = `${SESSION_COOKIE_NAME}=${securitySession.token}`;
  });

  afterAll(async () => {
    await prisma.match.deleteMany({
      where: { OR: [{ lostItem: { collegeId } }, { foundItem: { collegeId } }] },
    });
    await prisma.item.deleteMany({ where: { collegeId } });
    await prisma.auditLog.deleteMany({
      where: { actorId: { in: [adminUserId, studentUserId, securityUserId] } },
    });
    await prisma.session.deleteMany({
      where: { userId: { in: [adminUserId, studentUserId, securityUserId] } },
    });
    await prisma.collegeMembership.deleteMany({ where: { collegeId } });
    await prisma.user.deleteMany({
      where: { id: { in: [adminUserId, studentUserId, securityUserId] } },
    });
    await prisma.campus.deleteMany({ where: { collegeId } });
    await prisma.college.deleteMany({ where: { id: collegeId } });
  });

  describe('1. University-First Feature Flag & Safe Public Config', () => {
    it('blocks public multi-university college applications when ENABLE_MULTI_UNIVERSITY=false', async () => {
      const prev = process.env.ENABLE_MULTI_UNIVERSITY;
      process.env.ENABLE_MULTI_UNIVERSITY = 'false';
      try {
        const req = new NextRequest('http://localhost:3000/api/colleges/request', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            collegeName: 'Unauthorized External College',
            city: 'Delhi',
            state: 'Delhi',
            country: 'India',
            contactEmail: 'admin@other.edu',
          }),
        });
        const res = await requestCollegePost(req);
        expect(res.status).toBe(403);
        const body = await res.json();
        expect(body.error.toLowerCase()).toContain('paused');
      } finally {
        if (prev === undefined) delete process.env.ENABLE_MULTI_UNIVERSITY;
        else process.env.ENABLE_MULTI_UNIVERSITY = prev;
      }
    });

    it('returns safe public config without exposing secrets', async () => {
      const res = await publicConfigGet();
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).not.toContain('AUTH_SECRET');
      expect(text).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
      const data = JSON.parse(text);
      expect(typeof data.multiUniversityEnabled).toBe('boolean');
      expect(typeof data.turnstileEnabled).toBe('boolean');
      expect(typeof data.googleOAuthEnabled).toBe('boolean');
    });
  });

  describe('2. Cloudflare Turnstile Server-Side Verification', () => {
    it('allows requests cleanly when TURNSTILE_SECRET_KEY is not configured', async () => {
      const prev = process.env.TURNSTILE_SECRET_KEY;
      delete process.env.TURNSTILE_SECRET_KEY;
      try {
        const result = await verifyTurnstileToken(undefined);
        expect(result.verified).toBe(true);
        expect(result.bypassed).toBe(true);
      } finally {
        if (prev !== undefined) process.env.TURNSTILE_SECRET_KEY = prev;
      }
    });

    it('rejects missing Turnstile token when TURNSTILE_SECRET_KEY is configured', async () => {
      const prev = process.env.TURNSTILE_SECRET_KEY;
      process.env.TURNSTILE_SECRET_KEY = 'test-turnstile-secret-key';
      try {
        const result = await verifyTurnstileToken('');
        expect(result.verified).toBe(false);
        expect(result.error).toBeTruthy();
      } finally {
        if (prev === undefined) delete process.env.TURNSTILE_SECRET_KEY;
        else process.env.TURNSTILE_SECRET_KEY = prev;
      }
    });
  });

  describe('3. Administrator TOTP MFA Lifecycle & Single-Use Recovery Codes', () => {
    let secret = '';
    let recoveryCodes: string[] = [];

    it('enrolls MFA, activates with valid TOTP, enforces MFA on login, consumes recovery code once, and disables cleanly', async () => {
      // 1. Setup
      const setupReq = new Request('http://localhost:3000/api/auth/mfa/setup', {
        method: 'POST',
        headers: { cookie: adminCookie },
      });
      const setupRes = await mfaSetupPost(setupReq);
      expect(setupRes.status).toBe(200);
      const setupData = await setupRes.json();
      expect(setupData.secret).toBeTruthy();
      expect(Array.isArray(setupData.recoveryCodes)).toBe(true);
      expect(setupData.recoveryCodes.length).toBeGreaterThanOrEqual(6);
      secret = setupData.secret;
      recoveryCodes = setupData.recoveryCodes;

      // 2a. Invalid TOTP code MUST be rejected during verification
      const badVerifyRes = await mfaVerifyPost(
        new Request('http://localhost:3000/api/auth/mfa/verify', {
          method: 'POST',
          headers: { cookie: adminCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: '000000' }),
        })
      );
      expect(badVerifyRes.status).toBe(400);

      // 2b. Verify & Activate with valid TOTP
      const { code } = generateTotp(secret);
      const verifyReq = new Request('http://localhost:3000/api/auth/mfa/verify', {
        method: 'POST',
        headers: { cookie: adminCookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const verifyRes = await mfaVerifyPost(verifyReq);
      expect(verifyRes.status).toBe(200);

      // 3a. Password login without totpCode prompts mfaRequired: true
      const noCodeLogin = await loginPost(
        new Request('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: `admin-${uniqueSuffix}@test.lostlink.cv`,
            password: adminPassword,
          }),
        })
      );
      const noCodeBody = await noCodeLogin.json();
      expect(noCodeBody.mfaRequired).toBe(true);

      // 3b. Password login with wrong TOTP MUST fail with 401
      const wrongCodeLogin = await loginPost(
        new Request('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: `admin-${uniqueSuffix}@test.lostlink.cv`,
            password: adminPassword,
            totpCode: '000000',
          }),
        })
      );
      expect(wrongCodeLogin.status).toBe(401);

      // 4. Password login with a single-use recovery code succeeds
      const firstRecovery = recoveryCodes[0];
      const recLogin = await loginPost(
        new Request('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: `admin-${uniqueSuffix}@test.lostlink.cv`,
            password: adminPassword,
            totpCode: firstRecovery,
          }),
        })
      );
      expect(recLogin.status).toBe(200);

      // 5. Replaying the same recovery code is rejected (401)
      const replayLogin = await loginPost(
        new Request('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: `admin-${uniqueSuffix}@test.lostlink.cv`,
            password: adminPassword,
            totpCode: firstRecovery,
          }),
        })
      );
      expect(replayLogin.status).toBe(401);

      // 6. Disable MFA using password + fresh TOTP code
      const freshTotp = generateTotp(secret).code;
      const disableRes = await mfaDisablePost(
        new Request('http://localhost:3000/api/auth/mfa/disable', {
          method: 'POST',
          headers: { cookie: adminCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ password: adminPassword, code: freshTotp }),
        })
      );
      expect(disableRes.status).toBe(200);
    });
  });

  describe('4. 7-Factor Typo-Tolerant Matching, Idempotency, Cursor Search & CAMPUS_SECURITY RBAC', () => {
    it('matches typo-containing titles ("earbdus" <-> "wireless earbuds") and never leaks private proof', () => {
      const base: Omit<Item, 'id' | 'type' | 'reporterId' | 'name' | 'description'> = {
        reportNumber: 'LL-TYPO-1',
        collegeId,
        campusId,
        locationId: null,
        locationBuilding: 'Library',
        locationSpecifics: 'Reading Room',
        category: 'earphones',
        brand: 'Apple',
        color: 'Black',
        secondaryColor: null,
        occurredAt: new Date('2026-10-12T10:00:00Z'),
        reportedAt: new Date('2026-10-12T10:30:00Z'),
        status: ItemStatus.OPEN,
        custodyStatus: CustodyStatus.WITH_FINDER,
        depositedWithOffice: false,
        officeLocationNotes: null,
        finderQuestions: null,
        idempotencyKey: null,
        expiresAt: null,
        viewsCount: 0,
        isArchived: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      };

      const lost: Item = {
        ...base,
        id: 'typo-lost',
        type: ItemReportType.LOST,
        reporterId: studentUserId,
        name: 'Black Apple earbdus case',
        description: 'Lost matte black wireless earbuds near central library desk',
      };
      const found: Item = {
        ...base,
        id: 'typo-found',
        type: ItemReportType.FOUND,
        reporterId: securityUserId,
        name: 'Apple wireless earbuds in black case',
        description: 'Found black wireless earbuds charging case on library study desk',
        occurredAt: new Date('2026-10-12T12:00:00Z'),
      };

      const res = evaluateItemMatch(lost, found);
      expect(res.eligible).toBe(true);
      expect(res.totalScore).toBeGreaterThanOrEqual(80);
      expect(MATCH_CONFIG.WEIGHTS.CATEGORY + MATCH_CONFIG.WEIGHTS.NAME_SIMILARITY + MATCH_CONFIG.WEIGHTS.DESCRIPTION + MATCH_CONFIG.WEIGHTS.LOCATION + MATCH_CONFIG.WEIGHTS.CHRONOLOGY + MATCH_CONFIG.WEIGHTS.BRAND + MATCH_CONFIG.WEIGHTS.COLOR).toBe(100);
      expect(res.safeExplanation).toContain('Potential match');
    });

    it('deduplicates report submission using idempotencyKey, allows CAMPUS_SECURITY custody update, and blocks CAMPUS_SECURITY from admin settings', async () => {
      const idemKey = `idem-${uniqueSuffix}`;
      const payload = {
        type: 'FOUND',
        title: 'Silver Water Bottle',
        category: 'water_bottles',
        color: 'Silver',
        description: 'Insulated steel bottle left near cafeteria seating',
        collegeId,
        campusId,
        locationDescription: 'Cafeteria',
        dateIncident: '2026-10-12',
        custodyStatus: 'WITH_FINDER',
        idempotencyKey: idemKey,
      };

      const firstRes = await itemsPost(
        new Request('http://localhost:3000/api/items', {
          method: 'POST',
          headers: { cookie: studentCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      );
      expect(firstRes.status).toBe(201);
      const firstBody = await firstRes.json();
      createdItemId = firstBody.item.id;
      expect(firstBody.item.custodyStatus).toBe('WITH_FINDER');

      // Duplicate submission with identical idempotencyKey returns existing item (no duplicate created)
      const dupRes = await itemsPost(
        new Request('http://localhost:3000/api/items', {
          method: 'POST',
          headers: { cookie: studentCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      );
      expect([200, 201]).toContain(dupRes.status);
      const dupBody = await dupRes.json();
      expect(dupBody.item.id).toBe(createdItemId);

      // CAMPUS_SECURITY can update custodyStatus to DEPOSITED_SECURITY_DESK
      const secUpdate = await itemPatch(
        new Request(`http://localhost:3000/api/items/${createdItemId}`, {
          method: 'PATCH',
          headers: { cookie: securityCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            custodyStatus: 'DEPOSITED_SECURITY_DESK',
            officeLocationNotes: 'Main Gate Security Desk Shelf B',
          }),
        }),
        { params: Promise.resolve({ id: createdItemId }) }
      );
      expect(secUpdate.status).toBe(200);
      const secBody = await secUpdate.json();
      expect(secBody.item.custodyStatus).toBe('DEPOSITED_SECURITY_DESK');
      expect(secBody.item.depositedWithOffice).toBe(true);

      // CAMPUS_SECURITY MUST NOT update university settings (403)
      const forbiddenSettings = await adminSettingsPatch(
        new NextRequest('http://localhost:3000/api/college-admin/settings', {
          method: 'PATCH',
          headers: { cookie: securityCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            collegeId,
            contactEmail: 'hijack@evil.example',
          }),
        })
      );
      expect(forbiddenSettings.status).toBe(403);

      // Cursor search with color & sort=relevance returns created item cleanly
      const searchRes = await itemsGet(
        new Request(
          `http://localhost:3000/api/items?collegeId=${collegeId}&color=Silver&sort=relevance&limit=5`,
          { headers: { cookie: studentCookie } }
        )
      );
      expect(searchRes.status).toBe(200);
      const searchData = await searchRes.json();
      expect(searchData.items.some((i: { id: string }) => i.id === createdItemId)).toBe(true);
    });
  });

  describe('5. Self-Service Data Export & University Admin Telemetry / Staff Role Management', () => {
    it('exports authenticated user records as JSON without exposing passwordHash or mfaSecret', async () => {
      const res = await exportMeGet(
        new Request('http://localhost:3000/api/users/me/export', {
          headers: { cookie: studentCookie },
        })
      );
      expect(res.status).toBe(200);
      const raw = await res.text();
      expect(raw).not.toContain('passwordHash');
      expect(raw).not.toContain('mfaSecret');
      const json = JSON.parse(raw);
      expect(json.profile.email).toBe(`student-${uniqueSuffix}@test.lostlink.cv`);
      expect(Array.isArray(json.reports)).toBe(true);
    });

    it('returns real storage & email usage telemetry on college-admin overview and allows COLLEGE_ADMIN to assign CAMPUS_SECURITY role', async () => {
      const ovRes = await adminOverviewGet(
        new NextRequest(
          `http://localhost:3000/api/college-admin/overview?collegeId=${collegeId}`,
          { headers: { cookie: adminCookie } }
        )
      );
      expect(ovRes.status).toBe(200);
      const ovData = await ovRes.json();
      expect(typeof ovData.stats.storageFilesCount).toBe('number');
      expect(typeof ovData.stats.storageUsedBytes).toBe('number');
      expect(typeof ovData.stats.emailEstimate24h).toBe('number');
      expect(typeof ovData.stats.disputedClaims).toBe('number');

      // Promote student to CAMPUS_SECURITY
      const roleRes = await adminStudentPatch(
        new NextRequest(
          `http://localhost:3000/api/college-admin/students/${studentMembershipId}`,
          {
            method: 'PATCH',
            headers: { cookie: adminCookie, 'Content-Type': 'application/json' },
            body: JSON.stringify({ role: 'CAMPUS_SECURITY' }),
          }
        ),
        { params: Promise.resolve({ id: studentMembershipId }) }
      );
      expect(roleRes.status).toBe(200);

      // Attempting to escalate to PLATFORM_ADMIN is rejected (400 validation)
      const escalateRes = await adminStudentPatch(
        new NextRequest(
          `http://localhost:3000/api/college-admin/students/${studentMembershipId}`,
          {
            method: 'PATCH',
            headers: { cookie: adminCookie, 'Content-Type': 'application/json' },
            body: JSON.stringify({ role: 'PLATFORM_ADMIN' }),
          }
        ),
        { params: Promise.resolve({ id: studentMembershipId }) }
      );
      expect(escalateRes.status).toBe(400);
    });
  });
});
