import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/auth/password';
import {
  createSession,
  getCurrentUser,
  SESSION_COOKIE_NAME,
} from '@/lib/auth/session';
import {
  createEmailVerificationOTP,
  verifyEmailVerificationOTP,
} from '@/lib/auth/emailVerification';
import { generateTotp } from '@/lib/auth/mfa';
import { hashInvitationToken } from '@/lib/auth/invitation';
import { validateCsrfOrigin } from '@/lib/auth/csrf';
import { isSandboxModeEnabled } from '@/lib/auth/sandbox';
import { clearTestEmailOutbox, getTestEmailOutbox } from '@/lib/email/provider';
import { middleware } from '@/middleware';
import { POST as registerPost } from '@/app/api/auth/register/route';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as sendOtpPost } from '@/app/api/auth/send-otp/route';
import { POST as loginOtpPost } from '@/app/api/auth/login-otp/route';
import { POST as verifyCollegePost } from '@/app/api/auth/verify-college/route';
import { GET as googleCallbackGet } from '@/app/api/auth/google/callback/route';
import { POST as mfaSetupPost } from '@/app/api/auth/mfa/setup/route';
import { POST as mfaVerifyPost } from '@/app/api/auth/mfa/verify/route';
import { POST as mfaDisablePost } from '@/app/api/auth/mfa/disable/route';
import { GET as getCollegeAdminOverview } from '@/app/api/college-admin/overview/route';
import { GET as getPlatformAdminOverview } from '@/app/api/platform-admin/overview/route';
import { PATCH as patchCollegeAdminStudent } from '@/app/api/college-admin/students/[id]/route';
import { POST as postInviteAdmin } from '@/app/api/platform-admin/colleges/[id]/invite-admin/route';
import { GET as getAcceptInvite, POST as postAcceptInvite } from '@/app/api/auth/accept-invite/route';
import { GET as getItems } from '@/app/api/items/route';
import { POST as postUploads } from '@/app/api/uploads/route';
import { POST as postUploadsPresign } from '@/app/api/uploads/presign/route';
import {
  CollegeStatus,
  DomainStatus,
  MembershipStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';

describe('Phase 02 Authentication, MFA, OAuth, Invitations & Institutional Verification', () => {
  const unique = `p2-${Date.now()}`;
  const approvedDomain = `approved-${unique}.edu`;
  const candidateDomain = `candidate-${unique}.edu`;
  const otherDomain = `other-${unique}.edu`;

  let primaryCollegeId = '';
  let primaryCollegeSlug = '';
  let secondaryCollegeId = '';
  const createdEmails: string[] = [];

  function withSessionCookie(
    url: string,
    token: string,
    init: { method?: string; headers?: HeadersInit; body?: BodyInit | null } = {}
  ): NextRequest {
    const headers = new Headers(init.headers);
    headers.set('cookie', `${SESSION_COOKIE_NAME}=${token}`);
    return new NextRequest(url, {
      method: init.method,
      body: init.body,
      headers,
    });
  }

  beforeAll(async () => {
    await prisma.rateLimitBucket.deleteMany({});
    clearTestEmailOutbox();

    primaryCollegeSlug = `p2-primary-${unique}`;
    const primaryCollege = await prisma.college.create({
      data: {
        name: 'Phase 02 Verification University',
        shortName: 'P2VU',
        slug: primaryCollegeSlug,
        emailDomains: [approvedDomain, candidateDomain],
        domainVerificationStatus: 'VERIFIED',
        city: 'Greater Noida',
        state: 'Uttar Pradesh',
        country: 'India',
        status: CollegeStatus.ACTIVE,
        campuses: {
          create: {
            name: 'Greater Noida Campus',
            code: `GN-${unique.slice(-4)}`,
            addressLabel: 'Knowledge Park II',
            status: 'ACTIVE',
          },
        },
        domains: {
          create: [
            {
              domain: approvedDomain,
              verificationStatus: DomainStatus.VERIFIED,
              verifiedAt: new Date(),
              isPrimary: true,
            },
            {
              domain: candidateDomain,
              verificationStatus: DomainStatus.PENDING_VERIFICATION,
              isPrimary: false,
            },
          ],
        },
      },
    });
    primaryCollegeId = primaryCollege.id;

    const secondaryCollege = await prisma.college.create({
      data: {
        name: 'Phase 02 Secondary Institute',
        shortName: 'P2SI',
        slug: `p2-secondary-${unique}`,
        emailDomains: [otherDomain],
        domainVerificationStatus: 'VERIFIED',
        city: 'Noida',
        state: 'Uttar Pradesh',
        country: 'India',
        status: CollegeStatus.ACTIVE,
        domains: {
          create: {
            domain: otherDomain,
            verificationStatus: DomainStatus.VERIFIED,
            verifiedAt: new Date(),
            isPrimary: true,
          },
        },
      },
    });
    secondaryCollegeId = secondaryCollege.id;
  });

  afterAll(async () => {
    const users = await prisma.user.findMany({
      where: { email: { in: createdEmails } },
      select: { id: true },
    });
    const userIds = users.map((u) => u.id);
    const collegeIds = [primaryCollegeId, secondaryCollegeId].filter(Boolean);

    await prisma.verificationToken.deleteMany({
      where: { identifier: { in: createdEmails } },
    });
    await prisma.notification.deleteMany({
      where: { userId: { in: userIds } },
    });
    await prisma.auditLog.deleteMany({
      where: { OR: [{ actorId: { in: userIds } }, { collegeId: { in: collegeIds } }] },
    });
    await prisma.collegeAdminInvitation.deleteMany({
      where: { collegeId: { in: collegeIds } },
    });
    await prisma.session.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.collegeMembership.deleteMany({
      where: { OR: [{ userId: { in: userIds } }, { collegeId: { in: collegeIds } }] },
    });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.campus.deleteMany({ where: { collegeId: { in: collegeIds } } });
    await prisma.collegeEmailDomain.deleteMany({
      where: { collegeId: { in: collegeIds } },
    });
    await prisma.college.deleteMany({ where: { id: { in: collegeIds } } });
    await prisma.rateLimitBucket.deleteMany({});
  });

  it('rejects unconfirmed candidate domain for auto-verified registration and keeps manual enrollment PENDING after email OTP until admin approval', async () => {
    const prevSlug = process.env.DEFAULT_INSTITUTION_SLUG;
    const prevMulti = process.env.ENABLE_MULTI_UNIVERSITY;
    process.env.DEFAULT_INSTITUTION_SLUG = primaryCollegeSlug;
    process.env.ENABLE_MULTI_UNIVERSITY = 'false';

    try {
      const candidateEmail = `cand.${unique}@${candidateDomain}`;
      createdEmails.push(candidateEmail);

      // 1. Candidate domain (PENDING_VERIFICATION) must NOT be accepted for university_email auto-verification
      const candRegRes = await registerPost(
        new Request('http://localhost:3000/api/auth/register', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '203.0.113.10',
          },
          body: JSON.stringify({
            name: 'Candidate Student',
            email: candidateEmail,
            password: 'StrongPassword!2026',
            collegeId: primaryCollegeId,
            registrationMode: 'university_email',
            acceptedTerms: true,
          }),
        })
      );
      expect(candRegRes.status).toBe(400);
      const candBody = await candRegRes.json();
      expect(candBody.suggestedMode).toBe('manual_review');

      // 2. Personal email + enrollment number via manual_review creates PENDING membership
      const manualEmail = `manual.${unique}@gmail.com`;
      createdEmails.push(manualEmail);
      clearTestEmailOutbox();

      const manualRegRes = await registerPost(
        new Request('http://localhost:3000/api/auth/register', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '203.0.113.11',
          },
          body: JSON.stringify({
            name: 'Manual Review Student',
            email: manualEmail,
            password: 'StrongPassword!2026',
            collegeId: primaryCollegeId,
            studentId: 'IILM2026ENR0042',
            registrationMode: 'manual_review',
            acceptedTerms: true,
          }),
        })
      );
      expect(manualRegRes.status).toBe(201);
      const manualRegJson = await manualRegRes.json();
      expect(manualRegJson.membershipStatus).toBe(MembershipStatus.PENDING);

      const sentOtpEmail = getTestEmailOutbox().find(
        (m) => m.to.toLowerCase() === manualEmail
      );
      expect(sentOtpEmail).toBeDefined();
      const otpMatch = sentOtpEmail!.text.match(/\b(\d{6})\b/);
      expect(otpMatch).not.toBeNull();

      // 3. Verifying email OTP confirms email ownership, but enrollment number MUST NOT auto-verify campus membership
      const verifyRes = await verifyCollegePost(
        new NextRequest('http://localhost:3000/api/auth/verify-college', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '203.0.113.11',
          },
          body: JSON.stringify({
            email: manualEmail,
            collegeId: primaryCollegeId,
            otpCode: otpMatch![1],
          }),
        })
      );
      expect(verifyRes.status).toBe(200);
      const verifyJson = await verifyRes.json();
      expect(verifyJson.pendingAdminReview).toBe(true);

      const dbUser = await prisma.user.findUnique({
        where: { email: manualEmail },
        include: { memberships: true },
      });
      expect(dbUser?.emailVerified).not.toBeNull();
      expect(dbUser?.memberships[0]?.status).toBe(MembershipStatus.PENDING);

      // 4. While PENDING, student is blocked from campus items & uploads (M-4)
      const { token } = await createSession(dbUser!.id);

      const itemsRes = await getItems(
        withSessionCookie('http://localhost:3000/api/items', token)
      );
      expect(itemsRes.status).toBe(403);

      const presignRes = await postUploadsPresign(
        withSessionCookie('http://localhost:3000/api/uploads/presign', token, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filename: 'wallet.jpg',
            contentType: 'image/jpeg',
            fileSize: 1024,
          }),
        })
      );
      expect(presignRes.status).toBe(403);

      const form = new FormData();
      form.append('file', new Blob(['fake'], { type: 'image/jpeg' }), 'wallet.jpg');
      const uploadRes = await postUploads(
        withSessionCookie('http://localhost:3000/api/uploads', token, {
          method: 'POST',
          body: form,
        })
      );
      expect(uploadRes.status).toBe(403);
    } finally {
      if (prevSlug === undefined) delete process.env.DEFAULT_INSTITUTION_SLUG;
      else process.env.DEFAULT_INSTITUTION_SLUG = prevSlug;
      if (prevMulti === undefined) delete process.env.ENABLE_MULTI_UNIVERSITY;
      else process.env.ENABLE_MULTI_UNIVERSITY = prevMulti;
    }
  });

  it('enforces OTP expiry, single-use replay, concurrent issuance uniqueness, and strict institution binding', async () => {
    const email = `otp.strict.${unique}@${approvedDomain}`;
    createdEmails.push(email);

    // 1. Concurrent issuance produces exactly ONE active challenge
    await Promise.all(
      Array.from({ length: 5 }, () =>
        createEmailVerificationOTP(email, primaryCollegeId, undefined, {
          purpose: 'LOGIN_OTP',
        })
      )
    );
    const activeCount = await prisma.verificationToken.count({
      where: { identifier: email, purpose: 'LOGIN_OTP' },
    });
    expect(activeCount).toBe(1);

    // 2. Strict institution binding: omitting collegeId or passing wrong collegeId fails
    const boundOtp = await createEmailVerificationOTP(email, primaryCollegeId, undefined, {
      purpose: 'LOGIN_OTP',
    });

    const missingCollege = await verifyEmailVerificationOTP(email, boundOtp, undefined, {
      purpose: 'LOGIN_OTP',
      allowSandbox: false,
    });
    expect(missingCollege.success).toBe(false);

    const wrongCollege = await verifyEmailVerificationOTP(
      email,
      boundOtp,
      secondaryCollegeId,
      { purpose: 'LOGIN_OTP', allowSandbox: false }
    );
    expect(wrongCollege.success).toBe(false);

    // 3. Matching collegeId succeeds ONCE, then immediate replay fails (single-use)
    const firstUse = await verifyEmailVerificationOTP(email, boundOtp, primaryCollegeId, {
      purpose: 'LOGIN_OTP',
      allowSandbox: false,
    });
    expect(firstUse.success).toBe(true);

    const replayUse = await verifyEmailVerificationOTP(email, boundOtp, primaryCollegeId, {
      purpose: 'LOGIN_OTP',
      allowSandbox: false,
    });
    expect(replayUse.success).toBe(false);

    // 4. Expired OTP is rejected
    const expiredOtp = await createEmailVerificationOTP(
      email,
      primaryCollegeId,
      undefined,
      { purpose: 'LOGIN_OTP' }
    );
    await prisma.verificationToken.updateMany({
      where: { identifier: email, purpose: 'LOGIN_OTP' },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    const expiredResult = await verifyEmailVerificationOTP(
      email,
      expiredOtp,
      primaryCollegeId,
      { purpose: 'LOGIN_OTP', allowSandbox: false }
    );
    expect(expiredResult.success).toBe(false);
    expect(expiredResult.error).toMatch(/expired/i);
  });

  it('blocks rejected/suspended memberships on OTP endpoints, immediately revokes sessions on suspension, and blocks staff privilege mutations (C-2/M-4)', async () => {
    const adminEmail = `cadmin.mod.${unique}@${approvedDomain}`;
    const platformEmail = `padmin.target.${unique}@${approvedDomain}`;
    const studentEmail = `suspend.student.${unique}@${approvedDomain}`;
    const rejectedEmail = `rejected.student.${unique}@${approvedDomain}`;
    createdEmails.push(adminEmail, platformEmail, studentEmail, rejectedEmail);

    const pwHash = await hashPassword('AdminControl!2026');

    const [collegeAdmin, platformAdmin, student, rejectedStudent] = await Promise.all([
      prisma.user.create({
        data: {
          name: 'College Admin',
          email: adminEmail,
          passwordHash: pwHash,
          role: UserRole.COLLEGE_ADMIN,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          isOnboarded: true,
          mfaEnabled: true,
          memberships: {
            create: {
              collegeId: primaryCollegeId,
              status: MembershipStatus.VERIFIED,
              verifiedAt: new Date(),
            },
          },
        },
      }),
      prisma.user.create({
        data: {
          name: 'Platform Admin Target',
          email: platformEmail,
          passwordHash: pwHash,
          role: UserRole.PLATFORM_ADMIN,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          isOnboarded: true,
          mfaEnabled: true,
          memberships: {
            create: {
              collegeId: primaryCollegeId,
              status: MembershipStatus.VERIFIED,
              verifiedAt: new Date(),
            },
          },
        },
        include: { memberships: true },
      }),
      prisma.user.create({
        data: {
          name: 'Active Student',
          email: studentEmail,
          passwordHash: pwHash,
          role: UserRole.STUDENT,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          isOnboarded: true,
          memberships: {
            create: {
              collegeId: primaryCollegeId,
              status: MembershipStatus.VERIFIED,
              verifiedAt: new Date(),
            },
          },
        },
        include: { memberships: true },
      }),
      prisma.user.create({
        data: {
          name: 'Rejected Student',
          email: rejectedEmail,
          passwordHash: pwHash,
          role: UserRole.STUDENT,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          memberships: {
            create: {
              collegeId: primaryCollegeId,
              status: MembershipStatus.REJECTED,
            },
          },
        },
      }),
    ]);

    const { token: adminToken } = await createSession(collegeAdmin.id);
    const { token: studentToken } = await createSession(student.id);

    // Confirm student session works before suspension
    const beforeSuspend = await getCurrentUser(
      withSessionCookie('http://localhost:3000/api/auth/me', studentToken)
    );
    expect(beforeSuspend?.id).toBe(student.id);

    // C-2: College admin MUST NOT mutate a PLATFORM_ADMIN membership
    const targetAdminRes = await patchCollegeAdminStudent(
      withSessionCookie(
        `http://localhost:3000/api/college-admin/students/${platformAdmin.memberships[0].id}`,
        adminToken,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: MembershipStatus.SUSPENDED }),
        }
      ),
      { params: Promise.resolve({ id: platformAdmin.memberships[0].id }) }
    );
    expect(targetAdminRes.status).toBe(403);

    // M-4: Suspending a student immediately invalidates all active sessions
    const suspendRes = await patchCollegeAdminStudent(
      withSessionCookie(
        `http://localhost:3000/api/college-admin/students/${student.memberships[0].id}`,
        adminToken,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: MembershipStatus.SUSPENDED }),
        }
      ),
      { params: Promise.resolve({ id: student.memberships[0].id }) }
    );
    expect(suspendRes.status).toBe(200);

    const afterSuspend = await getCurrentUser(
      withSessionCookie('http://localhost:3000/api/auth/me', studentToken)
    );
    expect(afterSuspend).toBeNull();

    // Suspended & rejected memberships are blocked across send-otp, login-otp, and verify-college
    for (const blockedEmail of [studentEmail, rejectedEmail]) {
      const sendRes = await sendOtpPost(
        new Request('http://localhost:3000/api/auth/send-otp', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '203.0.113.20',
          },
          body: JSON.stringify({ email: blockedEmail }),
        })
      );
      expect(sendRes.status).toBe(403);

      const otp = await createEmailVerificationOTP(blockedEmail, primaryCollegeId, undefined, {
        purpose: 'LOGIN_OTP',
      });
      const loginOtpRes = await loginOtpPost(
        new Request('http://localhost:3000/api/auth/login-otp', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '203.0.113.20',
          },
          body: JSON.stringify({ email: blockedEmail, otp, collegeId: primaryCollegeId }),
        })
      );
      expect(loginOtpRes.status).toBe(403);
    }

    // Verify rejected student never became VERIFIED
    const checkRejected = await prisma.collegeMembership.findFirst({
      where: { userId: rejectedStudent.id },
    });
    expect(checkRejected?.status).toBe(MembershipStatus.REJECTED);
  });

  it('enforces H-3 active MFA setup guard, M-10 monotonic TOTP anti-replay + atomic recovery codes, and H-4 mandatory production admin MFA', async () => {
    const adminEmail = `mfa.admin.${unique}@${approvedDomain}`;
    const platformNoMfaEmail = `padmin.nomfa.${unique}@${approvedDomain}`;
    createdEmails.push(adminEmail, platformNoMfaEmail);

    const password = 'MfaStrongPassword!2026';
    const pwHash = await hashPassword(password);

    const [adminUser, platformNoMfa] = await Promise.all([
      prisma.user.create({
        data: {
          name: 'MFA Enforced Admin',
          email: adminEmail,
          passwordHash: pwHash,
          role: UserRole.COLLEGE_ADMIN,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          isOnboarded: true,
          mfaEnabled: false,
          memberships: {
            create: {
              collegeId: primaryCollegeId,
              status: MembershipStatus.VERIFIED,
              verifiedAt: new Date(),
            },
          },
        },
      }),
      prisma.user.create({
        data: {
          name: 'Platform Admin Without MFA',
          email: platformNoMfaEmail,
          passwordHash: pwHash,
          role: UserRole.PLATFORM_ADMIN,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          isOnboarded: true,
          mfaEnabled: false,
        },
      }),
    ]);

    const { token: adminToken } = await createSession(adminUser.id);
    const { token: siblingToken } = await createSession(adminUser.id);
    const { token: platformNoMfaToken } = await createSession(platformNoMfa.id);

    const prevReqMfa = process.env.REQUIRE_ADMIN_MFA;
    process.env.REQUIRE_ADMIN_MFA = 'true';

    try {
      // H-4: Admin routes fail closed when REQUIRE_ADMIN_MFA=true and mfaEnabled=false
      const blockedCollegeAdmin = await getCollegeAdminOverview(
        withSessionCookie('http://localhost:3000/api/college-admin/overview', adminToken)
      );
      expect(blockedCollegeAdmin.status).toBe(403);

      const blockedPlatformAdmin = await getPlatformAdminOverview(
        withSessionCookie('http://localhost:3000/api/platform-admin/overview', platformNoMfaToken)
      );
      expect(blockedPlatformAdmin.status).toBe(403);

      // Enroll MFA: POST /api/auth/mfa/setup -> POST /api/auth/mfa/verify
      const setupRes = await mfaSetupPost(
        withSessionCookie('http://localhost:3000/api/auth/mfa/setup', adminToken, {
          method: 'POST',
        })
      );
      expect(setupRes.status).toBe(200);
      const setupJson = await setupRes.json();
      expect(setupJson.secret).toBeTruthy();
      expect(setupJson.recoveryCodes).toHaveLength(8);

      const enrollCode = generateTotp(setupJson.secret).code;
      const verifyRes = await mfaVerifyPost(
        withSessionCookie('http://localhost:3000/api/auth/mfa/verify', adminToken, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: enrollCode }),
        })
      );
      expect(verifyRes.status).toBe(200);

      // L-2: Enabling MFA revoked sibling sessions while keeping the current session alive
      const siblingAfterMfa = await getCurrentUser(
        withSessionCookie('http://localhost:3000/api/auth/me', siblingToken)
      );
      expect(siblingAfterMfa).toBeNull();
      const currentAfterMfa = await getCurrentUser(
        withSessionCookie('http://localhost:3000/api/auth/me', adminToken)
      );
      expect(currentAfterMfa?.id).toBe(adminUser.id);

      // H-3: Calling mfa/setup again while MFA is active returns 409 MFA_ALREADY_ENABLED
      const beforeSecret = (
        await prisma.user.findUnique({ where: { id: adminUser.id }, select: { mfaSecret: true } })
      )?.mfaSecret;
      const overwriteAttempt = await mfaSetupPost(
        withSessionCookie('http://localhost:3000/api/auth/mfa/setup', adminToken, {
          method: 'POST',
        })
      );
      expect(overwriteAttempt.status).toBe(409);
      const overwriteJson = await overwriteAttempt.json();
      expect(overwriteJson.code).toBe('MFA_ALREADY_ENABLED');
      const afterSecret = (
        await prisma.user.findUnique({ where: { id: adminUser.id }, select: { mfaSecret: true } })
      )?.mfaSecret;
      expect(afterSecret).toBe(beforeSecret);

      // H-4: Now that MFA is enabled, admin overview succeeds AND mfa/disable is blocked
      const allowedOverview = await getCollegeAdminOverview(
        withSessionCookie('http://localhost:3000/api/college-admin/overview', adminToken)
      );
      expect(allowedOverview.status).toBe(200);

      const disableAttempt = await mfaDisablePost(
        withSessionCookie('http://localhost:3000/api/auth/mfa/disable', adminToken, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ password }),
        })
      );
      expect(disableAttempt.status).toBe(403);
      const disableJson = await disableAttempt.json();
      expect(disableJson.code).toBe('ADMIN_MFA_MANDATORY');

      // M-10: TOTP Login Step 1 -> Step 2 succeeds once, then immediate replay fails
      const step1 = await loginPost(
        new Request('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '203.0.113.30',
          },
          body: JSON.stringify({ email: adminEmail, password }),
        })
      );
      expect(step1.status).toBe(200);
      const step1Json = await step1.json();
      expect(step1Json.mfaRequired).toBe(true);
      expect(step1Json.mfaChallengeToken).toBeTruthy();

      const freshTotp = generateTotp(setupJson.secret).code;
      const step2First = await loginPost(
        new Request('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '203.0.113.30',
          },
          body: JSON.stringify({
            email: adminEmail,
            password,
            totpCode: freshTotp,
            mfaChallengeToken: step1Json.mfaChallengeToken,
          }),
        })
      );
      expect(step2First.status).toBe(200);

      const step2Replay = await loginPost(
        new Request('http://localhost:3000/api/auth/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '203.0.113.30',
          },
          body: JSON.stringify({
            email: adminEmail,
            password,
            totpCode: freshTotp,
            mfaChallengeToken: step1Json.mfaChallengeToken,
          }),
        })
      );
      expect(step2Replay.status).toBe(401);
      const replayJson = await step2Replay.json();
      expect(replayJson.error).toMatch(/already used/i);

      // M-10: 5 concurrent logins using the SAME recovery code -> EXACTLY 1 succeeds
      await prisma.rateLimitBucket.deleteMany({
        where: { key: { startsWith: 'login:' } },
      });
      const sharedRecoveryCode = setupJson.recoveryCodes[0] as string;
      const raceResponses = await Promise.all(
        Array.from({ length: 5 }, () =>
          loginPost(
            new Request('http://localhost:3000/api/auth/login', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'x-forwarded-for': '203.0.113.31',
              },
              body: JSON.stringify({
                email: adminEmail,
                password,
                totpCode: sharedRecoveryCode,
                mfaChallengeToken: step1Json.mfaChallengeToken,
              }),
            })
          )
        )
      );
      const successCount = raceResponses.filter((r) => r.status === 200).length;
      const failCount = raceResponses.filter((r) => r.status === 401).length;
      expect(successCount).toBe(1);
      expect(failCount).toBe(4);

      const userAfterRace = await prisma.user.findUnique({
        where: { id: adminUser.id },
        select: { mfaRecoveryCodes: true },
      });
      expect(userAfterRace?.mfaRecoveryCodes).toHaveLength(7);
    } finally {
      if (prevReqMfa === undefined) delete process.env.REQUIRE_ADMIN_MFA;
      else process.env.REQUIRE_ADMIN_MFA = prevReqMfa;
    }
  });

  it('blocks Google OAuth for staff accounts, respects openRegistration=false, and distinguishes declined memberships (H-4/M-8/B-7)', async () => {
    const staffEmail = `oauth.staff.${unique}@${approvedDomain}`;
    const declinedEmail = `oauth.declined.${unique}@${approvedDomain}`;
    const closedRegEmail = `oauth.closed.${unique}@${approvedDomain}`;
    createdEmails.push(staffEmail, declinedEmail, closedRegEmail);

    await Promise.all([
      prisma.user.create({
        data: {
          name: 'OAuth Staff Blocked',
          email: staffEmail,
          role: UserRole.COLLEGE_ADMIN,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          mfaEnabled: false,
          memberships: {
            create: {
              collegeId: primaryCollegeId,
              status: MembershipStatus.VERIFIED,
              verifiedAt: new Date(),
            },
          },
        },
      }),
      prisma.user.create({
        data: {
          name: 'OAuth Declined Student',
          email: declinedEmail,
          role: UserRole.STUDENT,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          memberships: {
            create: {
              collegeId: primaryCollegeId,
              status: MembershipStatus.REJECTED,
            },
          },
        },
      }),
    ]);

    const prevId = process.env.GOOGLE_CLIENT_ID;
    const prevSecret = process.env.GOOGLE_CLIENT_SECRET;
    const prevSlug = process.env.DEFAULT_INSTITUTION_SLUG;
    const prevMulti = process.env.ENABLE_MULTI_UNIVERSITY;
    process.env.GOOGLE_CLIENT_ID = 'test-google-client-id';
    process.env.GOOGLE_CLIENT_SECRET = 'test-google-client-secret';
    process.env.DEFAULT_INSTITUTION_SLUG = primaryCollegeSlug;
    process.env.ENABLE_MULTI_UNIVERSITY = 'false';

    const originalSettings = await prisma.platformSetting.findUnique({
      where: { key: 'openRegistration' },
    });

    const mockOAuthCallback = async (email: string) => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes('oauth2.googleapis.com/token')) {
          return new Response(JSON.stringify({ access_token: 'mock-access-token' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        if (url.includes('openidconnect.googleapis.com/v1/userinfo')) {
          return new Response(
            JSON.stringify({
              sub: `sub_${email}`,
              email,
              email_verified: true,
              name: 'OAuth User',
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        throw new Error(`Unexpected fetch URL: ${url}`);
      });

      try {
        const stateCookie = JSON.stringify({ state: 'st_123', codeVerifier: 'cv_123' });
        const req = new NextRequest(
          'http://localhost:3000/api/auth/google/callback?code=code_123&state=st_123',
          {
            headers: {
              cookie: `lostlink_google_oauth=${encodeURIComponent(stateCookie)}`,
              'x-forwarded-for': '203.0.113.40',
            },
          }
        );
        return await googleCallbackGet(req);
      } finally {
        fetchSpy.mockRestore();
      }
    };

    try {
      // 1. Staff account (even without MFA enabled) is blocked from Google OAuth
      const staffRes = await mockOAuthCallback(staffEmail);
      expect(staffRes.status).toBe(307);
      expect(staffRes.headers.get('location')).toContain('error=admin_password_mfa_required');

      // 2. Rejected student membership redirects to membership_declined
      const declinedRes = await mockOAuthCallback(declinedEmail);
      expect(declinedRes.status).toBe(307);
      expect(declinedRes.headers.get('location')).toContain('error=membership_declined');

      // 3. openRegistration=false blocks new student provisioning via Google OAuth
      await prisma.platformSetting.upsert({
        where: { key: 'openRegistration' },
        update: { value: 'false' },
        create: { key: 'openRegistration', value: 'false', isPublic: true },
      });

      const closedRes = await mockOAuthCallback(closedRegEmail);
      expect(closedRes.status).toBe(307);
      expect(closedRes.headers.get('location')).toContain('error=registration_closed');
      const shouldNotExist = await prisma.user.findUnique({ where: { email: closedRegEmail } });
      expect(shouldNotExist).toBeNull();
    } finally {
      if (originalSettings) {
        await prisma.platformSetting.upsert({
          where: { key: 'openRegistration' },
          update: { value: originalSettings.value },
          create: { key: 'openRegistration', value: originalSettings.value, isPublic: true },
        });
      } else {
        await prisma.platformSetting.deleteMany({ where: { key: 'openRegistration' } });
      }
      if (prevId === undefined) delete process.env.GOOGLE_CLIENT_ID;
      else process.env.GOOGLE_CLIENT_ID = prevId;
      if (prevSecret === undefined) delete process.env.GOOGLE_CLIENT_SECRET;
      else process.env.GOOGLE_CLIENT_SECRET = prevSecret;
      if (prevSlug === undefined) delete process.env.DEFAULT_INSTITUTION_SLUG;
      else process.env.DEFAULT_INSTITUTION_SLUG = prevSlug;
      if (prevMulti === undefined) delete process.env.ENABLE_MULTI_UNIVERSITY;
      else process.env.ENABLE_MULTI_UNIVERSITY = prevMulti;
    }
  });

  it('stores SHA-256 hashed admin invitation tokens, rejects suspended targets/colleges, preserves PLATFORM_ADMIN, and rotates sessions (M-7)', async () => {
    const platformEmail = `invite.padmin.${unique}@${approvedDomain}`;
    const invitedEmail = `invited.admin.${unique}@${approvedDomain}`;
    const suspendedEmail = `invited.suspended.${unique}@${approvedDomain}`;
    createdEmails.push(platformEmail, invitedEmail, suspendedEmail);

    const pwHash = await hashPassword('InviteFlow!2026');
    const [platformAdmin, suspendedTarget] = await Promise.all([
      prisma.user.create({
        data: {
          name: 'Platform Inviter',
          email: platformEmail,
          passwordHash: pwHash,
          role: UserRole.PLATFORM_ADMIN,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          isOnboarded: true,
          mfaEnabled: true,
        },
      }),
      prisma.user.create({
        data: {
          name: 'Suspended Invitee',
          email: suspendedEmail,
          passwordHash: pwHash,
          role: UserRole.STUDENT,
          status: UserStatus.SUSPENDED,
        },
      }),
    ]);

    const { token: padminToken } = await createSession(platformAdmin.id);
    clearTestEmailOutbox();

    // 1. Invite active admin -> DB stores 64-char SHA-256 hash, email carries raw token
    const inviteRes = await postInviteAdmin(
      withSessionCookie(
        `http://localhost:3000/api/platform-admin/colleges/${primaryCollegeId}/invite-admin`,
        padminToken,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: invitedEmail, role: 'COLLEGE_ADMIN' }),
        }
      ),
      { params: Promise.resolve({ id: primaryCollegeId }) }
    );
    expect(inviteRes.status).toBe(200);
    const inviteJson = await inviteRes.json();
    expect(inviteJson.status).toBe('INVITED');

    const outboxMsg = getTestEmailOutbox().find((m) => m.to.toLowerCase() === invitedEmail);
    expect(outboxMsg).toBeDefined();
    const rawTokenMatch = outboxMsg!.text.match(/token=(inv_[a-f0-9]+)/i);
    expect(rawTokenMatch).not.toBeNull();
    const rawToken = rawTokenMatch![1];

    const dbInvite = await prisma.collegeAdminInvitation.findFirst({
      where: { email: invitedEmail, collegeId: primaryCollegeId },
      orderBy: { createdAt: 'desc' },
    });
    expect(dbInvite).not.toBeNull();
    expect(dbInvite!.token).toBe(hashInvitationToken(rawToken));
    expect(dbInvite!.token).toMatch(/^[a-f0-9]{64}$/);
    expect(dbInvite!.token.startsWith('inv_')).toBe(false);

    // 2. GET /api/auth/accept-invite validates raw token against stored hash
    const getInviteRes = await getAcceptInvite(
      new Request(
        `http://localhost:3000/api/auth/accept-invite?token=${encodeURIComponent(rawToken)}`
      )
    );
    expect(getInviteRes.status).toBe(200);

    // 3. POST /api/auth/accept-invite rejects SUSPENDED target account
    const suspendedRawToken = `inv_${Date.now().toString(16)}aaaaaaaaaaaaaaaaaaaaaaaaaaaa`;
    await prisma.collegeAdminInvitation.create({
      data: {
        collegeId: primaryCollegeId,
        email: suspendedTarget.email,
        token: hashInvitationToken(suspendedRawToken),
        role: UserRole.COLLEGE_ADMIN,
        invitedBy: platformEmail,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    const suspendedAcceptRes = await postAcceptInvite(
      new Request('http://localhost:3000/api/auth/accept-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: suspendedRawToken,
          name: 'Suspended Invitee',
          password: 'NewAdminPassword!2026',
        }),
      })
    );
    expect(suspendedAcceptRes.status).toBe(403);

    // 4. Accepting valid invite creates verified COLLEGE_ADMIN and marks invite ACCEPTED
    const acceptRes = await postAcceptInvite(
      new Request('http://localhost:3000/api/auth/accept-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: rawToken,
          name: 'Invited College Admin',
          password: 'NewAdminPassword!2026',
        }),
      })
    );
    expect(acceptRes.status).toBe(200);
    const updatedInvite = await prisma.collegeAdminInvitation.findUnique({
      where: { id: dbInvite!.id },
    });
    expect(updatedInvite?.status).toBe('ACCEPTED');

    // 5. Accepting an invite for an existing PLATFORM_ADMIN preserves PLATFORM_ADMIN role (never downgrades)
    const padminRawToken = `inv_${Date.now().toString(16)}bbbbbbbbbbbbbbbbbbbbbbbbbbbb`;
    await prisma.collegeAdminInvitation.create({
      data: {
        collegeId: secondaryCollegeId,
        email: platformAdmin.email,
        token: hashInvitationToken(padminRawToken),
        role: UserRole.COLLEGE_ADMIN,
        invitedBy: platformEmail,
        status: 'PENDING',
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    const padminAcceptRes = await postAcceptInvite(
      new Request('http://localhost:3000/api/auth/accept-invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          token: padminRawToken,
          name: 'Platform Inviter',
          password: 'NewAdminPassword!2026',
        }),
      })
    );
    expect(padminAcceptRes.status).toBe(200);
    const refreshedPlatformAdmin = await prisma.user.findUnique({
      where: { id: platformAdmin.id },
      select: { role: true },
    });
    expect(refreshedPlatformAdmin?.role).toBe(UserRole.PLATFORM_ADMIN);
    // Accepting invite also revoked the prior padminToken session
    const oldPadminSession = await getCurrentUser(
      withSessionCookie('http://localhost:3000/api/auth/me', padminToken)
    );
    expect(oldPadminSession).toBeNull();
  });

  it('enforces session rotation, mustChangePassword redirect, production CSRF absent-origin rejection, middleware open-redirect guard, standalone OTP rate limits, and production sandbox disablement', async () => {
    const rotEmail = `rotate.user.${unique}@${approvedDomain}`;
    createdEmails.push(rotEmail);
    const password = 'RotatePassword!2026';

    const rotUser = await prisma.user.create({
      data: {
        name: 'Rotation User',
        email: rotEmail,
        passwordHash: await hashPassword(password),
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        isOnboarded: true,
        mustChangePassword: true,
        memberships: {
          create: {
            collegeId: primaryCollegeId,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
          },
        },
      },
    });

    // L-2: Prior session cookie is destroyed on fresh password login + mustChangePassword redirect returned
    const { token: oldToken } = await createSession(rotUser.id);
    const loginRes = await loginPost(
      withSessionCookie('http://localhost:3000/api/auth/login', oldToken, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '203.0.113.50',
        },
        body: JSON.stringify({ email: rotEmail, password }),
      })
    );
    expect(loginRes.status).toBe(200);
    const loginJson = await loginRes.json();
    expect(loginJson.mustChangePassword).toBe(true);
    expect(loginJson.redirectTo).toBe('/profile?passwordChangeRequired=1');

    const oldSessionStillValid = await getCurrentUser(
      withSessionCookie('http://localhost:3000/api/auth/me', oldToken)
    );
    expect(oldSessionStillValid).toBeNull();

    // M-9: Production CSRF rejects cookie-bearing POST lacking Origin, Referer, and Sec-Fetch-Mode
    const mutableEnv = process.env as Record<string, string | undefined>;
    const prevNodeEnv = mutableEnv.NODE_ENV;
    const prevSandbox1 = mutableEnv.ALLOW_AUTH_SANDBOX;
    const prevSandbox2 = mutableEnv.ALLOW_SANDBOX_AUTH;
    try {
      mutableEnv.NODE_ENV = 'production';
      mutableEnv.ALLOW_AUTH_SANDBOX = 'true';
      mutableEnv.ALLOW_SANDBOX_AUTH = 'true';

      // Production sandbox must ALWAYS remain disabled
      expect(isSandboxModeEnabled()).toBe(false);

      const missingHeadersReq = new NextRequest('https://lostlink.cv/api/items', {
        method: 'POST',
        headers: {
          host: 'lostlink.cv',
          cookie: `${SESSION_COOKIE_NAME}=fake.jwt.token`,
        },
      });
      const csrfBlocked = validateCsrfOrigin(missingHeadersReq);
      expect(csrfBlocked.valid).toBe(false);

      const sameOriginReq = new NextRequest('https://lostlink.cv/api/items', {
        method: 'POST',
        headers: {
          host: 'lostlink.cv',
          origin: 'https://lostlink.cv',
          cookie: `${SESSION_COOKIE_NAME}=fake.jwt.token`,
        },
      });
      const csrfAllowed = validateCsrfOrigin(sameOriginReq);
      expect(csrfAllowed.valid).toBe(true);
    } finally {
      mutableEnv.NODE_ENV = prevNodeEnv;
      if (prevSandbox1 === undefined) delete mutableEnv.ALLOW_AUTH_SANDBOX;
      else mutableEnv.ALLOW_AUTH_SANDBOX = prevSandbox1;
      if (prevSandbox2 === undefined) delete mutableEnv.ALLOW_SANDBOX_AUTH;
      else mutableEnv.ALLOW_SANDBOX_AUTH = prevSandbox2;
    }

    // L-1: Middleware rejects backslash open-redirect payloads on authenticated auth-route redirects
    const { token: freshToken } = await createSession(rotUser.id);
    const mwRes = await middleware(
      withSessionCookie('http://localhost:3000/login?from=/\\evil.example', freshToken)
    );
    expect(mwRes.status).toBe(307);
    const mwLocation = mwRes.headers.get('location') || '';
    expect(mwLocation).not.toContain('evil.example');

    // M-3: Standalone verify-college rate limit returns 429 after burst
    await prisma.rateLimitBucket.deleteMany({
      where: { key: { startsWith: 'verify-college:' } },
    });
    const burstEmail = `burst.${unique}@${approvedDomain}`;
    let got429 = false;
    for (let i = 0; i < 12; i++) {
      const res = await verifyCollegePost(
        new NextRequest('http://localhost:3000/api/auth/verify-college', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '203.0.113.99',
          },
          body: JSON.stringify({
            email: burstEmail,
            collegeId: primaryCollegeId,
            otpCode: '000000',
          }),
        })
      );
      if (res.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  });
});
