import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/auth/password';
import { createSession } from '@/lib/auth/session';
import { encryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { generateMfaSecret, generateTotp } from '@/lib/auth/mfa';
import { SUDO_COOKIE_NAME } from '@/lib/auth/reauth';
import { invalidatePlatformSettingsCache } from '@/lib/config/platformSettings';
import { claimService } from '@/server/services/claim.service';
import {
  CollegeStatus,
  DomainStatus,
  ItemReportType,
  ItemStatus,
  MembershipStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';

// College Admin API routes
import { GET as getCollegeOverview } from '@/app/api/college-admin/overview/route';
import { GET as getCollegeStudents } from '@/app/api/college-admin/students/route';
import { PATCH as patchCollegeStudent } from '@/app/api/college-admin/students/[id]/route';
import {
  GET as getCollegeCampuses,
  POST as postCollegeCampus,
} from '@/app/api/college-admin/campuses/route';
import { PATCH as patchCollegeCampus } from '@/app/api/college-admin/campuses/[id]/route';
import { POST as postCollegeLocation } from '@/app/api/college-admin/locations/route';
import {
  PATCH as patchCollegeLocation,
  DELETE as deleteCollegeLocation,
} from '@/app/api/college-admin/locations/[id]/route';
import {
  GET as getCollegeDomains,
  POST as postCollegeDomain,
} from '@/app/api/college-admin/domains/route';
import {
  GET as getCollegeReports,
  PATCH as patchCollegeReport,
} from '@/app/api/college-admin/reports/route';
import { GET as getCollegeClaims } from '@/app/api/college-admin/claims/route';
import {
  GET as getCollegeClaimById,
  PATCH as patchCollegeClaimById,
} from '@/app/api/college-admin/claims/[id]/route';
import {
  GET as getCollegeModeration,
  PATCH as patchCollegeModeration,
} from '@/app/api/college-admin/moderation/route';
import { GET as getCollegeAuditLogs } from '@/app/api/college-admin/audit-logs/route';
import {
  GET as getCollegeSettings,
  PATCH as patchCollegeSettings,
} from '@/app/api/college-admin/settings/route';

// Platform Admin API routes
import { GET as getPlatformOverview } from '@/app/api/platform-admin/overview/route';
import {
  GET as getPlatformColleges,
  POST as postPlatformCollege,
} from '@/app/api/platform-admin/colleges/route';
import { PATCH as patchPlatformCollege } from '@/app/api/platform-admin/colleges/[id]/route';
import { POST as suspendPlatformCollege } from '@/app/api/platform-admin/colleges/[id]/suspend/route';
import { POST as reactivatePlatformCollege } from '@/app/api/platform-admin/colleges/[id]/reactivate/route';
import { POST as inviteCollegeAdmin } from '@/app/api/platform-admin/colleges/[id]/invite-admin/route';
import {
  GET as getPlatformInvitations,
  DELETE as deletePlatformInvitation,
} from '@/app/api/platform-admin/invitations/route';
import { GET as getPlatformUsers } from '@/app/api/platform-admin/users/route';
import {
  GET as getPlatformSettings,
  PATCH as patchPlatformSettings,
} from '@/app/api/platform-admin/settings/route';
import { POST as postApplication } from '@/app/api/platform-admin/applications/route';

// Legacy retained membership route, Auth, Reauth, Handover, Public Config & Student write routes
import { PATCH as patchLegacyMembership } from '@/app/api/admin/memberships/[id]/route';
import {
  GET as getReauth,
  POST as postReauth,
} from '@/app/api/auth/reauthenticate/route';
import { POST as postSendOtp } from '@/app/api/auth/send-otp/route';
import { POST as postLoginOtp } from '@/app/api/auth/login-otp/route';
import { POST as postHandoverConfirm } from '@/app/api/college-admin/handover/route';
import { GET as getPublicConfig } from '@/app/api/config/public/route';
import { POST as postItem } from '@/app/api/items/route';
import { POST as postClaim } from '@/app/api/claims/route';
import { POST as postConversation } from '@/app/api/conversations/route';

function makeReq(
  url: string,
  options: {
    method?: string;
    token?: string;
    sudoCookie?: string;
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): NextRequest {
  const cookies: string[] = [];
  if (options.token) cookies.push(`lostlink_session=${options.token}`);
  if (options.sudoCookie) cookies.push(`${SUDO_COOKIE_NAME}=${options.sudoCookie}`);

  const headers: Record<string, string> = {
    ...(options.headers || {}),
  };
  if (cookies.length > 0) headers.cookie = cookies.join('; ');
  if (options.body !== undefined) headers['content-type'] = 'application/json';

  return new NextRequest(url, {
    method: options.method || 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
}

function extractSudoCookie(res: Response): string | undefined {
  const raw = res.headers.get('set-cookie') || '';
  const match = raw.match(new RegExp(`${SUDO_COOKIE_NAME}=([^;]+)`));
  return match?.[1];
}

describe('Phase 08 — University & Platform Admin Portals, Membership-Scoped RBAC & Sudo Security', () => {
  const suffix = `p08-${Date.now()}`;
  const adminPassword = 'AdminStrongPassword!2026';

  let collegeAId: string;
  let collegeBId: string;
  let campusAId: string;
  let campusBId: string;
  let locationAId: string;
  let locationBId: string;

  let platformAdminId: string;
  let platformAdminToken: string;
  let platformMfaSecret: string;

  let dualRoleUserId: string; // COLLEGE_ADMIN on College A, STUDENT on College B (C-2!)
  let dualRoleToken: string;

  let moderatorAId: string; // COLLEGE_MODERATOR on College A (M-1!)
  let moderatorAToken: string;

  let securityAId: string; // CAMPUS_SECURITY on College A (A-4!)
  let securityAToken: string;

  let studentAId: string;
  let studentAMembershipId: string;
  let studentAToken: string;

  let studentBId: string;
  let studentBMembershipId: string;

  let pendingStudentAId: string;
  let pendingStudentAMembershipId: string;

  let moderatorAMembershipId: string;

  let foundItemAId: string;
  let foundItemBId: string;
  let claimAId: string;
  let claimAHandoverOtp: string;
  let messageReportAId: string;

  beforeAll(async () => {
    const pwHash = await hashPassword(adminPassword);
    platformMfaSecret = generateMfaSecret();

    const collegeA = await prisma.college.create({
      data: {
        name: `IILM Phase 08 Alpha ${suffix}`,
        shortName: `P08A-${suffix.slice(-4)}`,
        slug: `p08-alpha-${suffix}`,
        emailDomains: [`alpha-${suffix}.edu`],
        city: 'Greater Noida',
        state: 'Uttar Pradesh',
        status: CollegeStatus.ACTIVE,
        domainVerificationStatus: 'VERIFIED',
      },
    });
    collegeAId = collegeA.id;

    await prisma.collegeEmailDomain.create({
      data: {
        collegeId: collegeAId,
        domain: `alpha-${suffix}.edu`,
        verificationStatus: DomainStatus.VERIFIED,
      },
    });

    const collegeB = await prisma.college.create({
      data: {
        name: `Beta University ${suffix}`,
        shortName: `P08B-${suffix.slice(-4)}`,
        slug: `p08-beta-${suffix}`,
        emailDomains: [`beta-${suffix}.edu`],
        city: 'Noida',
        state: 'Uttar Pradesh',
        status: CollegeStatus.ACTIVE,
        domainVerificationStatus: 'VERIFIED',
      },
    });
    collegeBId = collegeB.id;

    const campusA = await prisma.campus.create({
      data: {
        collegeId: collegeAId,
        name: 'Greater Noida Main Campus',
        code: `GNA-${suffix.slice(-4)}`,
        addressLabel: 'Knowledge Park II',
        lostFoundDeskRoom: 'Security Desk Gate 1',
      },
    });
    campusAId = campusA.id;

    const campusB = await prisma.campus.create({
      data: {
        collegeId: collegeBId,
        name: 'Beta Campus',
        code: `GNB-${suffix.slice(-4)}`,
        addressLabel: 'Sector 62',
        lostFoundDeskRoom: 'Beta Reception',
      },
    });
    campusBId = campusB.id;

    const locA = await prisma.campusLocation.create({
      data: {
        campusId: campusAId,
        name: 'Central Library',
        building: 'Library Block',
        locationType: 'library',
        active: true,
      },
    });
    locationAId = locA.id;

    const locB = await prisma.campusLocation.create({
      data: {
        campusId: campusBId,
        name: 'Beta Hall',
        building: 'Academic Block B',
        locationType: 'academic_building',
        active: true,
      },
    });
    locationBId = locB.id;

    // Platform Admin with MFA enabled
    const platformAdmin = await prisma.user.create({
      data: {
        name: 'Platform Admin P08',
        email: `plat-${suffix}@lostlink.cv`,
        passwordHash: pwHash,
        role: UserRole.PLATFORM_ADMIN,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        mfaEnabled: true,
        mfaSecret: encryptEvidence({ secret: platformMfaSecret }),
      },
    });
    platformAdminId = platformAdmin.id;
    const platSess = await createSession(platformAdminId);
    platformAdminToken = platSess.token;

    // Dual-college user: COLLEGE_ADMIN at College A, STUDENT at College B (tests C-2!)
    const dualUser = await prisma.user.create({
      data: {
        name: 'Dual Scope Admin',
        email: `dual-${suffix}@alpha-${suffix}.edu`,
        passwordHash: pwHash,
        role: UserRole.COLLEGE_ADMIN,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        mfaEnabled: false,
      },
    });
    dualRoleUserId = dualUser.id;
    await prisma.collegeMembership.createMany({
      data: [
        {
          userId: dualRoleUserId,
          collegeId: collegeAId,
          role: UserRole.COLLEGE_ADMIN,
          status: MembershipStatus.VERIFIED,
        },
        {
          userId: dualRoleUserId,
          collegeId: collegeBId,
          role: UserRole.STUDENT,
          status: MembershipStatus.VERIFIED,
        },
      ],
    });
    const dualSess = await createSession(dualRoleUserId);
    dualRoleToken = dualSess.token;

    // College Moderator at College A (tests M-1!)
    const modA = await prisma.user.create({
      data: {
        name: 'Campus Moderator A',
        email: `mod-${suffix}@alpha-${suffix}.edu`,
        passwordHash: pwHash,
        role: UserRole.COLLEGE_MODERATOR,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
      },
    });
    moderatorAId = modA.id;
    const modMembership = await prisma.collegeMembership.create({
      data: {
        userId: moderatorAId,
        collegeId: collegeAId,
        role: UserRole.COLLEGE_MODERATOR,
        status: MembershipStatus.VERIFIED,
      },
    });
    moderatorAMembershipId = modMembership.id;
    moderatorAToken = (await createSession(moderatorAId)).token;

    // Campus Security at College A (tests A-4! Note global role = STUDENT, membership role = CAMPUS_SECURITY!)
    const secA = await prisma.user.create({
      data: {
        name: 'Security Officer A',
        email: `sec-${suffix}@alpha-${suffix}.edu`,
        passwordHash: pwHash,
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
      },
    });
    securityAId = secA.id;
    await prisma.collegeMembership.create({
      data: {
        userId: securityAId,
        collegeId: collegeAId,
        role: UserRole.CAMPUS_SECURITY,
        status: MembershipStatus.VERIFIED,
      },
    });
    securityAToken = (await createSession(securityAId)).token;

    // Students in College A & B
    const stuA = await prisma.user.create({
      data: {
        name: 'Student Alpha',
        email: `stua-${suffix}@alpha-${suffix}.edu`,
        passwordHash: pwHash,
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
      },
    });
    studentAId = stuA.id;
    const stuAMem = await prisma.collegeMembership.create({
      data: {
        userId: studentAId,
        collegeId: collegeAId,
        role: UserRole.STUDENT,
        status: MembershipStatus.VERIFIED,
      },
    });
    studentAMembershipId = stuAMem.id;
    studentAToken = (await createSession(studentAId)).token;

    const pendingStuA = await prisma.user.create({
      data: {
        name: 'Pending Student Alpha',
        email: `pend-${suffix}@gmail.com`,
        passwordHash: pwHash,
        role: UserRole.STUDENT,
        status: UserStatus.PENDING,
        emailVerified: new Date(),
      },
    });
    pendingStudentAId = pendingStuA.id;
    const pendMem = await prisma.collegeMembership.create({
      data: {
        userId: pendingStudentAId,
        collegeId: collegeAId,
        role: UserRole.STUDENT,
        status: MembershipStatus.PENDING,
        verificationMethod: 'ADMIN_REVIEW',
      },
    });
    pendingStudentAMembershipId = pendMem.id;

    const stuB = await prisma.user.create({
      data: {
        name: 'Student Beta',
        email: `stub-${suffix}@beta-${suffix}.edu`,
        passwordHash: pwHash,
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
      },
    });
    studentBId = stuB.id;
    const stuBMem = await prisma.collegeMembership.create({
      data: {
        userId: studentBId,
        collegeId: collegeBId,
        role: UserRole.STUDENT,
        status: MembershipStatus.VERIFIED,
      },
    });
    studentBMembershipId = stuBMem.id;

    // Items in College A & College B
    const itemA = await prisma.item.create({
      data: {
        reportNumber: `FND-P08A-${suffix.slice(-5)}`,
        type: ItemReportType.FOUND,
        name: 'Silver MacBook Charger 67W',
        category: 'electronics',
        description: 'Found near Central Library reading bay with braided cable',
        color: 'White',
        occurredAt: new Date(),
        collegeId: collegeAId,
        campusId: campusAId,
        locationId: locationAId,
        locationBuilding: 'Central Library',
        reporterId: moderatorAId,
        status: ItemStatus.OPEN,
      },
    });
    foundItemAId = itemA.id;

    const itemB = await prisma.item.create({
      data: {
        reportNumber: `FND-P08B-${suffix.slice(-5)}`,
        type: ItemReportType.FOUND,
        name: 'Beta Notebook Binder',
        category: 'books',
        description: 'Left in Beta Hall room 204',
        color: 'Blue',
        occurredAt: new Date(),
        collegeId: collegeBId,
        campusId: campusBId,
        locationId: locationBId,
        locationBuilding: 'Beta Hall',
        reporterId: studentBId,
        status: ItemStatus.OPEN,
      },
    });
    foundItemBId = itemB.id;

    // Submit claim on College A item with private ownership evidence
    const submittedClaim = await claimService.submitClaim(
      {
        id: studentAId,
        name: 'Student Alpha',
        email: `stua-${suffix}@alpha-${suffix}.edu`,
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        image: null,
        mfaEnabled: false,
        sessionId: 'seed-sess',
        sessionCreatedAt: new Date(),
        memberships: [
          {
            id: studentAMembershipId,
            collegeId: collegeAId,
            role: UserRole.STUDENT,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
            studentIdentifier: null,
            college: {
              id: collegeAId,
              name: collegeA.name,
              slug: collegeA.slug,
              logoUrl: null,
              city: collegeA.city,
              state: collegeA.state,
              status: CollegeStatus.ACTIVE,
              isArchived: false,
            },
          },
        ],
      },
      {
        itemId: foundItemAId,
        verificationNotes: 'Has a small green tape marker on the USB-C plug and serial #P08-SECRET',
        evidenceDetails: {
          distinguishingMarks: 'Sticker with initials SA underneath',
          serialLastFour: '7741',
        },
      }
    );
    claimAId = submittedClaim.id;

    // Flag item A and create a message report in College A
    await prisma.moderationAction.create({
      data: {
        actorId: studentAId,
        collegeId: collegeAId,
        targetType: 'ITEM',
        targetId: foundItemAId,
        action: 'FLAG',
        reason: 'Suspicious duplicate listing',
        metadata: JSON.stringify({ category: 'DUPLICATE' }),
      },
    });

    const convA = await prisma.conversation.create({
      data: {
        collegeId: collegeAId,
        itemId: foundItemAId,
        title: 'Charger Inquiry',
        participants: {
          create: [{ userId: studentAId }, { userId: moderatorAId }],
        },
      },
    });
    const msgA = await prisma.message.create({
      data: {
        conversationId: convA.id,
        senderId: studentAId,
        content: 'Please check suspicious message content for moderation test',
      },
    });
    const msgRep = await prisma.messageReport.create({
      data: {
        messageId: msgA.id,
        reporterId: moderatorAId,
        reason: 'SPAM',
        status: 'PENDING',
      },
    });
    messageReportAId = msgRep.id;
  });

  afterAll(async () => {
    // Reset platform settings so other suites remain unaffected
    await prisma.platformSetting.upsert({
      where: { key: 'maintenanceMode' },
      create: { key: 'maintenanceMode', value: 'false' },
      update: { value: 'false' },
    });
    await prisma.platformSetting.upsert({
      where: { key: 'defaultMatchThreshold' },
      create: { key: 'defaultMatchThreshold', value: '55' },
      update: { value: '55' },
    });
    invalidatePlatformSettingsCache();

    // Clean up only Phase 08 isolated test records
    const cIds = [collegeAId, collegeBId].filter(Boolean);
    const uIds = [
      platformAdminId,
      dualRoleUserId,
      moderatorAId,
      securityAId,
      studentAId,
      pendingStudentAId,
      studentBId,
    ].filter(Boolean);

    if (cIds.length > 0 || uIds.length > 0) {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            ...(cIds.length > 0 ? [{ collegeId: { in: cIds } }] : []),
            ...(uIds.length > 0 ? [{ actorId: { in: uIds } }] : []),
          ],
        },
      });
    }
    if (cIds.length > 0) {
      await prisma.collegeAdminInvitation.deleteMany({
        where: { collegeId: { in: cIds } },
      });
      await prisma.college.deleteMany({
        where: { id: { in: cIds } },
      });
    }
    if (uIds.length > 0) {
      await prisma.user.deleteMany({
        where: { id: { in: uIds } },
      });
    }
  });

  // ---------------------------------------------------------------------------
  // 1. C-2: Membership-Scoped Roles & Cross-Tenant Isolation
  // ---------------------------------------------------------------------------
  describe('C-2: Membership-scoped roles and cross-tenant isolation', () => {
    it('allows dual-college user admin access on College A while rejecting College B and platform-admin', async () => {
      // Allowed on College A
      const ovA = await getCollegeOverview(
        makeReq(`http://localhost/api/college-admin/overview?collegeId=${collegeAId}`, {
          token: dualRoleToken,
        })
      );
      expect(ovA.status).toBe(200);
      const ovAJson = await ovA.json();
      expect(ovAJson.success).toBe(true);
      expect(ovAJson.college.id).toBe(collegeAId);
      expect(ovAJson.viewerInstitutionalRole).toBe(UserRole.COLLEGE_ADMIN);
      expect(ovAJson.analytics).toBeDefined();

      // Rejected on College B (where the exact same user is only a verified STUDENT!)
      const ovB = await getCollegeOverview(
        makeReq(`http://localhost/api/college-admin/overview?collegeId=${collegeBId}`, {
          token: dualRoleToken,
        })
      );
      expect(ovB.status).toBe(403);

      // Rejected mutating College B's student membership
      const mutStuB = await patchCollegeStudent(
        makeReq(`http://localhost/api/college-admin/students/${studentBMembershipId}`, {
          method: 'PATCH',
          token: dualRoleToken,
          body: { status: 'SUSPENDED' },
        }),
        { params: Promise.resolve({ id: studentBMembershipId }) }
      );
      expect(mutStuB.status).toBe(403);

      // Rejected mutating College B's item report
      const mutRepB = await patchCollegeReport(
        makeReq(`http://localhost/api/college-admin/reports`, {
          method: 'PATCH',
          token: dualRoleToken,
          body: { reportId: foundItemBId, isArchived: true },
        })
      );
      expect(mutRepB.status).toBe(403);

      // Rejected updating College B's settings
      const mutSetB = await patchCollegeSettings(
        makeReq(`http://localhost/api/college-admin/settings`, {
          method: 'PATCH',
          token: dualRoleToken,
          body: { collegeId: collegeBId, contactEmail: 'hijack@beta.edu' },
        })
      );
      expect(mutSetB.status).toBe(403);

      // Rejected from Platform Admin endpoints
      const platOv = await getPlatformOverview(
        makeReq('http://localhost/api/platform-admin/overview', { token: dualRoleToken })
      );
      expect(platOv.status).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  // 2. M-1: Moderator vs Strict College Admin Boundaries
  // ---------------------------------------------------------------------------
  describe('M-1: Strict COLLEGE_ADMIN vs COLLEGE_MODERATOR boundaries', () => {
    it('allows COLLEGE_MODERATOR to verify a student membership but blocks staff/campus/domain/settings mutations', async () => {
      // Moderator CAN approve a pending STUDENT membership
      const approveStu = await patchCollegeStudent(
        makeReq(`http://localhost/api/college-admin/students/${pendingStudentAMembershipId}`, {
          method: 'PATCH',
          token: moderatorAToken,
          body: { status: 'VERIFIED' },
        }),
        { params: Promise.resolve({ id: pendingStudentAMembershipId }) }
      );
      expect(approveStu.status).toBe(200);

      // Moderator CANNOT promote a student to CAMPUS_SECURITY or COLLEGE_MODERATOR
      const promoteRes = await patchCollegeStudent(
        makeReq(`http://localhost/api/college-admin/students/${studentAMembershipId}`, {
          method: 'PATCH',
          token: moderatorAToken,
          body: { role: 'CAMPUS_SECURITY' },
        }),
        { params: Promise.resolve({ id: studentAMembershipId }) }
      );
      expect(promoteRes.status).toBe(403);

      // Moderator CANNOT suspend a COLLEGE_ADMIN or staff member via legacy /api/admin/memberships/[id]
      const adminMem = await prisma.collegeMembership.findFirstOrThrow({
        where: { userId: dualRoleUserId, collegeId: collegeAId },
      });
      const legacyAttack = await patchLegacyMembership(
        makeReq(`http://localhost/api/admin/memberships/${adminMem.id}`, {
          method: 'PATCH',
          token: moderatorAToken,
          body: { status: 'SUSPENDED' },
        }),
        { params: Promise.resolve({ id: adminMem.id }) }
      );
      expect(legacyAttack.status).toBe(403);

      // Moderator CANNOT create campuses or locations
      const campusCreate = await postCollegeCampus(
        makeReq('http://localhost/api/college-admin/campuses', {
          method: 'POST',
          token: moderatorAToken,
          body: { name: 'Unauthorized Block', code: 'UNAUTH', addressLabel: 'Block X' },
        })
      );
      expect(campusCreate.status).toBe(403);

      const locCreate = await postCollegeLocation(
        makeReq('http://localhost/api/college-admin/locations', {
          method: 'POST',
          token: moderatorAToken,
          body: {
            campusId: campusAId,
            name: 'Rogue Desk',
            building: 'Block X',
            locationType: 'security_desk',
          },
        })
      );
      expect(locCreate.status).toBe(403);

      // Moderator CANNOT submit candidate domains
      const domSubmit = await postCollegeDomain(
        makeReq('http://localhost/api/college-admin/domains', {
          method: 'POST',
          token: moderatorAToken,
          body: {
            domain: `rogue-${suffix}.edu`,
            verificationSource: 'Unauthorized moderator submission',
          },
        })
      );
      expect(domSubmit.status).toBe(403);

      // Moderator CANNOT modify college settings
      const settingsMut = await patchCollegeSettings(
        makeReq('http://localhost/api/college-admin/settings', {
          method: 'PATCH',
          token: moderatorAToken,
          body: { contactEmail: 'mod-hijack@alpha.edu' },
        })
      );
      expect(settingsMut.status).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  // 3. A-4: Campus Security Operations & Least-Privilege Evidence Redaction
  // ---------------------------------------------------------------------------
  describe('A-4: CAMPUS_SECURITY custody operations and evidence redaction', () => {
    it('permits custody intake & handover while redacting private proof/OTP and blocking admin modules', async () => {
      // Allowed on overview (tailored custody stats)
      const ovSec = await getCollegeOverview(
        makeReq('http://localhost/api/college-admin/overview', { token: securityAToken })
      );
      expect(ovSec.status).toBe(200);
      const ovSecJson = await ovSec.json();
      expect(ovSecJson.viewerInstitutionalRole).toBe(UserRole.CAMPUS_SECURITY);
      expect(ovSecJson.analytics).toBeNull();
      expect(ovSecJson.quotas).toBeNull();

      // Allowed to log physical custody intake on College A report
      const custodyPatch = await patchCollegeReport(
        makeReq('http://localhost/api/college-admin/reports', {
          method: 'PATCH',
          token: securityAToken,
          body: {
            reportId: foundItemAId,
            custodyStatus: 'DEPOSITED_SECURITY_DESK',
            depositedWithOffice: true,
            officeLocationNotes: 'Gate 1 Locker #12',
          },
        })
      );
      expect(custodyPatch.status).toBe(200);

      // Rejected from hiding/archiving a report
      const hideAttempt = await patchCollegeReport(
        makeReq('http://localhost/api/college-admin/reports', {
          method: 'PATCH',
          token: securityAToken,
          body: { reportId: foundItemAId, isArchived: true },
        })
      );
      expect(hideAttempt.status).toBe(403);

      // Rejected from approving claims, viewing students, audit logs, or settings
      const approveClaimSec = await patchCollegeClaimById(
        makeReq(`http://localhost/api/college-admin/claims/${claimAId}`, {
          method: 'PATCH',
          token: securityAToken,
          body: { status: 'APPROVED' },
        }),
        { params: Promise.resolve({ id: claimAId }) }
      );
      expect(approveClaimSec.status).toBe(403);

      const studentsSec = await getCollegeStudents(
        makeReq('http://localhost/api/college-admin/students', { token: securityAToken })
      );
      expect(studentsSec.status).toBe(403);

      const auditSec = await getCollegeAuditLogs(
        makeReq('http://localhost/api/college-admin/audit-logs', { token: securityAToken })
      );
      expect(auditSec.status).toBe(403);

      const settingsSec = await getCollegeSettings(
        makeReq('http://localhost/api/college-admin/settings', { token: securityAToken })
      );
      expect(settingsSec.status).toBe(403);

      // College Admin requests evidence, then approves claim -> generates 6-digit handover OTP
      const reqEvRes = await patchCollegeClaimById(
        makeReq(`http://localhost/api/college-admin/claims/${claimAId}`, {
          method: 'PATCH',
          token: dualRoleToken,
          body: {
            action: 'REQUEST_EVIDENCE',
            notes: 'Please confirm serial digits.',
          },
        }),
        { params: Promise.resolve({ id: claimAId }) }
      );
      expect(reqEvRes.status).toBe(200);

      const approveClaimAdmin = await patchCollegeClaimById(
        makeReq(`http://localhost/api/college-admin/claims/${claimAId}`, {
          method: 'PATCH',
          token: dualRoleToken,
          body: {
            status: 'APPROVED',
            handoverLocation: 'Security Desk Gate 1',
          },
        }),
        { params: Promise.resolve({ id: claimAId }) }
      );
      expect(approveClaimAdmin.status).toBe(200);

      // COLLEGE_ADMIN inspecting claim sees proof and handoverCode
      const adminClaimView = await getCollegeClaimById(
        makeReq(`http://localhost/api/college-admin/claims/${claimAId}`, {
          token: dualRoleToken,
        }),
        { params: Promise.resolve({ id: claimAId }) }
      );
      expect(adminClaimView.status).toBe(200);
      const adminClaimJson = await adminClaimView.json();
      expect(adminClaimJson.claim.handoverCode).toMatch(/^\d{6}$/);
      expect(adminClaimJson.claim.evidence).toBeTruthy();
      expect(adminClaimJson.claim.additionalProofNotes).toContain('P08-SECRET');
      claimAHandoverOtp = adminClaimJson.claim.handoverCode;

      // CAMPUS_SECURITY inspecting the exact same claim gets REDACTED evidence & null handoverCode
      const secClaimList = await getCollegeClaims(
        makeReq('http://localhost/api/college-admin/claims', { token: securityAToken })
      );
      expect(secClaimList.status).toBe(200);
      const secListJson = await secClaimList.json();
      const listed = secListJson.claims.find((c: { id: string }) => c.id === claimAId);
      expect(listed).toBeDefined();
      expect(listed.additionalProofNotes).toBeNull();

      const secClaimDetail = await getCollegeClaimById(
        makeReq(`http://localhost/api/college-admin/claims/${claimAId}`, {
          token: securityAToken,
        }),
        { params: Promise.resolve({ id: claimAId }) }
      );
      expect(secClaimDetail.status).toBe(200);
      const secDetailJson = await secClaimDetail.json();
      expect(secDetailJson.claim.evidence).toBeNull();
      expect(secDetailJson.claim.additionalProofNotes).toBeNull();
      expect(secDetailJson.claim.handoverCode).toBeNull();

      // CAMPUS_SECURITY CAN complete physical handover when student presents the 6-digit code
      const handoverRes = await postHandoverConfirm(
        makeReq('http://localhost/api/college-admin/handover', {
          method: 'POST',
          token: securityAToken,
          body: { claimId: claimAId, code: claimAHandoverOtp },
        })
      );
      expect(handoverRes.status).toBe(200);
    });
  });

  // ---------------------------------------------------------------------------
  // 4. Student-Auth Isolation for Staff Membership Roles
  // ---------------------------------------------------------------------------
  describe('Student authentication isolation', () => {
    it('rejects passwordless student OTP login for any account holding a staff membership role', async () => {
      // securityAId has User.role = STUDENT, but CollegeMembership.role = CAMPUS_SECURITY!
      const sendRes = await postSendOtp(
        makeReq('http://localhost/api/auth/send-otp', {
          method: 'POST',
          body: { email: `sec-${suffix}@alpha-${suffix}.edu` },
        })
      );
      expect(sendRes.status).toBe(403);

      const loginRes = await postLoginOtp(
        makeReq('http://localhost/api/auth/login-otp', {
          method: 'POST',
          body: {
            email: `sec-${suffix}@alpha-${suffix}.edu`,
            otp: '123456',
          },
        })
      );
      expect(loginRes.status).toBe(403);
    });
  });

  // ---------------------------------------------------------------------------
  // 5. H-4 MFA Enforcement & Step-Up Sudo Reauthentication
  // ---------------------------------------------------------------------------
  describe('H-4 MFA & Step-up Sudo Mode reauthentication', () => {
    it('enforces MFA in production mode for membership-scoped COLLEGE_ADMIN', async () => {
      const prevEnv = process.env.NODE_ENV;
      const prevAllow = process.env.ALLOW_ADMIN_WITHOUT_MFA;
      (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
      delete process.env.ALLOW_ADMIN_WITHOUT_MFA;

      try {
        // dualRoleUserId has mfaEnabled = false -> must be blocked in production
        const blockedRes = await getCollegeOverview(
          makeReq(`http://localhost/api/college-admin/overview?collegeId=${collegeAId}`, {
            token: dualRoleToken,
          })
        );
        expect(blockedRes.status).toBe(403);
        const body = await blockedRes.json();
        expect(body.error).toMatch(/Multi-factor authentication/i);

        // platformAdminId has mfaEnabled = true -> must succeed in production
        const allowedRes = await getPlatformOverview(
          makeReq('http://localhost/api/platform-admin/overview', { token: platformAdminToken })
        );
        expect(allowedRes.status).toBe(200);
      } finally {
        (process.env as Record<string, string | undefined>).NODE_ENV = prevEnv;
        if (prevAllow !== undefined) process.env.ALLOW_ADMIN_WITHOUT_MFA = prevAllow;
      }
    });

    it('requires step-up reauthentication (403 REAUTH_REQUIRED) on aged sessions and succeeds after password+TOTP verification', async () => {
      // Backdate both sessions by 20 minutes so the 10-minute fresh-login sudo window has expired
      const agedAt = new Date(Date.now() - 20 * 60 * 1000);
      await prisma.session.updateMany({
        where: { userId: { in: [platformAdminId, dualRoleUserId] } },
        data: { createdAt: agedAt },
      });

      try {
        // GET /api/auth/reauthenticate reports sudoActive: false
        const statusBefore = await getReauth(
          makeReq('http://localhost/api/auth/reauthenticate', { token: platformAdminToken })
        );
        expect(statusBefore.status).toBe(200);
        expect((await statusBefore.json()).sudoActive).toBe(false);

        // Aged session attempting to suspend College B -> 403 REAUTH_REQUIRED
        const suspendBlocked = await suspendPlatformCollege(
          makeReq(`http://localhost/api/platform-admin/colleges/${collegeBId}/suspend`, {
            method: 'POST',
            token: platformAdminToken,
          }),
          { params: Promise.resolve({ id: collegeBId }) }
        );
        expect(suspendBlocked.status).toBe(403);
        expect((await suspendBlocked.json()).code).toBe('REAUTH_REQUIRED');

        // Aged session attempting role promotion on College A -> 403 REAUTH_REQUIRED
        const roleBlocked = await patchCollegeStudent(
          makeReq(`http://localhost/api/college-admin/students/${studentAMembershipId}`, {
            method: 'PATCH',
            token: dualRoleToken,
            body: { role: 'CAMPUS_SECURITY' },
          }),
          { params: Promise.resolve({ id: studentAMembershipId }) }
        );
        expect(roleBlocked.status).toBe(403);
        expect((await roleBlocked.json()).code).toBe('REAUTH_REQUIRED');

        // Wrong password rejected (401)
        const badPw = await postReauth(
          makeReq('http://localhost/api/auth/reauthenticate', {
            method: 'POST',
            token: platformAdminToken,
            body: { currentPassword: 'WrongPassword123!' },
          })
        );
        expect(badPw.status).toBe(401);

        // Missing TOTP when MFA is enabled rejected (401 mfaRequired: true)
        const missingTotp = await postReauth(
          makeReq('http://localhost/api/auth/reauthenticate', {
            method: 'POST',
            token: platformAdminToken,
            body: { currentPassword: adminPassword },
          })
        );
        expect(missingTotp.status).toBe(401);
        expect((await missingTotp.json()).mfaRequired).toBe(true);

        // Valid password + valid TOTP succeeds and mints lostlink_sudo cookie
        const { code: validTotp } = generateTotp(platformMfaSecret);
        const reauthOk = await postReauth(
          makeReq('http://localhost/api/auth/reauthenticate', {
            method: 'POST',
            token: platformAdminToken,
            body: { currentPassword: adminPassword, totpCode: validTotp },
          })
        );
        expect(reauthOk.status).toBe(200);
        const sudoCookie = extractSudoCookie(reauthOk);
        expect(sudoCookie).toBeTruthy();

        // Audit log recorded ADMIN_REAUTHENTICATED
        const reauthAudit = await prisma.auditLog.findFirst({
          where: { actorId: platformAdminId, action: 'ADMIN_REAUTHENTICATED' },
          orderBy: { timestamp: 'desc' },
        });
        expect(reauthAudit).not.toBeNull();

        // Retrying college suspend WITH sudo cookie succeeds, then reactivate
        const suspendOk = await suspendPlatformCollege(
          makeReq(`http://localhost/api/platform-admin/colleges/${collegeBId}/suspend`, {
            method: 'POST',
            token: platformAdminToken,
            sudoCookie,
          }),
          { params: Promise.resolve({ id: collegeBId }) }
        );
        expect(suspendOk.status).toBe(200);

        const reactivateOk = await reactivatePlatformCollege(
          makeReq(`http://localhost/api/platform-admin/colleges/${collegeBId}/reactivate`, {
            method: 'POST',
            token: platformAdminToken,
            sudoCookie,
          }),
          { params: Promise.resolve({ id: collegeBId }) }
        );
        expect(reactivateOk.status).toBe(200);
      } finally {
        // Refresh sessions back to now for remaining tests
        await prisma.session.updateMany({
          where: { userId: { in: [platformAdminId, dualRoleUserId] } },
          data: { createdAt: new Date() },
        });
      }
    });
  });

  // ---------------------------------------------------------------------------
  // 6. M-6 URL Validation, A-8/L-3 Enum Validation, A-9 Threshold, L-2 Maintenance
  // ---------------------------------------------------------------------------
  describe('M-6 URL hygiene, A-8/L-3 enum validation, A-9 threshold & L-2 maintenance mode', () => {
    it('rejects javascript: and data: URLs across college settings, platform colleges, and applications', async () => {
      const badSettings = await patchCollegeSettings(
        makeReq('http://localhost/api/college-admin/settings', {
          method: 'PATCH',
          token: dualRoleToken,
          body: { website: 'javascript:alert(document.cookie)' },
        })
      );
      expect(badSettings.status).toBe(400);

      const badPatchCollege = await patchPlatformCollege(
        makeReq(`http://localhost/api/platform-admin/colleges/${collegeAId}`, {
          method: 'PATCH',
          token: platformAdminToken,
          body: { website: 'data:text/html,<script>alert(1)</script>' },
        }),
        { params: Promise.resolve({ id: collegeAId }) }
      );
      expect(badPatchCollege.status).toBe(400);

      const badCreateCollege = await postPlatformCollege(
        makeReq('http://localhost/api/platform-admin/colleges', {
          method: 'POST',
          token: platformAdminToken,
          body: {
            name: 'Malicious XSS Uni',
            slug: `xss-${suffix}`,
            emailDomains: [`xss-${suffix}.edu`],
            website: 'javascript:void(0)',
          },
        })
      );
      expect(badCreateCollege.status).toBe(400);

      const badApp = await postApplication(
        makeReq('http://localhost/api/platform-admin/applications', {
          method: 'POST',
          token: platformAdminToken,
          body: {
            collegeName: 'Bad URL College',
            city: 'Noida',
            state: 'UP',
            website: 'javascript:alert(1)',
            emailDomains: ['bad.edu'],
            applicantName: 'Tester',
            applicantEmail: 'tester@bad.edu',
          },
        })
      );
      expect([400, 403]).toContain(badApp.status);
    });

    it('rejects invalid UserStatus PENDING_VERIFICATION with 400 and returns _count.reportedItems (A-8 / L-3)', async () => {
      const badStatus = await getPlatformUsers(
        makeReq('http://localhost/api/platform-admin/users?status=PENDING_VERIFICATION', {
          token: platformAdminToken,
        })
      );
      expect(badStatus.status).toBe(400);

      const validStatus = await getPlatformUsers(
        makeReq(`http://localhost/api/platform-admin/users?status=ACTIVE&search=${encodeURIComponent(suffix)}`, {
          token: platformAdminToken,
        })
      );
      expect(validStatus.status).toBe(200);
      const json = await validStatus.json();
      expect(Array.isArray(json.users)).toBe(true);
      const foundMod = json.users.find((u: { id: string }) => u.id === moderatorAId);
      expect(foundMod).toBeDefined();
      expect(foundMod._count.reportedItems).toBeGreaterThanOrEqual(1);
    });

    it('validates integer 25-95% match threshold (A-9) and enforces maintenanceMode on student writes (L-2)', async () => {
      // Reject legacy 0.65 decimal scale
      const badThreshold = await patchPlatformSettings(
        makeReq('http://localhost/api/platform-admin/settings', {
          method: 'PATCH',
          token: platformAdminToken,
          body: { settings: { defaultMatchThreshold: '0.65' } },
        })
      );
      expect(badThreshold.status).toBe(400);

      // Accept valid integer percentage (62%) and enable maintenanceMode
      const saveOk = await patchPlatformSettings(
        makeReq('http://localhost/api/platform-admin/settings', {
          method: 'PATCH',
          token: platformAdminToken,
          body: {
            settings: {
              defaultMatchThreshold: '62',
              maintenanceMode: 'true',
              platformAnnouncement: 'Maintenance check in progress',
            },
          },
        })
      );
      expect(saveOk.status).toBe(200);

      const getSet = await getPlatformSettings(
        makeReq('http://localhost/api/platform-admin/settings', { token: platformAdminToken })
      );
      const getSetJson = await getSet.json();
      expect(getSetJson.settings.defaultMatchThreshold).toBe('62');
      expect(getSetJson.settings.maintenanceMode).toBe('true');

      // Public config exposes maintenanceMode and announcement
      const pubRes = await getPublicConfig();
      expect(pubRes.status).toBe(200);
      const pubJson = await pubRes.json();
      expect(pubJson.maintenanceMode).toBe(true);
      expect(pubJson.platformAnnouncement).toBe('Maintenance check in progress');

      // Student writes blocked with 503 MAINTENANCE_MODE
      const blockedItem = await postItem(
        makeReq('http://localhost/api/items', {
          method: 'POST',
          token: studentAToken,
          body: {
            type: 'LOST',
            name: 'Blocked Notebook',
            category: 'books',
            description: 'Should be blocked during maintenance',
          },
        })
      );
      expect(blockedItem.status).toBe(503);
      expect((await blockedItem.json()).code).toBe('MAINTENANCE_MODE');

      const blockedClaim = await postClaim(
        makeReq('http://localhost/api/claims', {
          method: 'POST',
          token: studentAToken,
          body: { itemId: foundItemAId, proofDescription: 'Blocked claim' },
        })
      );
      expect(blockedClaim.status).toBe(503);
      expect((await blockedClaim.json()).code).toBe('MAINTENANCE_MODE');

      const blockedConv = await postConversation(
        makeReq('http://localhost/api/conversations', {
          method: 'POST',
          token: studentAToken,
          body: { itemId: foundItemAId, initialMessage: 'Blocked chat' },
        })
      );
      expect(blockedConv.status).toBe(503);
      expect((await blockedConv.json()).code).toBe('MAINTENANCE_MODE');

      // Admin reads/writes continue working during maintenanceMode -> disable it cleanly
      const disableMaint = await patchPlatformSettings(
        makeReq('http://localhost/api/platform-admin/settings', {
          method: 'PATCH',
          token: platformAdminToken,
          body: {
            settings: {
              maintenanceMode: 'false',
              platformAnnouncement: '',
            },
          },
        })
      );
      expect(disableMaint.status).toBe(200);
    });
  });

  // ---------------------------------------------------------------------------
  // 7. A-16 Campus/Location CRUD, Candidate Domains, Unified Moderation & Invitations
  // ---------------------------------------------------------------------------
  describe('A-16 Campus/Location CRUD, Candidate Domains, Moderation & Staff Invitations', () => {
    it('persists campus & location CRUD, candidate domains, unified moderation, and invitation lifecycle', async () => {
      // 1. Campus create -> edit -> location create -> edit -> delete -> campus delete
      const createCampRes = await postCollegeCampus(
        makeReq('http://localhost/api/college-admin/campuses', {
          method: 'POST',
          token: dualRoleToken,
          body: {
            name: 'South Academic Wing',
            code: `SAW-${suffix.slice(-4)}`,
            addressLabel: 'Knowledge Park South',
            lostFoundDeskRoom: 'Reception Desk B',
          },
        })
      );
      expect(createCampRes.status).toBe(201);
      const newCampusId = (await createCampRes.json()).campus.id;

      const patchCampRes = await patchCollegeCampus(
        makeReq(`http://localhost/api/college-admin/campuses/${newCampusId}`, {
          method: 'PATCH',
          token: dualRoleToken,
          body: { operatingHours: '08:30 - 18:00 Mon-Sat' },
        }),
        { params: Promise.resolve({ id: newCampusId }) }
      );
      expect(patchCampRes.status).toBe(200);

      const createLocRes = await postCollegeLocation(
        makeReq('http://localhost/api/college-admin/locations', {
          method: 'POST',
          token: dualRoleToken,
          body: {
            campusId: newCampusId,
            name: 'Engineering Lab 2',
            building: 'South Wing',
            locationType: 'laboratory',
          },
        })
      );
      expect(createLocRes.status).toBe(201);
      const newLocId = (await createLocRes.json()).location.id;

      const patchLocRes = await patchCollegeLocation(
        makeReq(`http://localhost/api/college-admin/locations/${newLocId}`, {
          method: 'PATCH',
          token: dualRoleToken,
          body: { name: 'Engineering Lab 2B', active: false },
        }),
        { params: Promise.resolve({ id: newLocId }) }
      );
      expect(patchLocRes.status).toBe(200);

      const delLocRes = await deleteCollegeLocation(
        makeReq(`http://localhost/api/college-admin/locations/${newLocId}`, {
          method: 'DELETE',
          token: dualRoleToken,
        }),
        { params: Promise.resolve({ id: newLocId }) }
      );
      expect(delLocRes.status).toBe(200);

      const deactivateCampRes = await patchCollegeCampus(
        makeReq(`http://localhost/api/college-admin/campuses/${newCampusId}`, {
          method: 'PATCH',
          token: dualRoleToken,
          body: { status: 'INACTIVE' },
        }),
        { params: Promise.resolve({ id: newCampusId }) }
      );
      expect(deactivateCampRes.status).toBe(200);

      // Verify campus list still intact
      const listCampRes = await getCollegeCampuses(
        makeReq('http://localhost/api/college-admin/campuses', { token: dualRoleToken })
      );
      expect(listCampRes.status).toBe(200);

      // 2. Candidate domain submission (stored as PENDING_VERIFICATION, never auto-approved)
      const domPost = await postCollegeDomain(
        makeReq('http://localhost/api/college-admin/domains', {
          method: 'POST',
          token: dualRoleToken,
          body: {
            domain: `students.alpha-${suffix}.edu`,
            verificationSource: 'University IT registrar approval memo #2026-08',
          },
        })
      );
      expect(domPost.status).toBe(201);
      const domPostJson = await domPost.json();
      expect(domPostJson.domain.verificationStatus).toBe('PENDING_VERIFICATION');

      const domList = await getCollegeDomains(
        makeReq('http://localhost/api/college-admin/domains', { token: dualRoleToken })
      );
      expect(domList.status).toBe(200);
      expect((await domList.json()).domains.some((d: { domain: string }) => d.domain === `students.alpha-${suffix}.edu`)).toBe(true);

      // 3. Unified moderation queue (flagged item + reported message)
      const modGet = await getCollegeModeration(
        makeReq('http://localhost/api/college-admin/moderation?status=PENDING', {
          token: dualRoleToken,
        })
      );
      expect(modGet.status).toBe(200);
      const modJson = await modGet.json();
      expect(modJson.flaggedItems.some((f: { itemId: string }) => f.itemId === foundItemAId)).toBe(true);
      expect(modJson.reportedMessages.some((m: { id: string }) => m.id === messageReportAId)).toBe(true);

      const dismissFlag = await patchCollegeModeration(
        makeReq('http://localhost/api/college-admin/moderation', {
          method: 'PATCH',
          token: dualRoleToken,
          body: { action: 'DISMISS_ITEM_FLAG', targetId: foundItemAId },
        })
      );
      expect(dismissFlag.status).toBe(200);

      const resolveMsg = await patchCollegeModeration(
        makeReq('http://localhost/api/college-admin/moderation', {
          method: 'PATCH',
          token: dualRoleToken,
          body: { action: 'RESOLVE_MESSAGE_REPORT', targetId: messageReportAId },
        })
      );
      expect(resolveMsg.status).toBe(200);

      // 4. Platform admin staff invitations GET & DELETE (revocation)
      const inviteEmail = `new-officer-${suffix}@alpha-${suffix}.edu`;
      const inviteRes = await inviteCollegeAdmin(
        makeReq(`http://localhost/api/platform-admin/colleges/${collegeAId}/invite-admin`, {
          method: 'POST',
          token: platformAdminToken,
          body: { email: inviteEmail, name: 'New Campus Officer', role: 'CAMPUS_SECURITY' },
        }),
        { params: Promise.resolve({ id: collegeAId }) }
      );
      expect(inviteRes.status).toBe(200);

      const invListRes = await getPlatformInvitations(
        makeReq(`http://localhost/api/platform-admin/invitations?search=${encodeURIComponent(suffix)}`, {
          token: platformAdminToken,
        })
      );
      expect(invListRes.status).toBe(200);
      const invListJson = await invListRes.json();
      const createdInv = invListJson.invitations.find(
        (i: { email: string; status: string }) => i.email === inviteEmail && i.status === 'PENDING'
      );
      expect(createdInv).toBeDefined();
      expect(createdInv.tokenHash).toBeUndefined(); // Never leak token hashes!

      const revokeRes = await deletePlatformInvitation(
        makeReq(`http://localhost/api/platform-admin/invitations?id=${createdInv.id}`, {
          method: 'DELETE',
          token: platformAdminToken,
        })
      );
      expect(revokeRes.status).toBe(200);

      const dbInv = await prisma.collegeAdminInvitation.findUnique({ where: { id: createdInv.id } });
      expect(dbInv?.status).toBe('REVOKED');

      // Also verify Platform Colleges listing and college reports GET succeed cleanly
      const colList = await getPlatformColleges(
        makeReq(`http://localhost/api/platform-admin/colleges?search=${encodeURIComponent(suffix)}`, {
          token: platformAdminToken,
        })
      );
      expect(colList.status).toBe(200);
      const colReports = await getCollegeReports(
        makeReq('http://localhost/api/college-admin/reports', { token: dualRoleToken })
      );
      expect(colReports.status).toBe(200);
      expect(moderatorAMembershipId).toBeTruthy();
    });
  });
});
