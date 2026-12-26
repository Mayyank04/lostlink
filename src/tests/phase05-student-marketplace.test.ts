import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { prisma } from '@/lib/db';
import { createSession } from '@/lib/auth/session';
import { hashPassword, verifyPassword } from '@/lib/auth/password';
import { uploadFile, verifyAndActivateStoredFile } from '@/lib/storage/objectStorage';
import { GET as getItemsHandler, POST as createItemHandler } from '@/app/api/items/route';
import {
  GET as getItemByIdHandler,
  PATCH as patchItemHandler,
  DELETE as deleteItemHandler,
} from '@/app/api/items/[id]/route';
import { POST as flagItemHandler } from '@/app/api/items/[id]/flag/route';
import { GET as getPrivateUploadHandler } from '@/app/api/uploads/private/route';
import {
  GET as getMeHandler,
  PATCH as patchMeHandler,
  DELETE as deleteMeHandler,
} from '@/app/api/users/me/route';
import { POST as changePasswordHandler } from '@/app/api/users/me/password/route';
import {
  CollegeStatus,
  CustodyStatus,
  ItemStatus,
  MembershipStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';

describe('Phase 05 — Student Marketplace Experience, Storage Security & Profile Persistence', () => {
  const unique = `p05-${Date.now().toString(36)}`;
  let collegeId = '';
  let campusId = '';
  let locationAId = '';
  let locationBId = '';

  let ownerUserId = '';
  let peerUserId = '';
  let collegeAdminUserId = '';
  let disposableUserId = '';

  let ownerToken = '';
  let peerToken = '';
  let adminToken = '';
  let disposableToken = '';

  const createdItemIds: string[] = [];
  const createdStoredKeys: Array<{ key: string; isPrivate: boolean }> = [];

  beforeAll(async () => {
    const college = await prisma.college.create({
      data: {
        name: `Phase 05 Test Campus ${unique}`,
        shortName: 'P05U',
        slug: `phase05-campus-${unique}`,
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
        name: 'Greater Noida Main Campus',
        code: `GN-${unique.slice(-4).toUpperCase()}`,
        addressLabel: 'Plot 16-18, Knowledge Park II, Greater Noida',
        status: 'ACTIVE',
      },
    });
    campusId = campus.id;

    const [locA, locB] = await Promise.all([
      prisma.campusLocation.create({
        data: {
          campusId,
          name: 'Central Library',
          building: 'Academic Block A',
          floorLabel: '2nd Floor',
          locationType: 'library',
          hasDesk: true,
        },
      }),
      prisma.campusLocation.create({
        data: {
          campusId,
          name: 'Main Gate Security Desk',
          building: 'Reception Pavilion',
          floorLabel: 'Ground Floor',
          locationType: 'security',
          hasDesk: true,
        },
      }),
    ]);
    locationAId = locA.id;
    locationBId = locB.id;

    const pwHash = await hashPassword('Phase05Secure!1');

    const [owner, peer, admin, disposable] = await Promise.all([
      prisma.user.create({
        data: {
          name: 'Aarav Sharma',
          email: `owner.${unique}@${unique}.edu`,
          passwordHash: pwHash,
          role: UserRole.STUDENT,
          status: UserStatus.ACTIVE,
          mustChangePassword: true,
          emailVerified: new Date(),
        },
      }),
      prisma.user.create({
        data: {
          name: 'Meera Verma',
          email: `peer.${unique}@${unique}.edu`,
          passwordHash: pwHash,
          role: UserRole.STUDENT,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
        },
      }),
      prisma.user.create({
        data: {
          name: 'Campus Admin',
          email: `admin.${unique}@${unique}.edu`,
          passwordHash: pwHash,
          role: UserRole.COLLEGE_ADMIN,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
        },
      }),
      prisma.user.create({
        data: {
          name: 'Disposable Student',
          email: `disposable.${unique}@${unique}.edu`,
          passwordHash: pwHash,
          role: UserRole.STUDENT,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
        },
      }),
    ]);

    ownerUserId = owner.id;
    peerUserId = peer.id;
    collegeAdminUserId = admin.id;
    disposableUserId = disposable.id;

    await prisma.collegeMembership.createMany({
      data: [
        { userId: ownerUserId, collegeId, status: MembershipStatus.VERIFIED },
        { userId: peerUserId, collegeId, status: MembershipStatus.VERIFIED },
        { userId: collegeAdminUserId, collegeId, status: MembershipStatus.VERIFIED },
        { userId: disposableUserId, collegeId, status: MembershipStatus.VERIFIED },
      ],
    });

    const [s1, s2, s3, s4] = await Promise.all([
      createSession(ownerUserId),
      createSession(peerUserId),
      createSession(collegeAdminUserId),
      createSession(disposableUserId),
    ]);
    ownerToken = s1.token;
    peerToken = s2.token;
    adminToken = s3.token;
    disposableToken = s4.token;
  });

  afterAll(async () => {
    for (const file of createdStoredKeys) {
      const baseDir = file.isPrivate
        ? path.join(process.cwd(), 'storage', 'private')
        : path.join(process.cwd(), 'public', 'uploads');
      const fullPath = path.resolve(baseDir, file.key);
      if (fullPath.startsWith(baseDir + path.sep) && fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
    }

    await prisma.storedFile.deleteMany({
      where: {
        uploaderId: { in: [ownerUserId, peerUserId, collegeAdminUserId, disposableUserId] },
      },
    });
    if (createdItemIds.length > 0) {
      await prisma.item.deleteMany({ where: { id: { in: createdItemIds } } });
    }
    await prisma.session.deleteMany({
      where: {
        userId: { in: [ownerUserId, peerUserId, collegeAdminUserId, disposableUserId] },
      },
    });
    await prisma.user.deleteMany({
      where: { id: { in: [ownerUserId, peerUserId, collegeAdminUserId, disposableUserId] } },
    });
    await prisma.college.deleteMany({ where: { id: collegeId } });
  });

  it('keeps zero tracked student-upload assets inside public/uploads and public/items', () => {
    const tracked = execSync('git ls-files public/uploads public/items', {
      encoding: 'utf8',
    }).trim();
    expect(tracked).toBe('');
  });

  it('closes C-1: blocks attaching another user private StoredFile key and denies /api/uploads/private exfiltration', async () => {
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const victimPrivate = await uploadFile({
      buffer: pngBytes,
      filename: 'victim-receipt.png',
      contentType: 'image/png',
      isPrivate: true,
      prefix: 'evidence',
      uploaderId: ownerUserId,
      collegeId,
    });
    createdStoredKeys.push({ key: victimPrivate.key, isPrivate: true });

    // Attacker (peer) tries to attach victim's private key in POST /api/items public images
    const hijackReq = new Request('http://localhost:3000/api/items', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: `lostlink_session=${peerToken}`,
        'x-forwarded-for': '198.51.100.50',
      },
      body: JSON.stringify({
        type: 'LOST',
        title: 'Spoofed Item With Stolen Key',
        category: 'electronics',
        color: 'Black',
        description: 'Attempting to attach another student private evidence key.',
        dateIncident: '2026-12-20',
        collegeId,
        campusId,
        locationDescription: 'Central Library',
        images: [
          {
            url: 'https://example.com/decoy.jpg',
            objectKey: victimPrivate.key,
            isPrimary: true,
          },
        ],
      }),
    });

    const hijackRes = await createItemHandler(hijackReq);
    expect(hijackRes.status).toBe(400);

    // Even if a malicious ItemImage row existed with the victim key, /api/uploads/private denies peer!
    const peerItem = await prisma.item.create({
      data: {
        reportNumber: `LL-2026-${Math.floor(100000 + Math.random() * 899999)}`,
        reporterId: peerUserId,
        collegeId,
        campusId,
        type: 'LOST',
        name: 'Peer Test Item',
        category: 'other',
        color: 'Gray',
        description: 'Synthetic item for C-1 regression check.',
        occurredAt: new Date('2026-12-20T10:00:00Z'),
        locationBuilding: 'Library',
      },
    });
    createdItemIds.push(peerItem.id);

    await prisma.itemImage.create({
      data: {
        itemId: peerItem.id,
        collegeId,
        uploaderId: peerUserId,
        objectKey: victimPrivate.key,
        url: 'https://example.com/decoy.jpg',
        visibility: 'PUBLIC',
      },
    });

    const exfilReq = new NextRequest(
      `http://localhost:3000/api/uploads/private?key=${encodeURIComponent(victimPrivate.key)}`,
      { headers: { cookie: `lostlink_session=${peerToken}` } }
    );
    const exfilRes = await getPrivateUploadHandler(exfilReq);
    expect(exfilRes.status).toBe(403);

    // Legitimate owner and institutional admin still retain access
    const ownerReq = new NextRequest(
      `http://localhost:3000/api/uploads/private?key=${encodeURIComponent(victimPrivate.key)}`,
      { headers: { cookie: `lostlink_session=${ownerToken}` } }
    );
    const ownerRes = await getPrivateUploadHandler(ownerReq);
    expect(ownerRes.status).toBe(200);

    const adminReq = new NextRequest(
      `http://localhost:3000/api/uploads/private?key=${encodeURIComponent(victimPrivate.key)}`,
      { headers: { cookie: `lostlink_session=${adminToken}` } }
    );
    const adminRes = await getPrivateUploadHandler(adminReq);
    expect(adminRes.status).toBe(200);
  });

  it('closes M-5: rejects PENDING_UPLOAD presigned objects with spoofed magic bytes', async () => {
    const badKey = `items/${collegeId}/2026-12-26/spoofed-${unique}.jpg`;
    const localPath = path.join(process.cwd(), 'public', 'uploads', badKey);
    fs.mkdirSync(path.dirname(localPath), { recursive: true });
    fs.writeFileSync(localPath, Buffer.from('<script>alert("xss")</script>', 'utf8'));

    await prisma.storedFile.create({
      data: {
        objectKey: badKey,
        bucket: 'local',
        visibility: 'PUBLIC',
        contentType: 'image/jpeg',
        fileSize: 32,
        collegeId,
        uploaderId: ownerUserId,
        status: 'PENDING_UPLOAD',
      },
    });

    await expect(
      verifyAndActivateStoredFile({
        objectKey: badKey,
        uploaderId: ownerUserId,
        collegeId,
        expectedVisibility: 'PUBLIC',
      })
    ).rejects.toThrow(/image signature verification/i);

    const updatedRecord = await prisma.storedFile.findUnique({ where: { objectKey: badKey } });
    expect(updatedRecord?.status).toBe('DELETED');
    expect(fs.existsSync(localPath)).toBe(false);
  });

  it('enforces L-3: blocks students from creating a report with custodyStatus RETURNED_TO_OWNER', async () => {
    const req = new Request('http://localhost:3000/api/items', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: `lostlink_session=${ownerToken}`,
        'x-forwarded-for': '198.51.100.51',
      },
      body: JSON.stringify({
        type: 'FOUND',
        title: 'Bypass Custody Watch',
        category: 'accessories',
        color: 'Silver',
        description: 'Attempting to skip verified handover flow.',
        dateIncident: '2026-12-20',
        collegeId,
        campusId,
        locationDescription: 'Central Library',
        custodyStatus: CustodyStatus.RETURNED_TO_OWNER,
      }),
    });

    const res = await createItemHandler(req);
    expect(res.status).toBe(403);
  });

  it('closes A-10 & privacy rules: persists every report field and hides privateEvidence from listings & non-owners', async () => {
    const createReq = new Request('http://localhost:3000/api/items', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: `lostlink_session=${ownerToken}`,
        'x-forwarded-for': '198.51.100.52',
      },
      body: JSON.stringify({
        type: 'FOUND',
        title: 'Sony WH-1000XM5 Headphones',
        category: 'earphones',
        brand: 'Sony',
        color: 'Matte Black',
        secondaryColor: 'Gold Accent',
        description: 'Found in a fabric carry case on the quiet study desk.',
        dateIncident: '2026-12-21',
        timeIncident: '14:35',
        collegeId,
        campusId,
        locationId: locationAId,
        locationDescription: 'Central Library',
        locationSpecifics: '2nd Floor Quiet Carrel #7',
        custodyStatus: CustodyStatus.DEPOSITED_SECURITY_DESK,
        depositedWithOffice: true,
        officeLocationNotes: 'Handed to Guard Desk with tag #44',
        finderQuestions: ['What color is the inner case lining?', 'What sticker is inside the earcup?'],
        idempotencyKey: `idem-${unique}-1`,
        privateEvidence: [
          { evidenceType: 'PRIVATE_NOTES', description: 'Small emerald leaf sticker inside left cup' },
        ],
      }),
    });

    const createRes = await createItemHandler(createReq);
    expect(createRes.status).toBe(201);
    const createdJson = await createRes.json();
    const itemId = createdJson.item.id as string;
    createdItemIds.push(itemId);

    // Idempotency replay returns the exact same record without duplicating
    const replayReq = new Request('http://localhost:3000/api/items', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: `lostlink_session=${ownerToken}`,
        'x-forwarded-for': '198.51.100.52',
      },
      body: JSON.stringify({
        type: 'FOUND',
        title: 'Sony WH-1000XM5 Headphones',
        category: 'earphones',
        brand: 'Sony',
        color: 'Matte Black',
        secondaryColor: 'Gold Accent',
        description: 'Found in a fabric carry case on the quiet study desk.',
        dateIncident: '2026-12-21',
        timeIncident: '14:35',
        collegeId,
        campusId,
        locationId: locationAId,
        locationDescription: 'Central Library',
        locationSpecifics: '2nd Floor Quiet Carrel #7',
        custodyStatus: CustodyStatus.DEPOSITED_SECURITY_DESK,
        depositedWithOffice: true,
        officeLocationNotes: 'Handed to Guard Desk with tag #44',
        finderQuestions: ['What color is the inner case lining?', 'What sticker is inside the earcup?'],
        idempotencyKey: `idem-${unique}-1`,
      }),
    });
    const replayRes = await createItemHandler(replayReq);
    const replayJson = await replayRes.json();
    expect(replayJson.item.id).toBe(itemId);

    // Owner GET /api/items/[id] sees every persisted field + decrypted privateEvidence
    const ownerGetRes = await getItemByIdHandler(
      new Request(`http://localhost:3000/api/items/${itemId}`, {
        headers: { cookie: `lostlink_session=${ownerToken}` },
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(ownerGetRes.status).toBe(200);
    const ownerData = await ownerGetRes.json();
    expect(ownerData.item.secondaryColor).toBe('Gold Accent');
    expect(ownerData.item.locationId).toBe(locationAId);
    expect(ownerData.item.locationSpecifics).toBe('2nd Floor Quiet Carrel #7');
    expect(ownerData.item.timeIncident).toBe('14:35');
    expect(ownerData.item.officeLocationNotes).toBe('Handed to Guard Desk with tag #44');
    expect(ownerData.item.finderQuestions).toEqual([
      'What color is the inner case lining?',
      'What sticker is inside the earcup?',
    ]);
    expect(ownerData.item.privateEvidence).toEqual([
      {
        evidenceType: 'PRIVATE_NOTES',
        description: 'Small emerald leaf sticker inside left cup',
        fileUrl: null,
      },
    ]);

    // Non-owner GET /api/items/[id] sees finderQuestions for claiming, NEVER privateEvidence
    const peerGetRes = await getItemByIdHandler(
      new Request(`http://localhost:3000/api/items/${itemId}`, {
        headers: { cookie: `lostlink_session=${peerToken}` },
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(peerGetRes.status).toBe(200);
    const peerData = await peerGetRes.json();
    expect(peerData.item.privateEvidence).toBeNull();
    expect(peerData.item.reporterEmail).toBeNull();
    expect(peerData.item.finderQuestions).toHaveLength(2);

    // Listing endpoint GET /api/items NEVER returns privateEvidence
    const listRes = await getItemsHandler(
      new Request(
        `http://localhost:3000/api/items?collegeId=${collegeId}&depositedWithOffice=true&dateFrom=2026-12-21&dateTo=2026-12-21&locationId=${locationAId}&sort=oldest`,
        { headers: { cookie: `lostlink_session=${peerToken}` } }
      )
    );
    expect(listRes.status).toBe(200);
    const listData = await listRes.json();
    expect(listData.pagination.total).toBeGreaterThanOrEqual(1);
    const foundRow = listData.items.find((r: any) => r.id === itemId);
    expect(foundRow).toBeDefined();
    expect(foundRow.secondaryColor).toBe('Gold Accent');
    expect(foundRow.timeIncident).toBe('14:35');
    expect(foundRow.privateEvidence).toBeUndefined();
    expect(foundRow.reporterEmail).toBeUndefined();
  });

  it('supports full owner report edits, blocks archiving during CLAIM_PENDING, and records moderation flags', async () => {
    const createReq = new Request('http://localhost:3000/api/items', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        cookie: `lostlink_session=${ownerToken}`,
        'x-forwarded-for': '198.51.100.53',
      },
      body: JSON.stringify({
        type: 'LOST',
        title: 'Casio FX-991EX Calculator',
        category: 'electronics',
        brand: 'Casio',
        color: 'Black',
        description: 'Lost near the lecture hall after mathematics exam.',
        dateIncident: '2026-12-22',
        collegeId,
        campusId,
        locationId: locationAId,
        locationDescription: 'Central Library',
      }),
    });
    const created = await (await createItemHandler(createReq)).json();
    const itemId = created.item.id as string;
    createdItemIds.push(itemId);

    // Owner updates multiple fields via PATCH
    const patchRes = await patchItemHandler(
      new Request(`http://localhost:3000/api/items/${itemId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          cookie: `lostlink_session=${ownerToken}`,
        },
        body: JSON.stringify({
          title: 'Casio FX-991EX Scientific Calculator',
          secondaryColor: 'Blue Cover',
          locationId: locationBId,
          locationDescription: 'Main Gate Security Desk',
          locationSpecifics: 'Bench outside Gate 2',
          timeIncident: '09:15',
        }),
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(patchRes.status).toBe(200);
    const patched = await patchRes.json();
    expect(patched.item.title).toBe('Casio FX-991EX Scientific Calculator');
    expect(patched.item.secondaryColor).toBe('Blue Cover');
    expect(patched.item.locationId).toBe(locationBId);
    expect(patched.item.locationSpecifics).toBe('Bench outside Gate 2');
    expect(patched.item.timeIncident).toBe('09:15');

    // Owner cannot self-flag
    const selfFlagRes = await flagItemHandler(
      new Request(`http://localhost:3000/api/items/${itemId}/flag`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: `lostlink_session=${ownerToken}`,
          'x-forwarded-for': '198.51.100.54',
        },
        body: JSON.stringify({ category: 'OTHER', reason: 'Trying to flag my own item' }),
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(selfFlagRes.status).toBe(400);

    // Peer flags listing cleanly into ModerationAction
    const peerFlagRes = await flagItemHandler(
      new Request(`http://localhost:3000/api/items/${itemId}/flag`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: `lostlink_session=${peerToken}`,
          'x-forwarded-for': '198.51.100.55',
        },
        body: JSON.stringify({
          category: 'DUPLICATE',
          reason: 'Duplicate of an earlier report from the same lecture hall.',
        }),
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(peerFlagRes.status).toBe(201);
    const flagJson = await peerFlagRes.json();
    expect(flagJson.flagId).toBeTruthy();

    // Mark item CLAIM_PENDING and confirm student DELETE is blocked
    await prisma.item.update({ where: { id: itemId }, data: { status: ItemStatus.CLAIM_PENDING } });
    const blockedArchiveRes = await deleteItemHandler(
      new Request(`http://localhost:3000/api/items/${itemId}`, {
        method: 'DELETE',
        headers: { cookie: `lostlink_session=${ownerToken}` },
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(blockedArchiveRes.status).toBe(400);

    // Reset to OPEN and confirm owner archival succeeds
    await prisma.item.update({ where: { id: itemId }, data: { status: ItemStatus.OPEN } });
    const archiveRes = await deleteItemHandler(
      new Request(`http://localhost:3000/api/items/${itemId}`, {
        method: 'DELETE',
        headers: { cookie: `lostlink_session=${ownerToken}` },
      }),
      { params: Promise.resolve({ id: itemId }) }
    );
    expect(archiveRes.status).toBe(200);
  });

  it('persists profile/StudentProfile updates, changes password & clears mustChangePassword, and enforces M-12 re-auth deletion', async () => {
    // 1. Update user + upsert StudentProfile
    const patchRes = await patchMeHandler(
      new Request('http://localhost:3000/api/users/me', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          cookie: `lostlink_session=${ownerToken}`,
          'x-forwarded-for': '198.51.100.56',
        },
        body: JSON.stringify({
          name: 'Aarav K. Sharma',
          course: 'B.Tech Computer Science',
          department: 'School of Engineering',
          batch: '2024-2028',
          currentYear: 2,
          section: 'CSE-B',
          studentIdNumber: 'IILM24CSE101',
        }),
      })
    );
    expect(patchRes.status).toBe(200);
    const patchData = await patchRes.json();
    expect(patchData.user.studentProfile.course).toBe('B.Tech Computer Science');
    expect(patchData.user.studentProfile.section).toBe('CSE-B');

    // 2. GET /api/users/me returns hasPassword & mustChangePassword flags
    const meRes = await getMeHandler(
      new Request('http://localhost:3000/api/users/me', {
        headers: { cookie: `lostlink_session=${ownerToken}` },
      })
    );
    expect(meRes.status).toBe(200);
    const meData = await meRes.json();
    expect(meData.user.hasPassword).toBe(true);
    expect(meData.user.mustChangePassword).toBe(true);

    // 3. Password change rejects wrong current password and succeeds with right one (clearing mustChangePassword)
    const badPwRes = await changePasswordHandler(
      new Request('http://localhost:3000/api/users/me/password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: `lostlink_session=${ownerToken}`,
          'x-forwarded-for': '198.51.100.57',
        },
        body: JSON.stringify({
          currentPassword: 'WrongPassword!',
          newPassword: 'UpdatedPassword!2',
          confirmPassword: 'UpdatedPassword!2',
        }),
      })
    );
    expect(badPwRes.status).toBe(403);

    const goodPwRes = await changePasswordHandler(
      new Request('http://localhost:3000/api/users/me/password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          cookie: `lostlink_session=${ownerToken}`,
          'x-forwarded-for': '198.51.100.58',
        },
        body: JSON.stringify({
          currentPassword: 'Phase05Secure!1',
          newPassword: 'UpdatedPassword!2',
          confirmPassword: 'UpdatedPassword!2',
        }),
      })
    );
    expect(goodPwRes.status).toBe(200);
    const updatedDbOwner = await prisma.user.findUnique({ where: { id: ownerUserId } });
    expect(updatedDbOwner?.mustChangePassword).toBe(false);
    expect(await verifyPassword(updatedDbOwner!.passwordHash!, 'UpdatedPassword!2')).toBe(true);

    // 4. M-12 Re-authenticated account deletion & StoredFile cleanup
    const uploadedByDisposable = await uploadFile({
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      filename: 'disposable-avatar.png',
      contentType: 'image/png',
      isPrivate: false,
      prefix: 'items',
      uploaderId: disposableUserId,
      collegeId,
    });
    createdStoredKeys.push({ key: uploadedByDisposable.key, isPrivate: false });

    // Without password -> 403
    const unauthDeleteRes = await deleteMeHandler(
      new Request('http://localhost:3000/api/users/me', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          cookie: `lostlink_session=${disposableToken}`,
          'x-forwarded-for': '198.51.100.59',
        },
        body: JSON.stringify({ confirm: 'DELETE' }),
      })
    );
    expect(unauthDeleteRes.status).toBe(403);

    // Wrong password -> 403
    const wrongPwDeleteRes = await deleteMeHandler(
      new Request('http://localhost:3000/api/users/me', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          cookie: `lostlink_session=${disposableToken}`,
          'x-forwarded-for': '198.51.100.60',
        },
        body: JSON.stringify({ confirm: 'DELETE', currentPassword: 'WrongPassword!' }),
      })
    );
    expect(wrongPwDeleteRes.status).toBe(403);

    // Valid password + DELETE -> 200 and cleans StoredFile + local disk object
    const validDeleteRes = await deleteMeHandler(
      new Request('http://localhost:3000/api/users/me', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          cookie: `lostlink_session=${disposableToken}`,
          'x-forwarded-for': '198.51.100.61',
        },
        body: JSON.stringify({ confirm: 'DELETE', currentPassword: 'Phase05Secure!1' }),
      })
    );
    expect(validDeleteRes.status).toBe(200);

    const remainingFiles = await prisma.storedFile.count({ where: { uploaderId: disposableUserId } });
    expect(remainingFiles).toBe(0);
    const localFilePath = path.join(process.cwd(), 'public', 'uploads', uploadedByDisposable.key);
    expect(fs.existsSync(localFilePath)).toBe(false);
  });
});
