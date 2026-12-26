import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { createSession } from '@/lib/auth/session';
import { uploadFile } from '@/lib/storage/objectStorage';
import {
  decryptEvidence,
  decryptHandoverCode,
  encryptEvidence,
  encryptHandoverCode,
} from '@/lib/crypto/evidenceEncryption';
import {
  evaluateItemMatch,
  triggerMatchingEngineForItem,
} from '@/lib/matching/matchEngine';
import { GET as getMatchesHandler } from '@/app/api/matches/route';
import { POST as dismissMatchHandler } from '@/app/api/matches/[id]/dismiss/route';
import { POST as restoreMatchHandler } from '@/app/api/matches/[id]/restore/route';
import { POST as recalculateMatchesHandler } from '@/app/api/matches/recalculate/route';
import { POST as platformMatchingHandler } from '@/app/api/platform-admin/matching/route';
import { POST as createClaimHandler } from '@/app/api/claims/route';
import {
  GET as getClaimByIdHandler,
  PATCH as patchClaimByIdHandler,
} from '@/app/api/claims/[id]/route';
import { POST as requestEvidenceHandler } from '@/app/api/claims/[id]/request-evidence/route';
import { POST as submitEvidenceHandler } from '@/app/api/claims/[id]/evidence/route';
import { POST as disputeClaimHandler } from '@/app/api/claims/[id]/dispute/route';
import { POST as cancelClaimHandler } from '@/app/api/claims/[id]/cancel/route';
import { GET as getPrivateUploadHandler } from '@/app/api/uploads/private/route';
import { POST as confirmHandoverHandler } from '@/app/api/handovers/[id]/confirm/route';
import { POST as regenerateHandoverHandler } from '@/app/api/handovers/[id]/regenerate/route';
import {
  GET as getCollegeAdminClaimHandler,
  PATCH as patchCollegeAdminClaimHandler,
} from '@/app/api/college-admin/claims/[id]/route';
import {
  GET as getPlatformAdminClaimsHandler,
  PATCH as patchPlatformAdminClaimsHandler,
} from '@/app/api/platform-admin/claims/route';
import {
  ClaimStatus,
  CollegeStatus,
  CustodyStatus,
  HandoverStatus,
  ItemReportType,
  ItemStatus,
  JobStatus,
  MembershipStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';

function makeAuthRequest(
  url: string,
  token: string,
  options: { method?: string; body?: unknown; ip?: string } = {}
): NextRequest {
  const headers: Record<string, string> = {
    cookie: `lostlink_session=${token}`,
    'x-forwarded-for': options.ip || '198.51.100.42',
  };
  let body: string | undefined;
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  return new NextRequest(url, {
    method: options.method || 'GET',
    headers,
    body,
  });
}

describe('Phase 06 — Core Recovery Workflow (Matching, Claims, Private Proof, Disputes & Handover)', () => {
  const unique = `p06-${Date.now().toString(36)}`;
  let collegeId = '';
  let campusId = '';

  let studentAId = ''; // Owner / Claimant
  let studentBId = ''; // Finder
  let studentCId = ''; // Unauthorized bystander
  let studentDId = ''; // Rival claimant
  let collegeAdminId = '';
  let platformAdminId = '';

  let studentAToken = '';
  let studentBToken = '';
  let studentCToken = '';
  let studentDToken = '';
  let collegeAdminToken = '';
  let platformAdminToken = '';

  let lostItemId = '';
  let foundItemId = '';
  let incompatibleFoundId = '';
  let prematureFoundId = '';
  let matchId = '';
  let primaryClaimId = '';
  let rivalClaimId = '';
  let privateProofKey = '';
  let privateProofUrl = '';
  let supplementalProofKey = '';
  let supplementalProofUrl = '';

  let disputeFoundItemId = '';
  let disputeClaimId = '';

  beforeAll(async () => {
    const college = await prisma.college.create({
      data: {
        name: `Phase 06 University ${unique}`,
        shortName: 'P06U',
        slug: `phase06-univ-${unique}`,
        emailDomains: [`${unique}.edu`],
        city: 'Greater Noida',
        state: 'Uttar Pradesh',
        country: 'India',
        status: CollegeStatus.ACTIVE,
        domainVerificationStatus: 'VERIFIED',
      },
    });
    collegeId = college.id;

    const campus = await prisma.campus.create({
      data: {
        collegeId,
        name: 'Greater Noida Campus',
        code: `GN${unique.slice(-4).toUpperCase()}`,
        addressLabel: 'Knowledge Park II, Greater Noida',
        lostFoundDeskRoom: 'Academic Block A — Security Desk',
        status: 'ACTIVE',
      },
    });
    campusId = campus.id;

    const createUserWithMembership = async (
      name: string,
      emailPrefix: string,
      role: UserRole
    ) => {
      const u = await prisma.user.create({
        data: {
          name,
          email: `${emailPrefix}.${unique}@${unique}.edu`,
          role,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          ...(role !== UserRole.PLATFORM_ADMIN
            ? {
                memberships: {
                  create: {
                    collegeId,
                    status: MembershipStatus.VERIFIED,
                    verificationMethod:
                      role === UserRole.STUDENT ? 'EMAIL_DOMAIN' : 'STAFF_APPOINTMENT',
                  },
                },
              }
            : {}),
        },
      });
      const session = await createSession(u.id);
      return { id: u.id, token: session.token };
    };

    const a = await createUserWithMembership('Aarav Owner', 'student-a', UserRole.STUDENT);
    const b = await createUserWithMembership('Bhavna Finder', 'student-b', UserRole.STUDENT);
    const c = await createUserWithMembership('Chetan Bystander', 'student-c', UserRole.STUDENT);
    const d = await createUserWithMembership('Divya Rival', 'student-d', UserRole.STUDENT);
    const ca = await createUserWithMembership('Campus Officer Verma', 'college-admin', UserRole.COLLEGE_ADMIN);
    const pa = await createUserWithMembership('Platform Ops', 'platform-admin', UserRole.PLATFORM_ADMIN);

    studentAId = a.id;
    studentAToken = a.token;
    studentBId = b.id;
    studentBToken = b.token;
    studentCId = c.id;
    studentCToken = c.token;
    studentDId = d.id;
    studentDToken = d.token;
    collegeAdminId = ca.id;
    collegeAdminToken = ca.token;
    platformAdminId = pa.id;
    platformAdminToken = pa.token;

    // Seed Lost report (Student A), matching Found report (Student B), incompatible-category Found report, and impossible-date Found report
    const lostOccurredAt = new Date('2026-11-10T10:00:00Z');
    const foundOccurredAt = new Date('2026-11-10T14:30:00Z');
    const prematureOccurredAt = new Date('2026-11-05T10:00:00Z'); // 5 days BEFORE lost!

    const lostItem = await prisma.item.create({
      data: {
        reportNumber: `LL-P06-${unique}`,
        reporterId: studentAId,
        collegeId,
        campusId,
        locationBuilding: 'Central Library',
        locationSpecifics: '2nd Floor Reading Room',
        type: ItemReportType.LOST,
        name: 'Apple AirPods Pro 2 Wireless Earbuds',
        category: 'earphones',
        brand: 'Apple',
        color: 'White',
        secondaryColor: 'Forest Green',
        description: 'White wireless earbuds in forest green silicone case left near study table.',
        occurredAt: lostOccurredAt,
        status: ItemStatus.OPEN,
        privateEvidence: {
          create: {
            encryptedEvidence: encryptEvidence({
              secretNote: 'TOP-SECRET-SERIAL-ZZ9988',
            }),
          },
        },
      },
    });
    lostItemId = lostItem.id;

    const foundItem = await prisma.item.create({
      data: {
        reportNumber: `FD-P06-${unique}`,
        reporterId: studentBId,
        collegeId,
        campusId,
        locationBuilding: 'Central Library',
        locationSpecifics: 'Quiet study desk 14',
        type: ItemReportType.FOUND,
        name: 'Apple AirPods Pro Wireless Earbuds',
        category: 'earphones',
        brand: 'Apple',
        color: 'White',
        secondaryColor: 'Green',
        description: 'Found white wireless earbuds inside green case near library study desk.',
        occurredAt: foundOccurredAt,
        status: ItemStatus.OPEN,
        custodyStatus: CustodyStatus.WITH_FINDER,
      },
    });
    foundItemId = foundItem.id;

    const incompatibleFound = await prisma.item.create({
      data: {
        reportNumber: `FD-P06-INCOMPAT-${unique}`,
        reporterId: studentBId,
        collegeId,
        campusId,
        locationBuilding: 'Central Library',
        type: ItemReportType.FOUND,
        name: 'Apple AirPods Bottle Edition',
        category: 'water_bottles',
        brand: 'Apple',
        color: 'White',
        description: 'White insulated bottle found in Central Library reading room.',
        occurredAt: foundOccurredAt,
        status: ItemStatus.OPEN,
      },
    });
    incompatibleFoundId = incompatibleFound.id;

    const prematureFound = await prisma.item.create({
      data: {
        reportNumber: `FD-P06-PREMATURE-${unique}`,
        reporterId: studentBId,
        collegeId,
        campusId,
        locationBuilding: 'Central Library',
        type: ItemReportType.FOUND,
        name: 'Apple AirPods Pro Wireless Earbuds',
        category: 'earphones',
        brand: 'Apple',
        color: 'White',
        description: 'White wireless earbuds in green case found days earlier.',
        occurredAt: prematureOccurredAt,
        status: ItemStatus.OPEN,
      },
    });
    prematureFoundId = prematureFound.id;

    // Upload 2 genuine private proof JPEGs (initial claim + supplemental evidence) owned by Student A
    const minimalJpeg = Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00,
      0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xd9,
    ]);
    const uploaded1 = await uploadFile({
      buffer: minimalJpeg,
      filename: 'receipt.jpg',
      contentType: 'image/jpeg',
      isPrivate: true,
      prefix: 'evidence',
      collegeId,
    });
    privateProofKey = uploaded1.key;
    privateProofUrl = uploaded1.url;

    await prisma.storedFile.create({
      data: {
        objectKey: privateProofKey,
        bucket: 'private-evidence',
        contentType: 'image/jpeg',
        fileSize: minimalJpeg.length,
        uploaderId: studentAId,
        collegeId,
        visibility: 'PRIVATE_EVIDENCE',
        status: 'UPLOADED',
      },
    });

    const uploaded2 = await uploadFile({
      buffer: minimalJpeg,
      filename: 'box-serial.jpg',
      contentType: 'image/jpeg',
      isPrivate: true,
      prefix: 'evidence',
      collegeId,
    });
    supplementalProofKey = uploaded2.key;
    supplementalProofUrl = uploaded2.url;

    await prisma.storedFile.create({
      data: {
        objectKey: supplementalProofKey,
        bucket: 'private-evidence',
        contentType: 'image/jpeg',
        fileSize: minimalJpeg.length,
        uploaderId: studentAId,
        collegeId,
        visibility: 'PRIVATE_EVIDENCE',
        status: 'UPLOADED',
      },
    });
  });

  afterAll(async () => {
    const userIds = [
      studentAId,
      studentBId,
      studentCId,
      studentDId,
      collegeAdminId,
      platformAdminId,
    ].filter(Boolean);
    if (privateProofKey || supplementalProofKey) {
      await prisma.storedFile
        .deleteMany({
          where: { objectKey: { in: [privateProofKey, supplementalProofKey].filter(Boolean) } },
        })
        .catch(() => {});
    }
    if (collegeId) {
      await prisma.matchingJob.deleteMany({ where: { collegeId } }).catch(() => {});
      await prisma.auditLog.deleteMany({ where: { collegeId } }).catch(() => {});
      await prisma.college.delete({ where: { id: collegeId } }).catch(() => {});
    }
    if (userIds.length > 0) {
      await prisma.session.deleteMany({ where: { userId: { in: userIds } } }).catch(() => {});
      await prisma.notification.deleteMany({ where: { userId: { in: userIds } } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: { in: userIds } } }).catch(() => {});
    }
  });

  it('1. Rejects incompatible categories & premature dates, prevents duplicates, and leaks zero private evidence', async () => {
    const [lostItem, foundItem, incompatibleFound, prematureFound] = await Promise.all([
      prisma.item.findUniqueOrThrow({ where: { id: lostItemId } }),
      prisma.item.findUniqueOrThrow({ where: { id: foundItemId } }),
      prisma.item.findUniqueOrThrow({ where: { id: incompatibleFoundId } }),
      prisma.item.findUniqueOrThrow({ where: { id: prematureFoundId } }),
    ]);

    const incompatEval = evaluateItemMatch(lostItem, incompatibleFound);
    expect(incompatEval.eligible).toBe(false);
    expect(incompatEval.breakdown.category.matched).toBe(false);

    const prematureEval = evaluateItemMatch(lostItem, prematureFound);
    expect(prematureEval.eligible).toBe(false);
    expect(prematureEval.breakdown.chronology.score).toBe(0);
    expect(prematureEval.breakdown.chronology.explanation).toContain('Chronological mismatch');

    // Trigger twice to confirm duplicate prevention (1 persisted Match row only)
    const count1 = await triggerMatchingEngineForItem(foundItem.id);
    const count2 = await triggerMatchingEngineForItem(foundItem.id);
    expect(count1).toBe(1);
    expect(count2).toBe(1);

    const allMatchesForLost = await prisma.match.findMany({
      where: { lostItemId },
    });
    expect(allMatchesForLost).toHaveLength(1);
    expect(allMatchesForLost[0].foundItemId).toBe(foundItemId);
    expect(allMatchesForLost[0].explanation).not.toContain('TOP-SECRET-SERIAL-ZZ9988');
    matchId = allMatchesForLost[0].id;
  });

  it('2. Supports match dismiss, preserves dismissed state during recalculation, and restores cleanly', async () => {
    const dismissRes = await dismissMatchHandler(
      makeAuthRequest(`http://localhost/api/matches/${matchId}/dismiss`, studentAToken, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: matchId }) }
    );
    expect(dismissRes.status).toBe(200);

    // Default GET /api/matches excludes dismissed matches
    const defaultListRes = await getMatchesHandler(
      makeAuthRequest(`http://localhost/api/matches?collegeId=${collegeId}`, studentAToken)
    );
    expect(defaultListRes.status).toBe(200);
    const defaultData = await defaultListRes.json();
    expect(defaultData.matches.find((m: any) => m.id === matchId)).toBeUndefined();

    // Recalculation must NOT resurrect dismissed match
    const recalcRes = await recalculateMatchesHandler(
      makeAuthRequest('http://localhost/api/matches/recalculate', studentAToken, {
        method: 'POST',
        body: { itemId: lostItemId },
      })
    );
    expect(recalcRes.status).toBe(200);
    const afterRecalc = await prisma.match.findUnique({ where: { id: matchId } });
    expect(afterRecalc?.status).toBe('DISMISSED');

    // ?includeDismissed=true exposes the dismissed match so UI can offer Restore
    const withDismissedRes = await getMatchesHandler(
      makeAuthRequest(
        `http://localhost/api/matches?collegeId=${collegeId}&includeDismissed=true`,
        studentAToken
      )
    );
    const withDismissedData = await withDismissedRes.json();
    const foundDismissed = withDismissedData.matches.find((m: any) => m.id === matchId);
    expect(foundDismissed).toBeDefined();
    expect(foundDismissed.status).toBe('DISMISSED');
    expect(foundDismissed.breakdown.chronology).toBeDefined();
    expect(foundDismissed.breakdown.description).toBeDefined();

    // Unauthorized bystander Student C cannot restore
    const unauthRestore = await restoreMatchHandler(
      makeAuthRequest(`http://localhost/api/matches/${matchId}/restore`, studentCToken, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: matchId }) }
    );
    expect(unauthRestore.status).toBe(403);

    // Owner Student A restores match back to ACTIVE
    const restoreRes = await restoreMatchHandler(
      makeAuthRequest(`http://localhost/api/matches/${matchId}/restore`, studentAToken, {
        method: 'POST',
      }),
      { params: Promise.resolve({ id: matchId }) }
    );
    expect(restoreRes.status).toBe(200);
    const restoredMatch = await prisma.match.findUnique({ where: { id: matchId } });
    expect(restoredMatch?.status).toBe('ACTIVE');
  });

  it('3. Fixes A-6: platform-admin retryFailed resets FAILED matching jobs using error: null', async () => {
    const failedJob = await prisma.matchingJob.create({
      data: {
        collegeId,
        reportId: foundItemId,
        itemType: ItemReportType.FOUND,
        ruleVersion: 'v3-test',
        status: JobStatus.FAILED,
        payload: JSON.stringify({ targetItem: { id: foundItemId }, candidates: [] }),
        error: 'Simulated worker timeout',
      },
    });

    const retryRes = await platformMatchingHandler(
      makeAuthRequest('http://localhost/api/platform-admin/matching', platformAdminToken, {
        method: 'POST',
        body: { retryFailed: true, limit: 1 },
      })
    );
    expect(retryRes.status).toBe(200);
    const retryBody = await retryRes.json();
    expect(retryBody.success).toBe(true);

    const updatedJob = await prisma.matchingJob.findUnique({ where: { id: failedJob.id } });
    expect(updatedJob?.error).toBeNull();
  });

  it('4. Serializes concurrent duplicate claims and enforces private evidence authorization', async () => {
    const claimBody = {
      itemId: foundItemId,
      linkedLostItemId: lostItemId,
      verificationNotes: 'Engraved initials AO inside charging lid and AppleCare invoice.',
      evidenceDetails: {
        answers: [
          {
            questionId: 'q1',
            question: 'What engraving is inside the lid?',
            answer: 'Initials A.O. engraved near hinge',
          },
        ],
      },
      evidenceFileUrl: privateProofUrl,
    };

    const [res1, res2] = await Promise.all([
      createClaimHandler(
        makeAuthRequest('http://localhost/api/claims', studentAToken, {
          method: 'POST',
          body: claimBody,
          ip: '198.51.100.10',
        })
      ),
      createClaimHandler(
        makeAuthRequest('http://localhost/api/claims', studentAToken, {
          method: 'POST',
          body: claimBody,
          ip: '198.51.100.11',
        })
      ),
    ]);

    const statuses = [res1.status, res2.status].sort((x, y) => x - y);
    expect(statuses).toEqual([201, 409]);

    const successRes = res1.status === 201 ? res1 : res2;
    const successBody = await successRes.json();
    primaryClaimId = successBody.claim.id;

    // Rival claimant Student D submits a competing claim on the same found item
    const rivalRes = await createClaimHandler(
      makeAuthRequest('http://localhost/api/claims', studentDToken, {
        method: 'POST',
        body: {
          itemId: foundItemId,
          verificationNotes: 'I think these might be my white earbuds lost yesterday.',
          evidenceDetails: { answers: [{ questionId: 'q1', question: 'Markings?', answer: 'None' }] },
        },
        ip: '198.51.100.12',
      })
    );
    expect(rivalRes.status).toBe(201);
    rivalClaimId = (await rivalRes.json()).claim.id;

    // Private evidence access control: Owner (A), Finder (B), College Admin -> ALLOWED; Bystander (C) & Rival (D) -> 403!
    const keyQuery = encodeURIComponent(privateProofKey);
    const [aAccess, bAccess, adminAccess, cAccess, dAccess] = await Promise.all([
      getPrivateUploadHandler(
        makeAuthRequest(`http://localhost/api/uploads/private?key=${keyQuery}`, studentAToken)
      ),
      getPrivateUploadHandler(
        makeAuthRequest(`http://localhost/api/uploads/private?key=${keyQuery}`, studentBToken)
      ),
      getPrivateUploadHandler(
        makeAuthRequest(`http://localhost/api/uploads/private?key=${keyQuery}`, collegeAdminToken)
      ),
      getPrivateUploadHandler(
        makeAuthRequest(`http://localhost/api/uploads/private?key=${keyQuery}`, studentCToken)
      ),
      getPrivateUploadHandler(
        makeAuthRequest(`http://localhost/api/uploads/private?key=${keyQuery}`, studentDToken)
      ),
    ]);

    expect([200, 302]).toContain(aAccess.status);
    expect([200, 302]).toContain(bAccess.status);
    expect([200, 302]).toContain(adminAccess.status);
    expect(cAccess.status).toBe(403);
    expect(dAccess.status).toBe(403);
  });

  it('5. Executes evidence request + encrypted supplemental proof + serialized concurrent approvals + M-11/A-2/L-4 checks', async () => {
    // Finder requests more evidence
    const reqEvRes = await requestEvidenceHandler(
      makeAuthRequest(`http://localhost/api/claims/${primaryClaimId}/request-evidence`, studentBToken, {
        method: 'POST',
        body: { message: 'Please share the last 4 digits of the charging case serial number.' },
      }),
      { params: Promise.resolve({ id: primaryClaimId }) }
    );
    expect(reqEvRes.status).toBe(200);

    // Claimant submits supplemental evidence with private proof image
    const subEvRes = await submitEvidenceHandler(
      makeAuthRequest(`http://localhost/api/claims/${primaryClaimId}/evidence`, studentAToken, {
        method: 'POST',
        body: {
          notes: 'Serial ends in 9X2J, attached box photo.',
          serialSnippet: '9X2J',
          fileUrl: supplementalProofUrl,
        },
      }),
      { params: Promise.resolve({ id: primaryClaimId }) }
    );
    expect(subEvRes.status).toBe(200);

    // Concurrent approvals of primaryClaim and rivalClaim MUST serialize so only ONE is approved!
    const [approveA, approveD] = await Promise.all([
      patchClaimByIdHandler(
        makeAuthRequest(`http://localhost/api/claims/${primaryClaimId}`, studentBToken, {
          method: 'PATCH',
          body: { status: 'APPROVED', reviewNotes: 'Verified serial and initials.' },
        }),
        { params: Promise.resolve({ id: primaryClaimId }) }
      ),
      patchClaimByIdHandler(
        makeAuthRequest(`http://localhost/api/claims/${rivalClaimId}`, collegeAdminToken, {
          method: 'PATCH',
          body: { status: 'APPROVED', reviewNotes: 'Concurrent test approval.' },
        }),
        { params: Promise.resolve({ id: rivalClaimId }) }
      ),
    ]);

    expect([approveA.status, approveD.status].sort((x, y) => x - y)).toEqual([200, 409]);

    // Ensure primaryClaimId is the approved one for the rest of the lifecycle
    if (approveD.status === 200) {
      await patchClaimByIdHandler(
        makeAuthRequest(`http://localhost/api/claims/${rivalClaimId}`, collegeAdminToken, {
          method: 'PATCH',
          body: { status: 'REJECTED', reviewNotes: 'Switching to confirmed owner.' },
        }),
        { params: Promise.resolve({ id: rivalClaimId }) }
      );
      const approvePrimaryAgain = await patchClaimByIdHandler(
        makeAuthRequest(`http://localhost/api/claims/${primaryClaimId}`, studentBToken, {
          method: 'PATCH',
          body: { status: 'APPROVED', reviewNotes: 'Confirmed primary owner.' },
        }),
        { params: Promise.resolve({ id: primaryClaimId }) }
      );
      expect(approvePrimaryAgain.status).toBe(200);
    }

    // M-11: Claim.handoverCode MUST be encrypted AES-256-GCM JSON in PostgreSQL (NOT plaintext 6 digits)
    const rawDbClaim = await prisma.claim.findUniqueOrThrow({ where: { id: primaryClaimId } });
    expect(rawDbClaim.status).toBe(ClaimStatus.HANDOVER_PENDING);
    expect(rawDbClaim.handoverCode).toBeTruthy();
    expect(/^\d{6}$/.test(rawDbClaim.handoverCode!)).toBe(false);
    expect(rawDbClaim.handoverCode).toContain('"v":1');
    const decryptedOtp = decryptHandoverCode(rawDbClaim.handoverCode);
    expect(decryptedOtp).toMatch(/^\d{6}$/);

    // Role projection: Claimant A & College Admin see decrypted 6-digit handoverCode; Finder B gets null!
    const [aView, bView, adminView] = await Promise.all([
      getClaimByIdHandler(
        makeAuthRequest(`http://localhost/api/claims/${primaryClaimId}`, studentAToken),
        { params: Promise.resolve({ id: primaryClaimId }) }
      ),
      getClaimByIdHandler(
        makeAuthRequest(`http://localhost/api/claims/${primaryClaimId}`, studentBToken),
        { params: Promise.resolve({ id: primaryClaimId }) }
      ),
      getCollegeAdminClaimHandler(
        makeAuthRequest(
          `http://localhost/api/college-admin/claims/${primaryClaimId}`,
          collegeAdminToken
        ),
        { params: Promise.resolve({ id: primaryClaimId }) }
      ),
    ]);

    expect(aView.status).toBe(200);
    expect(bView.status).toBe(200);
    // Fixes A-2: GET /api/college-admin/claims/[id] returns 200 with attempts, maxAttempts, confirmedAt!
    expect(adminView.status).toBe(200);

    const aJson = await aView.json();
    const bJson = await bView.json();
    const adminJson = await adminView.json();

    expect(aJson.claim.handoverCode).toBe(decryptedOtp);
    expect(bJson.claim.handoverCode).toBeNull();
    expect(adminJson.claim.handoverCode).toBe(decryptedOtp);
    expect(adminJson.claim.handoverChallenge.attempts).toBe(0);
    expect(adminJson.claim.handoverChallenge.maxAttempts).toBe(5);
    expect(adminJson.claim.handoverChallenge.confirmedAt).toBeNull();

    // M-11 & L-3: Platform admin claims list omits handoverCode/privateEvidenceReference and rejects bogus status
    const bogusStatusRes = await getPlatformAdminClaimsHandler(
      makeAuthRequest(
        `http://localhost/api/platform-admin/claims?collegeId=${collegeId}&status=NOT_A_REAL_ENUM`,
        platformAdminToken
      )
    );
    expect(bogusStatusRes.status).toBe(400);

    const platformListRes = await getPlatformAdminClaimsHandler(
      makeAuthRequest(
        `http://localhost/api/platform-admin/claims?collegeId=${collegeId}`,
        platformAdminToken
      )
    );
    expect(platformListRes.status).toBe(200);
    const platformListJson = await platformListRes.json();
    const listedPrimary = platformListJson.claims.find((c: any) => c.id === primaryClaimId);
    expect(listedPrimary).toBeDefined();
    expect(listedPrimary.handoverCode).toBeUndefined();
    expect(listedPrimary.privateEvidenceReference).toBeUndefined();

    // L-4: Tampered AES-GCM auth tag returns null instead of leaking raw ciphertext JSON
    const cipherJson = encryptHandoverCode('654321');
    const parsedCipher = JSON.parse(cipherJson);
    parsedCipher.tag = '0'.repeat(parsedCipher.tag.length);
    expect(decryptEvidence(JSON.stringify(parsedCipher))).toBeNull();
    expect(decryptHandoverCode(JSON.stringify(parsedCipher))).toBeNull();
  });

  it('6. Blocks claimant self-confirm, locks handover after 5 bad OTP guesses, regenerates, and confirms full return', async () => {
    const rawClaim = await prisma.claim.findUniqueOrThrow({ where: { id: primaryClaimId } });
    const originalValidOtp = decryptHandoverCode(rawClaim.handoverCode)!;
    const wrongOtp = originalValidOtp === '000000' ? '999999' : '000000';

    // Claimant MUST NOT confirm their own handover (403)
    const selfConfirmRes = await confirmHandoverHandler(
      makeAuthRequest(`http://localhost/api/handovers/${primaryClaimId}/confirm`, studentAToken, {
        method: 'POST',
        body: { code: originalValidOtp },
        ip: '198.51.100.51',
      }),
      { params: Promise.resolve({ id: primaryClaimId }) }
    );
    expect(selfConfirmRes.status).toBe(403);

    // Finder submits 5 wrong OTP guesses from distinct IPs so persistent PostgreSQL lockout (not just IP RL) is proven
    for (let attempt = 1; attempt <= 5; attempt++) {
      const badRes = await confirmHandoverHandler(
        makeAuthRequest(`http://localhost/api/handovers/${primaryClaimId}/confirm`, studentBToken, {
          method: 'POST',
          body: { code: wrongOtp },
          ip: `198.51.100.${60 + attempt}`,
        }),
        { params: Promise.resolve({ id: primaryClaimId }) }
      );
      expect(badRes.status).toBe(400);
    }

    // Verify challenge is now locked (EXPIRED, attempts === 5) and Claim.handoverCode was scrubbed
    const lockedChallenge = await prisma.handoverChallenge.findUniqueOrThrow({
      where: { claimId: primaryClaimId },
    });
    expect(lockedChallenge.attempts).toBe(5);
    expect(lockedChallenge.status).toBe(HandoverStatus.EXPIRED);

    const scrubbedClaim = await prisma.claim.findUniqueOrThrow({ where: { id: primaryClaimId } });
    expect(scrubbedClaim.handoverCode).toBeNull();

    // Even the old valid OTP must now fail
    const oldValidAfterLock = await confirmHandoverHandler(
      makeAuthRequest(`http://localhost/api/handovers/${primaryClaimId}/confirm`, studentBToken, {
        method: 'POST',
        body: { code: originalValidOtp },
        ip: '198.51.100.70',
      }),
      { params: Promise.resolve({ id: primaryClaimId }) }
    );
    expect(oldValidAfterLock.status).toBe(400);

    // Finder cannot regenerate the claimant's pickup code (403)
    const finderRegen = await regenerateHandoverHandler(
      makeAuthRequest(`http://localhost/api/handovers/${primaryClaimId}/regenerate`, studentBToken, {
        method: 'POST',
        ip: '198.51.100.71',
      }),
      { params: Promise.resolve({ id: primaryClaimId }) }
    );
    expect(finderRegen.status).toBe(403);

    // Claimant regenerates a fresh 6-digit pickup code (resets attempts to 0, status to PENDING)
    const claimantRegen = await regenerateHandoverHandler(
      makeAuthRequest(`http://localhost/api/handovers/${primaryClaimId}/regenerate`, studentAToken, {
        method: 'POST',
        ip: '198.51.100.72',
      }),
      { params: Promise.resolve({ id: primaryClaimId }) }
    );
    expect(claimantRegen.status).toBe(200);
    const regenJson = await claimantRegen.json();
    const freshOtp: string = regenJson.handover.exchangeOtp;
    expect(freshOtp).toMatch(/^\d{6}$/);
    expect(regenJson.handover.attempts).toBe(0);

    // Finder confirms physical handover using the fresh single-use 6-digit OTP
    const confirmRes = await confirmHandoverHandler(
      makeAuthRequest(`http://localhost/api/handovers/${primaryClaimId}/confirm`, studentBToken, {
        method: 'POST',
        body: { code: freshOtp, notes: 'Verified in person at Central Library desk.' },
        ip: '198.51.100.73',
      }),
      { params: Promise.resolve({ id: primaryClaimId }) }
    );
    expect(confirmRes.status).toBe(200);

    // Verify complete atomic DB state transition across Challenge, Claim, Found Item, Linked Lost Item, Match, and Competing Claim
    const [finalChallenge, finalClaim, finalFound, finalLost, finalMatch, finalRival] =
      await Promise.all([
        prisma.handoverChallenge.findUniqueOrThrow({ where: { claimId: primaryClaimId } }),
        prisma.claim.findUniqueOrThrow({ where: { id: primaryClaimId } }),
        prisma.item.findUniqueOrThrow({ where: { id: foundItemId } }),
        prisma.item.findUniqueOrThrow({ where: { id: lostItemId } }),
        prisma.match.findUniqueOrThrow({ where: { id: matchId } }),
        prisma.claim.findUniqueOrThrow({ where: { id: rivalClaimId } }),
      ]);

    expect(finalChallenge.status).toBe(HandoverStatus.CONFIRMED);
    expect(finalChallenge.confirmedAt).not.toBeNull();
    expect(finalClaim.status).toBe(ClaimStatus.RETURNED);
    expect(finalClaim.handoverCode).toBeNull();
    expect(finalFound.status).toBe(ItemStatus.RETURNED);
    expect(finalFound.custodyStatus).toBe(CustodyStatus.RETURNED_TO_OWNER);
    expect(finalLost.status).toBe(ItemStatus.RESOLVED);
    expect(finalMatch.status).toBe('RESOLVED');
    expect(finalRival.status).toBe(ClaimStatus.REJECTED);

    // Replay & terminal immutability checks across student, college-admin, and platform-admin routes
    const replayConfirm = await confirmHandoverHandler(
      makeAuthRequest(`http://localhost/api/handovers/${primaryClaimId}/confirm`, studentBToken, {
        method: 'POST',
        body: { code: freshOtp },
        ip: '198.51.100.74',
      }),
      { params: Promise.resolve({ id: primaryClaimId }) }
    );
    expect(replayConfirm.status).toBe(400);

    const collegeAdminMutateReturned = await patchCollegeAdminClaimHandler(
      makeAuthRequest(
        `http://localhost/api/college-admin/claims/${primaryClaimId}`,
        collegeAdminToken,
        {
          method: 'PATCH',
          body: { status: 'REJECTED', notes: 'Should be rejected as terminal' },
        }
      ),
      { params: Promise.resolve({ id: primaryClaimId }) }
    );
    expect(collegeAdminMutateReturned.status).toBe(409);

    const platformAdminMutateReturned = await patchPlatformAdminClaimsHandler(
      makeAuthRequest('http://localhost/api/platform-admin/claims', platformAdminToken, {
        method: 'PATCH',
        body: { id: primaryClaimId, action: 'REJECT', reason: 'Should be rejected as terminal' },
      })
    );
    expect(platformAdminMutateReturned.status).toBe(409);
  });

  it('7. Enforces dispute governance (only admin resolves DISPUTED) and clean claim withdrawal', async () => {
    const secondFound = await prisma.item.create({
      data: {
        reportNumber: `FD-P06-DISP-${unique}`,
        reporterId: studentBId,
        collegeId,
        campusId,
        locationBuilding: 'Auditorium',
        type: ItemReportType.FOUND,
        name: 'Casio FX-991EX Scientific Calculator',
        category: 'electronics',
        brand: 'Casio',
        color: 'Black',
        description: 'Found on front row seat after exam.',
        occurredAt: new Date(),
        status: ItemStatus.OPEN,
      },
    });
    disputeFoundItemId = secondFound.id;

    const createRes = await createClaimHandler(
      makeAuthRequest('http://localhost/api/claims', studentAToken, {
        method: 'POST',
        body: {
          itemId: disputeFoundItemId,
          verificationNotes: 'Has name sticker on back battery cover.',
          evidenceDetails: { answers: [{ questionId: 'q1', question: 'Back cover?', answer: 'Name tag' }] },
        },
        ip: '198.51.100.80',
      })
    );
    expect(createRes.status).toBe(201);
    disputeClaimId = (await createRes.json()).claim.id;

    // Student A escalates a dispute
    const disputeRes = await disputeClaimHandler(
      makeAuthRequest(`http://localhost/api/claims/${disputeClaimId}/dispute`, studentAToken, {
        method: 'POST',
        body: { reason: 'Finder asked for cash reward before returning calculator.' },
        ip: '198.51.100.81',
      }),
      { params: Promise.resolve({ id: disputeClaimId }) }
    );
    expect(disputeRes.status).toBe(200);

    // Student B (finder) MUST NOT unilaterally approve or reject a DISPUTED claim (403)
    const finderTryRejectDispute = await patchClaimByIdHandler(
      makeAuthRequest(`http://localhost/api/claims/${disputeClaimId}`, studentBToken, {
        method: 'PATCH',
        body: { status: 'REJECTED', reviewNotes: 'Unilateral reject attempt' },
      }),
      { params: Promise.resolve({ id: disputeClaimId }) }
    );
    expect(finderTryRejectDispute.status).toBe(403);

    // College Admin resolves the DISPUTED claim cleanly -> HANDOVER_PENDING with active challenge
    const adminResolveDispute = await patchCollegeAdminClaimHandler(
      makeAuthRequest(
        `http://localhost/api/college-admin/claims/${disputeClaimId}`,
        collegeAdminToken,
        {
          method: 'PATCH',
          body: { status: 'APPROVED', notes: 'Custody desk verified student ownership.' },
        }
      ),
      { params: Promise.resolve({ id: disputeClaimId }) }
    );
    expect(adminResolveDispute.status).toBe(200);

    const resolvedClaim = await prisma.claim.findUniqueOrThrow({
      where: { id: disputeClaimId },
      include: { handoverChallenge: true },
    });
    expect(resolvedClaim.status).toBe(ClaimStatus.HANDOVER_PENDING);
    expect(resolvedClaim.handoverChallenge?.status).toBe(HandoverStatus.PENDING);

    // Claimant withdraws the claim -> CANCELLED, challenge CANCELLED, item reopened to OPEN
    const cancelRes = await cancelClaimHandler(
      makeAuthRequest(`http://localhost/api/claims/${disputeClaimId}/cancel`, studentAToken, {
        method: 'POST',
        body: { notes: 'Found my own calculator in hostel bag.' },
      }),
      { params: Promise.resolve({ id: disputeClaimId }) }
    );
    expect(cancelRes.status).toBe(200);

    const [afterCancelClaim, afterCancelItem] = await Promise.all([
      prisma.claim.findUniqueOrThrow({
        where: { id: disputeClaimId },
        include: { handoverChallenge: true },
      }),
      prisma.item.findUniqueOrThrow({ where: { id: disputeFoundItemId } }),
    ]);

    expect(afterCancelClaim.status).toBe(ClaimStatus.CANCELLED);
    expect(afterCancelClaim.handoverCode).toBeNull();
    expect(afterCancelClaim.handoverChallenge?.status).toBe(HandoverStatus.CANCELLED);
    expect(afterCancelItem.status).toBe(ItemStatus.OPEN);
  });
});
