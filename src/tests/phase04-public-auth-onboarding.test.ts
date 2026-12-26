import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/auth/password';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import {
  sanitizeInternalPath,
  resolveStudentDestination,
  appendFlowParams,
} from '@/lib/navigation/safeRedirect';
import { GET as getOnboarding, POST as postOnboarding } from '@/app/api/onboarding/student/route';
import { POST as postLogin } from '@/app/api/auth/login/route';
import { POST as postContact } from '@/app/api/support/contact/route';
import { GET as getItems } from '@/app/api/items/route';
import {
  CollegeStatus,
  MembershipStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';

describe('Phase 04 — Safe Redirects, Student Onboarding & Support Contact', () => {
  const runId = `p4-${Date.now()}`;
  const createdUserIds: string[] = [];
  const createdAuditIds: string[] = [];
  let collegeId = '';
  let collegeSlug = '';

  const makeReq = (
    path: string,
    options?: { method?: string; body?: unknown; cookie?: string; ip?: string }
  ) => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:3000',
      'x-forwarded-for': options?.ip || '198.51.100.44',
    };
    if (options?.cookie) {
      headers.Cookie = `${SESSION_COOKIE_NAME}=${options.cookie}`;
    }
    return new Request(`http://localhost:3000${path}`, {
      method: options?.method || 'GET',
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  };

  beforeAll(async () => {
    const existing = await prisma.college.findFirst({
      where: { status: CollegeStatus.ACTIVE, isArchived: false },
    });
    if (existing) {
      collegeId = existing.id;
      collegeSlug = existing.slug;
    } else {
      const created = await prisma.college.create({
        data: {
          name: `Phase 04 Test Campus ${runId}`,
          shortName: 'P4Test',
          slug: `p4-campus-${runId}`,
          city: 'Greater Noida',
          state: 'Uttar Pradesh',
          country: 'India',
          status: CollegeStatus.ACTIVE,
        },
      });
      collegeId = created.id;
      collegeSlug = created.slug;
    }
  });

  afterAll(async () => {
    if (createdUserIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { actorId: { in: createdUserIds } } });
      await prisma.session.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.studentProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.collegeMembership.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    if (createdAuditIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { id: { in: createdAuditIds } } });
    }
    await prisma.rateLimitBucket.deleteMany({
      where: {
        OR: [
          { key: { contains: '198.51.100.44' } },
          { key: { contains: '198.51.100.45' } },
          { key: { contains: runId } },
        ],
      },
    });
  });

  describe('Safe redirect and intended-workflow utility', () => {
    it('rejects open redirects, protocol schemes, and auth-loop paths', () => {
      expect(sanitizeInternalPath('//evil.com')).toBeNull();
      expect(sanitizeInternalPath('/\\evil.com')).toBeNull();
      expect(sanitizeInternalPath('https://evil.com/phish')).toBeNull();
      expect(sanitizeInternalPath('/javascript:alert(1)')).toBeNull();
      expect(sanitizeInternalPath('/login')).toBeNull();
      expect(sanitizeInternalPath('/register?intent=lost')).toBeNull();
      expect(sanitizeInternalPath('/auth/verify-college')).toBeNull();
      expect(sanitizeInternalPath('/onboarding/student')).toBeNull();
      expect(sanitizeInternalPath('/api/items')).toBeNull();
      expect(sanitizeInternalPath('/platform-admin')).toBeNull();
      expect(sanitizeInternalPath('/college-admin')).toBeNull();
    });

    it('accepts valid internal student destinations and maps intents cleanly', () => {
      expect(sanitizeInternalPath('/report/lost')).toBe('/report/lost');
      expect(sanitizeInternalPath('/discover?type=found')).toBe('/discover?type=found');

      expect(resolveStudentDestination({ intent: 'lost' })).toMatchObject({
        href: '/report/lost',
        isCustomWorkflow: true,
      });
      expect(resolveStudentDestination({ intent: 'found' })).toMatchObject({
        href: '/report/found',
        isCustomWorkflow: true,
      });
      expect(
        resolveStudentDestination({ from: '//evil.com', fallback: '/campus/iilm/dashboard' })
      ).toMatchObject({
        href: '/campus/iilm/dashboard',
        isCustomWorkflow: false,
      });
      expect(
        appendFlowParams('/auth/verify-college?email=a%40b.com&mode=manual', {
          intent: 'lost',
          from: '//evil.com',
        })
      ).toBe('/auth/verify-college?email=a%40b.com&mode=manual&intent=lost');
    });
  });

  describe('Student onboarding API (Steps 3, 4 & 5)', () => {
    it('returns 401 when unauthenticated', async () => {
      const res = await getOnboarding(makeReq('/api/onboarding/student'));
      expect(res.status).toBe(401);
    });

    it('returns 403 EMAIL_NOT_VERIFIED with prefilled verifyUrl when email is unverified', async () => {
      const email = `unverified-${runId}@example.com`;
      const user = await prisma.user.create({
        data: {
          name: 'Unverified Student',
          email,
          passwordHash: await hashPassword('StrongPass123!'),
          role: UserRole.STUDENT,
          status: UserStatus.ACTIVE,
          emailVerified: null,
          isOnboarded: false,
        },
      });
      createdUserIds.push(user.id);
      await prisma.collegeMembership.create({
        data: {
          userId: user.id,
          collegeId,
          status: MembershipStatus.PENDING,
          verificationMethod: 'ADMIN_MANUAL_REVIEW',
          studentIdentifier: '24CS9001',
        },
      });

      const session = await createSession(user.id, makeReq('/api/onboarding/student'));
      const res = await getOnboarding(
        makeReq('/api/onboarding/student', { cookie: session.token })
      );
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.code).toBe('EMAIL_NOT_VERIFIED');
      expect(data.verifyUrl).toContain('/auth/verify-college?');
      expect(data.verifyUrl).toContain(encodeURIComponent(email));
      expect(data.verifyUrl).toContain('mode=manual');

      // Password login for unverified student also returns prefilled verify-college URL
      const loginRes = await postLogin(
        makeReq('/api/auth/login', {
          method: 'POST',
          ip: '198.51.100.45',
          body: { email, password: 'StrongPass123!' },
        })
      );
      expect(loginRes.status).toBe(200);
      const loginData = await loginRes.json();
      expect(loginData.redirectTo).toContain('/auth/verify-college?');
      expect(loginData.redirectTo).toContain(encodeURIComponent(email));
      expect(loginData.redirectTo).toContain('mode=manual');
    });

    it('allows VERIFIED student to save profile and resolves intent=lost into /report/lost', async () => {
      const email = `verified-${runId}@example.com`;
      const user = await prisma.user.create({
        data: {
          name: 'Verified Student',
          email,
          passwordHash: await hashPassword('StrongPass123!'),
          role: UserRole.STUDENT,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          isOnboarded: false,
        },
      });
      createdUserIds.push(user.id);
      await prisma.collegeMembership.create({
        data: {
          userId: user.id,
          collegeId,
          status: MembershipStatus.VERIFIED,
          verificationMethod: 'EMAIL_OTP',
          studentIdentifier: '24CS1102',
          verifiedAt: new Date(),
        },
      });

      const session = await createSession(user.id, makeReq('/api/onboarding/student'));

      const getRes = await getOnboarding(
        makeReq('/api/onboarding/student', { cookie: session.token })
      );
      expect(getRes.status).toBe(200);
      const getData = await getRes.json();
      expect(getData.student.membershipStatus).toBe('VERIFIED');
      expect(getData.student.studentIdentifier).toBe('24CS1102');
      expect(getData.student.profile).toBeNull();

      const postRes = await postOnboarding(
        makeReq('/api/onboarding/student', {
          method: 'POST',
          cookie: session.token,
          body: {
            name: 'Verified Student',
            studentIdNumber: '24CS1102',
            course: 'B.Tech CSE',
            department: 'School of Computer Science',
            batch: '2024-2028',
            admissionYear: 2024,
            currentYear: 2,
            intent: 'lost',
          },
        })
      );
      expect(postRes.status).toBe(200);
      const postData = await postRes.json();
      expect(postData.success).toBe(true);
      expect(postData.membershipStatus).toBe('VERIFIED');
      expect(postData.isApproved).toBe(true);
      expect(postData.redirectTo).toBe('/report/lost');
      expect(postRes.headers.get('set-cookie')).toContain(SESSION_COOKIE_NAME);
    });

    it('lets PENDING manual-review student save profile WITHOUT promoting membership or unlocking campus items', async () => {
      const email = `pending-${runId}@example.com`;
      const user = await prisma.user.create({
        data: {
          name: 'Pending Student',
          email,
          passwordHash: await hashPassword('StrongPass123!'),
          role: UserRole.STUDENT,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          isOnboarded: false,
        },
      });
      createdUserIds.push(user.id);
      const membership = await prisma.collegeMembership.create({
        data: {
          userId: user.id,
          collegeId,
          status: MembershipStatus.PENDING,
          verificationMethod: 'ADMIN_MANUAL_REVIEW',
          studentIdentifier: 'IILM-2026-77',
        },
      });

      // Login for email-verified PENDING student should land on /onboarding/student (not broken bare verify-college)
      const loginRes = await postLogin(
        makeReq('/api/auth/login', {
          method: 'POST',
          ip: '198.51.100.45',
          body: { email, password: 'StrongPass123!' },
        })
      );
      expect(loginRes.status).toBe(200);
      const loginData = await loginRes.json();
      expect(loginData.redirectTo).toBe('/onboarding/student');

      const session = await createSession(user.id, makeReq('/api/onboarding/student'));
      const getRes = await getOnboarding(
        makeReq('/api/onboarding/student', { cookie: session.token })
      );
      expect(getRes.status).toBe(200);
      const getData = await getRes.json();
      expect(getData.student.membershipStatus).toBe('PENDING');
      expect(getData.student.studentIdentifier).toBe('IILM-2026-77');

      const postRes = await postOnboarding(
        makeReq('/api/onboarding/student', {
          method: 'POST',
          cookie: session.token,
          body: {
            name: 'Pending Student',
            studentIdNumber: 'IILM-2026-77',
            course: 'BBA Honors',
            department: 'School of Management',
            batch: '2024-2027',
            admissionYear: 2024,
            currentYear: 2,
            intent: 'lost',
          },
        })
      );
      expect(postRes.status).toBe(200);
      const postData = await postRes.json();
      expect(postData.success).toBe(true);
      expect(postData.membershipStatus).toBe('PENDING');
      expect(postData.isApproved).toBe(false);
      expect(postData.redirectTo).toBe('/onboarding/student');

      // Verify DB membership was NOT promoted to VERIFIED
      const refreshedMembership = await prisma.collegeMembership.findUnique({
        where: { id: membership.id },
      });
      expect(refreshedMembership?.status).toBe(MembershipStatus.PENDING);

      // Verify private campus reports API STILL blocks PENDING student with 403
      const itemsRes = await getItems(
        makeReq(`/api/items?collegeId=${encodeURIComponent(collegeId)}`, {
          cookie: session.token,
        })
      );
      expect(itemsRes.status).toBe(403);
    });

    it('exposes REJECTED status on GET for outcome screen while blocking POST mutation with 403', async () => {
      const email = `rejected-${runId}@example.com`;
      const user = await prisma.user.create({
        data: {
          name: 'Rejected Student',
          email,
          passwordHash: await hashPassword('StrongPass123!'),
          role: UserRole.STUDENT,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          isOnboarded: false,
        },
      });
      createdUserIds.push(user.id);
      await prisma.collegeMembership.create({
        data: {
          userId: user.id,
          collegeId,
          status: MembershipStatus.REJECTED,
          verificationMethod: 'ADMIN_MANUAL_REVIEW',
          studentIdentifier: 'INVALID-000',
        },
      });

      const session = await createSession(user.id, makeReq('/api/onboarding/student'));
      const getRes = await getOnboarding(
        makeReq('/api/onboarding/student', { cookie: session.token })
      );
      expect(getRes.status).toBe(200);
      const getData = await getRes.json();
      expect(getData.student.membershipStatus).toBe('REJECTED');

      const postRes = await postOnboarding(
        makeReq('/api/onboarding/student', {
          method: 'POST',
          cookie: session.token,
          body: {
            name: 'Rejected Student',
            studentIdNumber: 'INVALID-000',
            course: 'B.Tech',
            department: 'Engineering',
            batch: '2024-2028',
            admissionYear: 2024,
            currentYear: 1,
          },
        })
      );
      expect(postRes.status).toBe(403);
      expect(collegeSlug.length).toBeGreaterThan(0);
    });
  });

  describe('Support contact API (/api/support/contact)', () => {
    it('validates required topic/message fields and records valid inquiries with ticketId', async () => {
      const badRes = await postContact(
        makeReq('/api/support/contact', {
          method: 'POST',
          ip: '198.51.100.45',
          body: {
            name: 'Student',
            email: 'student@example.com',
            topic: 'GENERAL_SUPPORT',
            message: 'too short',
          },
        })
      );
      expect(badRes.status).toBe(400);

      const okRes = await postContact(
        makeReq('/api/support/contact', {
          method: 'POST',
          ip: '198.51.100.45',
          body: {
            name: 'Riya Verma',
            email: `riya-${runId}@example.com`,
            topic: 'ACCOUNT_VERIFICATION',
            subject: 'Enrollment review inquiry',
            collegeName: 'IILM University, Greater Noida',
            message: 'I verified my personal email and submitted my enrollment ID this morning.',
          },
        })
      );
      expect(okRes.status).toBe(201);
      const data = await okRes.json();
      expect(data.success).toBe(true);
      expect(typeof data.ticketId).toBe('string');
      expect(data.referenceId).toBe(data.ticketId);
      createdAuditIds.push(data.ticketId);
    });
  });
});
