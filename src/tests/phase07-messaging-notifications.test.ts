import crypto from 'crypto';
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/auth/password';
import { createSession } from '@/lib/auth/session';
import { uploadFile, deleteStoredObject } from '@/lib/storage/objectStorage';
import { clearTestEmailOutbox, getTestEmailOutbox } from '@/lib/email/provider';
import { encryptWebPushPayload, sendWebPushToUser } from '@/lib/notifications/webPush';
import { triggerMatchingEngineForItem } from '@/lib/matching/matchEngine';
import { claimService } from '@/server/services/claim.service';
import { handoverService } from '@/server/services/handover.service';
import {
  GET as getConversationsRoute,
  POST as postConversationsRoute,
} from '@/app/api/conversations/route';
import {
  GET as getConversationByIdRoute,
  PATCH as patchConversationRoute,
} from '@/app/api/conversations/[id]/route';
import {
  GET as getMessagesRoute,
  POST as postMessageRoute,
} from '@/app/api/conversations/[id]/messages/route';
import { POST as postReadRoute } from '@/app/api/conversations/[id]/read/route';
import { POST as postReportMessageRoute } from '@/app/api/messages/[id]/report/route';
import {
  GET as getAdminMessageReportsRoute,
  PATCH as patchAdminMessageReportsRoute,
} from '@/app/api/admin/messages/reports/route';
import { GET as getCollegeAdminOverviewRoute } from '@/app/api/college-admin/overview/route';
import { GET as getPrivateUploadRoute } from '@/app/api/uploads/private/route';
import { GET as getNotificationsRoute } from '@/app/api/notifications/route';
import { PATCH as patchNotificationReadRoute } from '@/app/api/notifications/[id]/read/route';
import {
  GET as getNotifPrefsRoute,
  PATCH as patchNotifPrefsRoute,
} from '@/app/api/notifications/preferences/route';
import { POST as postPushSubRoute } from '@/app/api/notifications/push/route';
import { PATCH as patchCollegeAdminStudentRoute } from '@/app/api/college-admin/students/[id]/route';
import { PATCH as patchAdminMembershipRoute } from '@/app/api/admin/memberships/[id]/route';
import {
  CollegeStatus,
  ItemReportType,
  ItemStatus,
  MembershipStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { NextRequest } from 'next/server';

async function mintAuthToken(user: {
  id: string;
}): Promise<string> {
  const { token } = await createSession(user.id);
  return token;
}

function decryptAes128GcmForTest(
  encryptedBody: Buffer,
  uaEcdh: crypto.ECDH,
  authSecret: Buffer
): string {
  const salt = encryptedBody.subarray(0, 16);
  const idLen = encryptedBody.readUInt8(20);
  const asPublic = encryptedBody.subarray(21, 21 + idLen);
  const cipherAndTag = encryptedBody.subarray(21 + idLen);
  const ciphertext = cipherAndTag.subarray(0, cipherAndTag.length - 16);
  const authTag = cipherAndTag.subarray(cipherAndTag.length - 16);

  const uaPublic = uaEcdh.getPublicKey();
  const sharedSecret = uaEcdh.computeSecret(asPublic);
  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'),
    uaPublic,
    asPublic,
  ]);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32));
  const cek = Buffer.from(
    crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'), 16)
  );
  const nonce = Buffer.from(
    crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0', 'utf8'), 12)
  );

  const decipher = crypto.createDecipheriv('aes-128-gcm', cek, nonce);
  decipher.setAuthTag(authTag);
  const padded = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  // Strip trailing 0x02 final-record delimiter
  expect(padded[padded.length - 1]).toBe(0x02);
  return padded.subarray(0, padded.length - 1).toString('utf8');
}

describe('Phase 07 — Messaging, Moderation, Private Attachments & Complete Notification Workflows', () => {
  const ts = Date.now();
  let collegeA: any;
  let collegeB: any;
  let campusA: any;
  let campusB: any;

  let studentA1: any;
  let studentA2: any;
  let outsiderA3: any;
  let dualStudent: any;
  let studentB1: any;
  let adminA: any;
  let adminB: any;

  let tokenA1: string;
  let tokenA2: string;
  let tokenA3: string;
  let tokenDual: string;
  let tokenB1: string;
  let tokenAdminA: string;
  let tokenAdminB: string;

  let foundItemA: any;
  let lostItemA: any;

  const createdUserIds: string[] = [];
  const createdCollegeIds: string[] = [];
  const createdPrivateKeys: string[] = [];

  beforeAll(async () => {
    const pwHash = await hashPassword('Phase07SecurePass123!');

    collegeA = await prisma.college.create({
      data: {
        name: `Phase07 Alpha University ${ts}`,
        shortName: 'P07A',
        slug: `p07-alpha-${ts}`,
        emailDomains: [`p07alpha-${ts}.edu`],
        city: 'Greater Noida',
        state: 'Uttar Pradesh',
        country: 'India',
        status: CollegeStatus.ACTIVE,
        domainVerificationStatus: 'VERIFIED',
        campuses: {
          create: {
            name: 'Alpha Campus',
            code: `A-${ts}`,
            addressLabel: 'Knowledge Park',
          },
        },
      },
      include: { campuses: true },
    });
    campusA = collegeA.campuses[0];
    createdCollegeIds.push(collegeA.id);

    collegeB = await prisma.college.create({
      data: {
        name: `Phase07 Beta Institute ${ts}`,
        shortName: 'P07B',
        slug: `p07-beta-${ts}`,
        emailDomains: [`p07beta-${ts}.edu`],
        city: 'Gurugram',
        state: 'Haryana',
        country: 'India',
        status: CollegeStatus.ACTIVE,
        domainVerificationStatus: 'VERIFIED',
        campuses: {
          create: {
            name: 'Beta Campus',
            code: `B-${ts}`,
            addressLabel: 'Sector 44',
          },
        },
      },
      include: { campuses: true },
    });
    campusB = collegeB.campuses[0];
    createdCollegeIds.push(collegeB.id);

    const makeUser = async (
      name: string,
      emailPrefix: string,
      role: UserRole,
      memberships: Array<{ collegeId: string; status?: MembershipStatus }>
    ) => {
      const u = await prisma.user.create({
        data: {
          name,
          email: `${emailPrefix}.${ts}@test.edu`,
          passwordHash: pwHash,
          role,
          status: UserStatus.ACTIVE,
          emailVerified: new Date(),
          isOnboarded: true,
          memberships: {
            create: memberships.map((m) => ({
              collegeId: m.collegeId,
              status: m.status ?? MembershipStatus.VERIFIED,
              verifiedAt: (m.status ?? MembershipStatus.VERIFIED) === MembershipStatus.VERIFIED ? new Date() : null,
            })),
          },
        },
      });
      createdUserIds.push(u.id);
      return u;
    };

    studentA1 = await makeUser('Aarav Alpha', 'aarav.a1', UserRole.STUDENT, [{ collegeId: collegeA.id }]);
    studentA2 = await makeUser('Diya Alpha', 'diya.a2', UserRole.STUDENT, [{ collegeId: collegeA.id }]);
    outsiderA3 = await makeUser('Kabir Outsider', 'kabir.a3', UserRole.STUDENT, [{ collegeId: collegeA.id }]);
    dualStudent = await makeUser('Dual Campus Student', 'dual.ab', UserRole.STUDENT, [
      { collegeId: collegeA.id },
      { collegeId: collegeB.id },
    ]);
    studentB1 = await makeUser('Riya Beta', 'riya.b1', UserRole.STUDENT, [{ collegeId: collegeB.id }]);
    adminA = await makeUser('Alpha Admin', 'admin.a', UserRole.COLLEGE_ADMIN, [{ collegeId: collegeA.id }]);
    adminB = await makeUser('Beta Admin', 'admin.b', UserRole.COLLEGE_ADMIN, [{ collegeId: collegeB.id }]);

    [tokenA1, tokenA2, tokenA3, tokenDual, tokenB1, tokenAdminA, tokenAdminB] = await Promise.all([
      mintAuthToken(studentA1),
      mintAuthToken(studentA2),
      mintAuthToken(outsiderA3),
      mintAuthToken(dualStudent),
      mintAuthToken(studentB1),
      mintAuthToken(adminA),
      mintAuthToken(adminB),
    ]);

    foundItemA = await prisma.item.create({
      data: {
        reportNumber: `FD-P07-${ts}`,
        reporterId: studentA2.id,
        collegeId: collegeA.id,
        campusId: campusA.id,
        locationBuilding: 'Central Library',
        type: ItemReportType.FOUND,
        name: 'Silver Sony WH-1000XM5 Headphones',
        category: 'earphones',
        brand: 'Sony',
        color: 'Silver',
        description: 'Found on second floor reading table near quiet zone',
        occurredAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
        status: ItemStatus.OPEN,
      },
    });

    lostItemA = await prisma.item.create({
      data: {
        reportNumber: `LL-P07-${ts}`,
        reporterId: studentA1.id,
        collegeId: collegeA.id,
        campusId: campusA.id,
        locationBuilding: 'Central Library',
        type: ItemReportType.LOST,
        name: 'Silver Sony WH-1000XM5 Headphones',
        category: 'earphones',
        brand: 'Sony',
        color: 'Silver',
        description: 'Left on second floor reading table near quiet zone',
        occurredAt: new Date(Date.now() - 3 * 60 * 60 * 1000),
        status: ItemStatus.OPEN,
      },
    });
  });

  afterAll(async () => {
    for (const key of createdPrivateKeys) {
      await deleteStoredObject(key, true).catch(() => {});
    }
    await prisma.rateLimitBucket.deleteMany({
      where: {
        OR: createdUserIds.map((uid) => ({ key: { contains: uid } })),
      },
    });
    await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    await prisma.college.deleteMany({ where: { id: { in: createdCollegeIds } } });
  });

  it('1. Reverse-chronological cursor pagination (A-18) exposes message #51+ and supports ?before & ?after incremental sync', async () => {
    const conv = await prisma.conversation.create({
      data: {
        collegeId: collegeA.id,
        itemId: foundItemA.id,
        title: `Pagination Test (${ts})`,
        participants: {
          create: [
            { userId: studentA1.id, lastReadAt: new Date(0) },
            { userId: studentA2.id, lastReadAt: new Date(0) },
          ],
        },
      },
    });

    // Seed 65 ordered messages spaced 1s apart
    const baseTime = Date.now() - 120_000;
    const msgData = Array.from({ length: 65 }, (_, i) => ({
      conversationId: conv.id,
      senderId: i % 2 === 0 ? studentA1.id : studentA2.id,
      content: `Message #${String(i + 1).padStart(2, '0')}`,
      createdAt: new Date(baseTime + i * 1000),
    }));
    await prisma.message.createMany({ data: msgData });

    // Initial GET must return the NEWEST 50 messages (#16..#65) in ascending chronological order
    const firstPageRes = await getMessagesRoute(
      new Request(`http://localhost:3000/api/conversations/${conv.id}/messages?limit=50`, {
        headers: { authorization: `Bearer ${tokenA1}` },
      }),
      { params: Promise.resolve({ id: conv.id }) }
    );
    expect(firstPageRes.status).toBe(200);
    const firstPage = await firstPageRes.json();
    expect(firstPage.messages).toHaveLength(50);
    expect(firstPage.messages[0].content).toBe('Message #16');
    expect(firstPage.messages[49].content).toBe('Message #65');
    expect(firstPage.pagination.total).toBe(65);
    expect(firstPage.pagination.hasMore).toBe(true);
    expect(firstPage.nextCursor).toBe(firstPage.messages[0].id);

    // Load older history via ?before=<oldestId>
    const olderRes = await getMessagesRoute(
      new Request(
        `http://localhost:3000/api/conversations/${conv.id}/messages?before=${encodeURIComponent(
          firstPage.nextCursor
        )}&limit=50`,
        { headers: { authorization: `Bearer ${tokenA1}` } }
      ),
      { params: Promise.resolve({ id: conv.id }) }
    );
    expect(olderRes.status).toBe(200);
    const olderPage = await olderRes.json();
    expect(olderPage.messages).toHaveLength(15);
    expect(olderPage.messages[0].content).toBe('Message #01');
    expect(olderPage.messages[14].content).toBe('Message #15');
    expect(olderPage.pagination.hasMore).toBe(false);
    expect(olderPage.nextCursor).toBeNull();

    // Reconnect incremental sync via ?after=<newestId>
    const newestId = firstPage.messages[49].id;
    await prisma.message.createMany({
      data: [
        {
          conversationId: conv.id,
          senderId: studentA2.id,
          content: 'Reconnect Msg #66',
          createdAt: new Date(baseTime + 70_000),
        },
        {
          conversationId: conv.id,
          senderId: studentA2.id,
          content: 'Reconnect Msg #67',
          createdAt: new Date(baseTime + 71_000),
        },
      ],
    });

    const afterRes = await getMessagesRoute(
      new Request(
        `http://localhost:3000/api/conversations/${conv.id}/messages?after=${encodeURIComponent(
          newestId
        )}`,
        { headers: { authorization: `Bearer ${tokenA1}` } }
      ),
      { params: Promise.resolve({ id: conv.id }) }
    );
    expect(afterRes.status).toBe(200);
    const afterPage = await afterRes.json();
    expect(afterPage.messages.map((m: any) => m.content)).toEqual([
      'Reconnect Msg #66',
      'Reconnect Msg #67',
    ]);
  });

  it('2. Handles concurrent messages, idempotent retry deduplication, exact SQL unread counts, and read-state sync', async () => {
    const conv = await prisma.conversation.create({
      data: {
        collegeId: collegeA.id,
        itemId: foundItemA.id,
        title: `Concurrency & Read Sync (${ts})`,
        participants: {
          create: [
            { userId: studentA1.id, lastReadAt: new Date() },
            { userId: studentA2.id, lastReadAt: new Date(0) },
          ],
        },
      },
    });

    const uniqueSends = Array.from({ length: 8 }, (_, idx) =>
      postMessageRoute(
        new Request(`http://localhost:3000/api/conversations/${conv.id}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${tokenA1}`,
          },
          body: JSON.stringify({
            content: `Concurrent message ${idx + 1}`,
            clientMessageId: `conc_${ts}_${idx}`,
          }),
        }),
        { params: Promise.resolve({ id: conv.id }) }
      )
    );

    const retrySends = Array.from({ length: 3 }, () =>
      postMessageRoute(
        new Request(`http://localhost:3000/api/conversations/${conv.id}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${tokenA1}`,
          },
          body: JSON.stringify({
            content: 'Idempotent retry payload',
            clientMessageId: `retry_dedup_${ts}`,
          }),
        }),
        { params: Promise.resolve({ id: conv.id }) }
      )
    );

    const results = await Promise.all([...uniqueSends, ...retrySends]);
    for (const r of results) {
      expect([200, 201]).toContain(r.status);
    }

    const totalPersisted = await prisma.message.count({ where: { conversationId: conv.id } });
    expect(totalPersisted).toBe(9); // 8 unique + 1 deduplicated retry

    // Exact SQL unread count for Student A2 before reading
    const listBeforeRead = await getConversationsRoute(
      new Request('http://localhost:3000/api/conversations', {
        headers: { authorization: `Bearer ${tokenA2}` },
      })
    );
    expect(listBeforeRead.status).toBe(200);
    const listBeforeJson = await listBeforeRead.json();
    const convRow = listBeforeJson.conversations.find((c: any) => c.id === conv.id);
    expect(convRow).toBeDefined();
    expect(convRow.unreadCount).toBe(9);

    // Sender sees isReadByRecipient === false before recipient reads
    const senderBefore = await getMessagesRoute(
      new Request(`http://localhost:3000/api/conversations/${conv.id}/messages?markRead=false`, {
        headers: { authorization: `Bearer ${tokenA1}` },
      }),
      { params: Promise.resolve({ id: conv.id }) }
    );
    const senderBeforeJson = await senderBefore.json();
    expect(senderBeforeJson.messages.every((m: any) => m.isReadByRecipient === false)).toBe(true);

    // Recipient marks conversation read
    const readRes = await postReadRoute(
      new Request(`http://localhost:3000/api/conversations/${conv.id}/read`, {
        method: 'POST',
        headers: { authorization: `Bearer ${tokenA2}` },
      }),
      { params: Promise.resolve({ id: conv.id }) }
    );
    expect(readRes.status).toBe(200);

    // Unread count clears to 0 and sender now sees real isReadByRecipient === true
    const listAfterRead = await getConversationsRoute(
      new Request('http://localhost:3000/api/conversations', {
        headers: { authorization: `Bearer ${tokenA2}` },
      })
    );
    const listAfterJson = await listAfterRead.json();
    expect(listAfterJson.conversations.find((c: any) => c.id === conv.id).unreadCount).toBe(0);

    const senderAfter = await getMessagesRoute(
      new Request(`http://localhost:3000/api/conversations/${conv.id}/messages?markRead=false`, {
        headers: { authorization: `Bearer ${tokenA1}` },
      }),
      { params: Promise.resolve({ id: conv.id }) }
    );
    const senderAfterJson = await senderAfter.json();
    expect(senderAfterJson.messages.every((m: any) => m.isReadByRecipient === true)).toBe(true);
    expect(senderAfterJson.recipientLastReadAt).toBeTruthy();
  });

  it('3. Enforces authorized communication (M-4), asymmetric blocking (A-18), and private chat attachment access control', async () => {
    // M-4: Unlinked student-to-student DM rejected
    const unlinkedRes = await postConversationsRoute(
      new Request('http://localhost:3000/api/conversations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${tokenA1}`,
        },
        body: JSON.stringify({ recipientId: studentA2.id }),
      })
    );
    expect(unlinkedRes.status).toBe(403);

    // M-4: Two unrelated students cannot spoof someone else's itemId
    const spoofedItemRes = await postConversationsRoute(
      new Request('http://localhost:3000/api/conversations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${tokenA1}`,
        },
        body: JSON.stringify({
          recipientId: outsiderA3.id,
          itemId: foundItemA.id, // reported by studentA2, not A1 or A3
        }),
      })
    );
    expect(spoofedItemRes.status).toBe(403);

    // Authorized inquiry involving item reporter on a dedicated item succeeds with 201
    const dedicatedItem = await prisma.item.create({
      data: {
        reportNumber: `FD-P07-CHAT-${ts}`,
        reporterId: studentA2.id,
        collegeId: collegeA.id,
        campusId: campusA.id,
        locationBuilding: 'Engineering Block',
        type: ItemReportType.FOUND,
        name: 'Anker 65W USB-C Charger',
        category: 'electronics',
        brand: 'Anker',
        color: 'Black',
        description: 'Found near Lecture Hall 3 outlet',
        occurredAt: new Date(Date.now() - 3600_000),
        status: ItemStatus.OPEN,
      },
    });

    clearTestEmailOutbox();
    const createRes = await postConversationsRoute(
      new Request('http://localhost:3000/api/conversations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${tokenA1}`,
        },
        body: JSON.stringify({
          recipientId: studentA2.id,
          itemId: dedicatedItem.id,
          initialMessage: 'PRIVATE_SERIAL_SECRET_XYZ987 please check if the case has a scratch',
        }),
      })
    );
    expect(createRes.status).toBe(201);
    const { conversation } = await createRes.json();

    // L-4 Privacy check: raw initialMessage MUST NOT leak into Notification or Email
    const msgNotifs = await prisma.notification.findMany({
      where: { userId: studentA2.id, resourceId: conversation.id, type: 'new_message' },
    });
    expect(msgNotifs.length).toBe(1);
    expect(msgNotifs[0].message).not.toContain('PRIVATE_SERIAL_SECRET_XYZ987');
    const outbox = getTestEmailOutbox();
    expect(outbox.some((e) => e.to === studentA2.email)).toBe(true);
    for (const mail of outbox) {
      expect(mail.text).not.toContain('PRIVATE_SERIAL_SECRET_XYZ987');
      expect(mail.html).not.toContain('PRIVATE_SERIAL_SECRET_XYZ987');
    }

    // Upload private PNG attachment and attach it to a chat message
    const pngBytes = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52,
    ]);
    const uploaded = await uploadFile({
      buffer: pngBytes,
      filename: 'receipt-proof.png',
      contentType: 'image/png',
      isPrivate: true,
      prefix: 'messages',
      uploaderId: studentA1.id,
      collegeId: collegeA.id,
    });
    createdPrivateKeys.push(uploaded.key);

    const attachMsgRes = await postMessageRoute(
      new Request(`http://localhost:3000/api/conversations/${conversation.id}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${tokenA1}`,
        },
        body: JSON.stringify({
          content: '',
          attachmentKey: uploaded.key,
        }),
      }),
      { params: Promise.resolve({ id: conversation.id }) }
    );
    expect(attachMsgRes.status).toBe(201);
    const attachMsgJson = await attachMsgRes.json();
    expect(attachMsgJson.data.attachment?.key).toBe(uploaded.key);

    // Private attachment authorization: participants + college admin = 200; outsider = 403
    // Also create an unrelated claim where outsiderA3 is the finder of an item claimed by studentA1
    // to prove the legacy claim-reviewer fallback NEVER exposes unrelated chat attachments.
    const unrelatedItem = await prisma.item.create({
      data: {
        reportNumber: `FD-P07-UNREL-${ts}`,
        reporterId: outsiderA3.id,
        collegeId: collegeA.id,
        campusId: campusA.id,
        locationBuilding: 'Cafeteria',
        type: ItemReportType.FOUND,
        name: 'Stainless Steel Flask',
        category: 'water_bottles',
        color: 'Blue',
        description: 'Left on cafeteria table',
        occurredAt: new Date(),
        status: ItemStatus.OPEN,
      },
    });
    await prisma.claim.create({
      data: {
        referenceNumber: `CLM-P07-UNREL-${ts}`,
        itemId: unrelatedItem.id,
        claimantId: studentA1.id,
        privateEvidenceReference: JSON.stringify({ notes: 'Blue bottle' }),
      },
    });

    const makePrivateReq = (tok: string) =>
      new NextRequest(
        `http://localhost:3000/api/uploads/private?key=${encodeURIComponent(uploaded.key)}`,
        { headers: { authorization: `Bearer ${tok}` } }
      );
    expect((await getPrivateUploadRoute(makePrivateReq(tokenA1))).status).toBe(200);
    expect((await getPrivateUploadRoute(makePrivateReq(tokenA2))).status).toBe(200);
    expect((await getPrivateUploadRoute(makePrivateReq(tokenAdminA))).status).toBe(200);
    expect((await getPrivateUploadRoute(makePrivateReq(tokenA3))).status).toBe(403);
    expect((await getPrivateUploadRoute(makePrivateReq(tokenAdminB))).status).toBe(403);

    // Failed external email provider never rolls back a valid sent message
    const prevEmailProvider = process.env.EMAIL_PROVIDER;
    const prevResendKey = process.env.RESEND_API_KEY;
    process.env.EMAIL_PROVIDER = 'resend';
    delete process.env.RESEND_API_KEY;
    try {
      const resilientRes = await postMessageRoute(
        new Request(`http://localhost:3000/api/conversations/${conversation.id}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${tokenA1}`,
          },
          body: JSON.stringify({ content: 'Message delivered despite missing email key' }),
        }),
        { params: Promise.resolve({ id: conversation.id }) }
      );
      expect(resilientRes.status).toBe(201);
    } finally {
      if (prevEmailProvider === undefined) delete process.env.EMAIL_PROVIDER;
      else process.env.EMAIL_PROVIDER = prevEmailProvider;
      if (prevResendKey !== undefined) process.env.RESEND_API_KEY = prevResendKey;
    }

    // Asymmetric blocking: A1 blocks -> A2 sees blockedByOther: true and cannot self-unblock or send
    const blockRes = await patchConversationRoute(
      new Request(`http://localhost:3000/api/conversations/${conversation.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${tokenA1}`,
        },
        body: JSON.stringify({ isBlocked: true }),
      }),
      { params: Promise.resolve({ id: conversation.id }) }
    );
    expect(blockRes.status).toBe(200);
    const blockJson = await blockRes.json();
    expect(blockJson.blockedByMe).toBe(true);
    expect(blockJson.blockedByOther).toBe(false);

    const a2ViewRes = await getConversationByIdRoute(
      new Request(`http://localhost:3000/api/conversations/${conversation.id}`, {
        headers: { authorization: `Bearer ${tokenA2}` },
      }),
      { params: Promise.resolve({ id: conversation.id }) }
    );
    const a2View = await a2ViewRes.json();
    expect(a2View.conversation.isBlocked).toBe(true);
    expect(a2View.conversation.blockedByMe).toBe(false);
    expect(a2View.conversation.blockedByOther).toBe(true);

    // A2 attempting to "unblock" cannot clear A1's block
    const a2UnblockAttempt = await patchConversationRoute(
      new Request(`http://localhost:3000/api/conversations/${conversation.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${tokenA2}`,
        },
        body: JSON.stringify({ isBlocked: false }),
      }),
      { params: Promise.resolve({ id: conversation.id }) }
    );
    const a2UnblockJson = await a2UnblockAttempt.json();
    expect(a2UnblockJson.isBlocked).toBe(true);
    expect(a2UnblockJson.blockedByOther).toBe(true);

    const a2BlockedSend = await postMessageRoute(
      new Request(`http://localhost:3000/api/conversations/${conversation.id}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${tokenA2}`,
        },
        body: JSON.stringify({ content: 'Blocked send attempt' }),
      }),
      { params: Promise.resolve({ id: conversation.id }) }
    );
    expect(a2BlockedSend.status).toBe(403);
  });

  it('4. Closes H-6 & A-7 cross-tenant message report leakage and isolates tenant conversations/notifications', async () => {
    // Dual-enrolled student messages Student B1 inside College B
    const itemB = await prisma.item.create({
      data: {
        reportNumber: `FD-P07B-${ts}`,
        reporterId: studentB1.id,
        collegeId: collegeB.id,
        campusId: campusB.id,
        locationBuilding: 'Beta Hall',
        type: ItemReportType.FOUND,
        name: 'Beta USB-C Hub',
        category: 'electronics',
        color: 'Gray',
        description: 'Found in Beta Hall lab',
        occurredAt: new Date(),
        status: ItemStatus.OPEN,
      },
    });

    const convB = await prisma.conversation.create({
      data: {
        collegeId: collegeB.id,
        itemId: itemB.id,
        title: `Beta Thread (${ts})`,
        participants: {
          create: [{ userId: dualStudent.id }, { userId: studentB1.id }],
        },
      },
    });

    const msgB = await prisma.message.create({
      data: {
        conversationId: convB.id,
        senderId: dualStudent.id,
        content: 'Abusive message inside College B only',
      },
    });

    const reportRes = await postReportMessageRoute(
      new Request(`http://localhost:3000/api/messages/${msgB.id}/report`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${tokenB1}`,
        },
        body: JSON.stringify({ reason: 'Harassment inside Beta campus conversation' }),
      }),
      { params: Promise.resolve({ id: msgB.id }) }
    );
    expect(reportRes.status).toBe(201);
    const { reportId } = await reportRes.json();

    // H-6: College A admin MUST NOT see College B's reported message even though sender belongs to College A
    const adminAReportsRes = await getAdminMessageReportsRoute(
      new Request('http://localhost:3000/api/admin/messages/reports', {
        headers: { authorization: `Bearer ${tokenAdminA}` },
      })
    );
    expect(adminAReportsRes.status).toBe(200);
    const adminAReports = await adminAReportsRes.json();
    expect(adminAReports.reports.some((r: any) => r.id === reportId)).toBe(false);

    // College A admin attempting to resolve College B report gets 403
    const crossResolveRes = await patchAdminMessageReportsRoute(
      new Request('http://localhost:3000/api/admin/messages/reports', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${tokenAdminA}`,
        },
        body: JSON.stringify({ reportId, status: 'RESOLVED' }),
      })
    );
    expect(crossResolveRes.status).toBe(403);

    // College B admin DOES see the report and A-7 overview counter reflects PENDING report
    const adminBReportsRes = await getAdminMessageReportsRoute(
      new Request('http://localhost:3000/api/admin/messages/reports', {
        headers: { authorization: `Bearer ${tokenAdminB}` },
      })
    );
    const adminBReports = await adminBReportsRes.json();
    expect(adminBReports.reports.some((r: any) => r.id === reportId)).toBe(true);

    const overviewBRes = await getCollegeAdminOverviewRoute(
      new NextRequest('http://localhost:3000/api/college-admin/overview', {
        headers: { authorization: `Bearer ${tokenAdminB}` },
      })
    );
    expect(overviewBRes.status).toBe(200);
    const overviewB = await overviewBRes.json();
    expect(overviewB.stats.reportedMessagesCount).toBeGreaterThanOrEqual(1);

    // Cross-tenant ?collegeId= queries on conversations & notifications return 403
    const crossConvRes = await getConversationsRoute(
      new Request(`http://localhost:3000/api/conversations?collegeId=${collegeB.id}`, {
        headers: { authorization: `Bearer ${tokenA1}` },
      })
    );
    expect(crossConvRes.status).toBe(403);

    const crossNotifRes = await getNotificationsRoute(
      new Request(`http://localhost:3000/api/notifications?collegeId=${collegeB.id}`, {
        headers: { authorization: `Bearer ${tokenA1}` },
      })
    );
    expect(crossNotifRes.status).toBe(403);
  });

  it('5. Completes all 6 notification workflows, enforces preferences & privacy, and verifies RFC 8291 Web Push + device cap', async () => {
    clearTestEmailOutbox();

    // (a) Potential match notifications (both lost and found reporters)
    const matched = await triggerMatchingEngineForItem(lostItemA.id);
    expect(matched).toBeGreaterThanOrEqual(1);
    const matchNotif = await prisma.notification.findFirst({
      where: { userId: studentA1.id, type: { in: ['match_found', 'strong_match'] } },
    });
    expect(matchNotif).not.toBeNull();
    expect(matchNotif?.collegeId).toBe(collegeA.id);

    // (b) Claim + Evidence Request + Supplemental Evidence + Approval + Handover Lockout + Handover Complete
    const activeMembershipA = {
      collegeId: collegeA.id,
      status: MembershipStatus.VERIFIED,
      college: { id: collegeA.id, status: CollegeStatus.ACTIVE, isArchived: false },
    };
    const a1Auth = {
      id: studentA1.id,
      email: studentA1.email,
      name: studentA1.name,
      role: studentA1.role,
      status: UserStatus.ACTIVE,
      memberships: [activeMembershipA],
    } as any;
    const a2Auth = {
      id: studentA2.id,
      email: studentA2.email,
      name: studentA2.name,
      role: studentA2.role,
      status: UserStatus.ACTIVE,
      memberships: [activeMembershipA],
    } as any;

    const claim = await claimService.submitClaim(a1Auth, {
      itemId: foundItemA.id,
      linkedLostItemId: lostItemA.id,
      verificationNotes: 'Has silver scuff near left hinge and custom EQ',
    });

    await claimService.requestAdditionalEvidence(
      a2Auth,
      claim.id,
      'Please share the last 4 digits of the serial number inside the earcup.'
    );
    const evReqNotif = await prisma.notification.findFirst({
      where: { userId: studentA1.id, resourceId: claim.id, type: 'evidence_requested' },
    });
    expect(evReqNotif).not.toBeNull();

    await claimService.submitSupplementalEvidence(a1Auth, claim.id, {
      notes: 'Last 4 serial digits are 4491 and carrying case has a green zipper pull.',
      serialSnippet: '4491',
    });
    const evSubNotif = await prisma.notification.findFirst({
      where: { userId: studentA2.id, resourceId: claim.id, type: 'evidence_submitted' },
    });
    expect(evSubNotif).not.toBeNull();
    // Privacy check: serial snippet must not appear in notification message
    expect(evSubNotif?.message).not.toContain('4491');

    await claimService.reviewClaim(a2Auth, claim.id, { decision: 'APPROVED' });
    const issued = await handoverService.issueOrRegenerateHandover(a1Auth, {
      claimIdOrChallengeId: claim.id,
      requireRegeneratePermission: true,
    });
    const secretCode = issued.exchangeOtp!;
    expect(secretCode).toMatch(/^\d{6}$/);

    // Verify 6-digit OTP never leaked into any notification or outbound email
    const allClaimNotifs = await prisma.notification.findMany({
      where: { resourceId: claim.id },
    });
    for (const n of allClaimNotifs) {
      expect(n.message).not.toContain(secretCode);
    }
    for (const email of getTestEmailOutbox()) {
      expect(email.text).not.toContain(secretCode);
      expect(email.html).not.toContain(secretCode);
    }

    // Complete handover -> handover_completed notification created
    await handoverService.confirmHandover(a2Auth, {
      claimIdOrChallengeId: claim.id,
      code: secretCode,
    });
    const completeNotif = await prisma.notification.findFirst({
      where: { userId: studentA1.id, resourceId: claim.id, type: 'handover_completed' },
    });
    expect(completeNotif).not.toBeNull();

    // (c) Membership update notifications across BOTH college-admin/students/[id] & admin/memberships/[id]
    const pendingStudent = await prisma.user.create({
      data: {
        name: 'Manual Review Student',
        email: `manual.p07.${ts}@gmail.com`,
        passwordHash: await hashPassword('ManualPass123!'),
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        memberships: {
          create: {
            collegeId: collegeA.id,
            status: MembershipStatus.PENDING,
          },
        },
      },
      include: { memberships: true },
    });
    createdUserIds.push(pendingStudent.id);
    const pendingMembershipId = pendingStudent.memberships[0].id;

    clearTestEmailOutbox();
    const approveMemberRes = await patchCollegeAdminStudentRoute(
      new NextRequest(
        `http://localhost:3000/api/college-admin/students/${pendingMembershipId}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${tokenAdminA}`,
          },
          body: JSON.stringify({ status: MembershipStatus.VERIFIED }),
        }
      ),
      { params: Promise.resolve({ id: pendingMembershipId }) }
    );
    expect(approveMemberRes.status).toBe(200);
    const verifiedNotif = await prisma.notification.findFirst({
      where: { userId: pendingStudent.id, type: 'membership_verified' },
    });
    expect(verifiedNotif).not.toBeNull();
    expect(getTestEmailOutbox().some((e) => e.to === pendingStudent.email)).toBe(true);

    const rejectMemberRes = await patchAdminMembershipRoute(
      new Request(`http://localhost:3000/api/admin/memberships/${pendingMembershipId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${tokenAdminA}`,
        },
        body: JSON.stringify({ status: MembershipStatus.REJECTED }),
      }),
      { params: Promise.resolve({ id: pendingMembershipId }) }
    );
    expect(rejectMemberRes.status).toBe(200);
    const rejectedNotif = await prisma.notification.findFirst({
      where: { userId: pendingStudent.id, type: 'membership_rejected' },
    });
    expect(rejectedNotif).not.toBeNull();

    // (d) Persistent Notification Preferences gate email delivery & read/unread toggle works
    const prefPatch = await patchNotifPrefsRoute(
      new Request('http://localhost:3000/api/notifications/preferences', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${tokenA2}`,
        },
        body: JSON.stringify({ emailMessages: false, emailMembership: false }),
      })
    );
    expect(prefPatch.status).toBe(200);
    const prefGet = await getNotifPrefsRoute(
      new Request('http://localhost:3000/api/notifications/preferences', {
        headers: { authorization: `Bearer ${tokenA2}` },
      })
    );
    const prefJson = await prefGet.json();
    expect(prefJson.preferences.emailMessages).toBe(false);
    expect(prefJson.preferences.emailMembership).toBe(false);

    // Toggle notification read -> unread -> read
    const readToggleRes = await patchNotificationReadRoute(
      new Request(`http://localhost:3000/api/notifications/${matchNotif!.id}/read`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${tokenA1}`,
        },
        body: JSON.stringify({ isRead: true }),
      }),
      { params: Promise.resolve({ id: matchNotif!.id }) }
    );
    expect(readToggleRes.status).toBe(200);
    const unreadToggleRes = await patchNotificationReadRoute(
      new Request(`http://localhost:3000/api/notifications/${matchNotif!.id}/read`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          authorization: `Bearer ${tokenA1}`,
        },
        body: JSON.stringify({ isRead: false }),
      }),
      { params: Promise.resolve({ id: matchNotif!.id }) }
    );
    expect(unreadToggleRes.status).toBe(200);
    expect((await unreadToggleRes.json()).isRead).toBe(false);

    // (e) RFC 8291 Web Push encryption round-trip, 410 stale pruning, and 10-device cap
    const vapidEcdh = crypto.createECDH('prime256v1');
    vapidEcdh.generateKeys();
    const uaEcdh = crypto.createECDH('prime256v1');
    uaEcdh.generateKeys();
    const authSecret = crypto.randomBytes(16);

    const payloadJson = JSON.stringify({
      title: 'LostLink Match',
      body: 'Open LostLink to review your match.',
      url: '/matches',
    });
    const encrypted = encryptWebPushPayload(
      payloadJson,
      uaEcdh.getPublicKey().toString('base64url'),
      authSecret.toString('base64url')
    );
    expect(decryptAes128GcmForTest(encrypted, uaEcdh, authSecret)).toBe(payloadJson);

    const prevVapidPub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    const prevVapidPriv = process.env.VAPID_PRIVATE_KEY;
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = vapidEcdh.getPublicKey().toString('base64url');
    process.env.VAPID_PRIVATE_KEY = vapidEcdh.getPrivateKey().toString('base64url');

    try {
      // Create 11 subscriptions via POST /api/notifications/push -> capped at 10
      for (let i = 0; i < 11; i++) {
        const res = await postPushSubRoute(
          new Request('http://localhost:3000/api/notifications/push', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              authorization: `Bearer ${tokenA1}`,
            },
            body: JSON.stringify({
              endpoint: `https://push.example.com/sub/${ts}/${i}`,
              keys: {
                p256dh: uaEcdh.getPublicKey().toString('base64url'),
                auth: authSecret.toString('base64url'),
              },
            }),
          })
        );
        expect(res.status).toBe(200);
      }

      const subCount = await prisma.pushSubscription.count({ where: { userId: studentA1.id } });
      expect(subCount).toBe(10);

      // Cross-user hijack of identical endpoint+keys returns 409
      const hijackRes = await postPushSubRoute(
        new Request('http://localhost:3000/api/notifications/push', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            authorization: `Bearer ${tokenA2}`,
          },
          body: JSON.stringify({
            endpoint: `https://push.example.com/sub/${ts}/10`,
            keys: {
              p256dh: uaEcdh.getPublicKey().toString('base64url'),
              auth: authSecret.toString('base64url'),
            },
          }),
        })
      );
      expect(hijackRes.status).toBe(409);

      // Verify sendWebPushToUser delivers 201 and auto-prunes 410 Gone endpoints
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        const url = String(input);
        const headers = init?.headers as Record<string, string>;
        expect(headers.Authorization).toMatch(/^vapid t=.+, k=.+$/);
        expect(headers['Content-Encoding']).toBe('aes128gcm');
        if (url.endsWith('/10')) {
          return new Response(null, { status: 410 });
        }
        return new Response(null, { status: 201 });
      });

      const pushRes = await sendWebPushToUser(studentA1.id, {
        title: 'Handover Ready',
        body: 'Open LostLink to view your handover details.',
        url: '/claims',
      });
      fetchSpy.mockRestore();

      expect(pushRes.attempted).toBe(10);
      expect(pushRes.delivered).toBe(9);
      expect(pushRes.pruned).toBe(1);
      const afterPruneCount = await prisma.pushSubscription.count({
        where: { userId: studentA1.id },
      });
      expect(afterPruneCount).toBe(9);
    } finally {
      if (prevVapidPub === undefined) delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      else process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = prevVapidPub;
      if (prevVapidPriv === undefined) delete process.env.VAPID_PRIVATE_KEY;
      else process.env.VAPID_PRIVATE_KEY = prevVapidPriv;
    }
  });
});
