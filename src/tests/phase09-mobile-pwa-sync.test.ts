import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db';
import { createSession, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { SUDO_COOKIE_NAME } from '@/lib/auth/reauth';
import { hashPassword } from '@/lib/auth/password';
import manifest from '@/app/manifest';
import {
  dedupedFetch,
  invalidateSyncTags,
  setSyncUserScope,
  purgeAllClientUserState,
  getSyncCacheStats,
} from '@/lib/sync/clientSync';
import { GET as meGet } from '@/app/api/auth/me/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { GET as usersMeGet, PATCH as usersMePatch } from '@/app/api/users/me/route';
import { GET as itemsGet, POST as itemsPost } from '@/app/api/items/route';
import { GET as itemDetailGet, PATCH as itemDetailPatch } from '@/app/api/items/[id]/route';
import { GET as matchesGet } from '@/app/api/matches/route';
import { POST as dismissMatchPost } from '@/app/api/matches/[id]/dismiss/route';
import { POST as restoreMatchPost } from '@/app/api/matches/[id]/restore/route';
import { POST as claimsPost } from '@/app/api/claims/route';
import { GET as claimDetailGet, PATCH as claimDetailPatch } from '@/app/api/claims/[id]/route';
import { POST as claimEvidencePost } from '@/app/api/claims/[id]/evidence/route';
import { POST as handoverConfirmPost } from '@/app/api/handovers/[id]/confirm/route';
import { GET as conversationsGet, POST as conversationsPost } from '@/app/api/conversations/route';
import {
  GET as messagesGet,
  POST as messagesPost,
} from '@/app/api/conversations/[id]/messages/route';
import { POST as convReadPost } from '@/app/api/conversations/[id]/read/route';
import { GET as notificationsGet } from '@/app/api/notifications/route';
import { PATCH as notificationReadPatch } from '@/app/api/notifications/[id]/read/route';
import {
  GET as notifPrefsGet,
  PATCH as notifPrefsPatch,
} from '@/app/api/notifications/preferences/route';
import {
  CollegeStatus,
  MembershipStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';

function readPngDimensions(filePath: string): { width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  // PNG 8-byte signature + IHDR chunk width (bytes 16..19) and height (bytes 20..23)
  expect(buf.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))).toBe(true);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe('Phase 09 — PWA Hardening (A-11), Client Sync Privacy Purge & 12-Domain Cross-Device Synchronization', () => {
  const suffix = `p09_${Date.now()}`;
  const repoRoot = process.cwd();

  let collegeId = '';
  let campusId = '';
  let ownerUserId = '';
  let finderUserId = '';
  let membershipId = '';
  let desktopOwnerCookie = '';
  let mobileOwnerCookie = '';
  let mobileFinderCookie = '';

  beforeAll(async () => {
    const college = await prisma.college.create({
      data: {
        name: `IILM Cross-Device Test ${suffix}`,
        shortName: 'IILM Sync',
        slug: `iilm-sync-${suffix}`,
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
        name: 'Greater Noida Campus',
        code: `P09_${suffix.slice(-5)}`,
        addressLabel: 'Knowledge Park II, Greater Noida',
        lostFoundDeskRoom: 'Main Security Desk',
        operatingHours: '08:00 - 20:00 IST',
        contactEmail: `desk-${suffix}@test.lostlink.cv`,
      },
    });
    campusId = campus.id;

    const passwordHash = await hashPassword('CrossDevicePass!2026');

    const owner = await prisma.user.create({
      data: {
        name: 'Aarav MultiDevice',
        email: `aarav-${suffix}@test.lostlink.cv`,
        passwordHash,
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        isOnboarded: true,
      },
    });
    ownerUserId = owner.id;

    // Start membership as PENDING so we verify live PENDING -> VERIFIED cross-device sync
    const membership = await prisma.collegeMembership.create({
      data: {
        userId: owner.id,
        collegeId,
        status: MembershipStatus.PENDING,
        studentIdentifier: 'IILM2026P09',
      },
    });
    membershipId = membership.id;

    const finder = await prisma.user.create({
      data: {
        name: 'Diya FinderDevice',
        email: `diya-${suffix}@test.lostlink.cv`,
        passwordHash,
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
    });
    finderUserId = finder.id;

    // Issue TWO simultaneous sessions for the same student (Desktop + Mobile) and one for Finder
    const desktopSession = await createSession(
      owner.id,
      new Request('http://localhost:3000/api/auth/login', {
        headers: { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Chrome/131.0' },
      })
    );
    const mobileSession = await createSession(
      owner.id,
      new Request('http://localhost:3000/api/auth/login', {
        headers: { 'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1' },
      })
    );
    const finderSession = await createSession(
      finder.id,
      new Request('http://localhost:3000/api/auth/login', {
        headers: { 'user-agent': 'Mozilla/5.0 (Linux; Android 15; Pixel 7) Chrome/131.0 Mobile' },
      })
    );

    desktopOwnerCookie = `${SESSION_COOKIE_NAME}=${desktopSession.token}`;
    mobileOwnerCookie = `${SESSION_COOKIE_NAME}=${mobileSession.token}`;
    mobileFinderCookie = `${SESSION_COOKIE_NAME}=${finderSession.token}`;
  });

  afterAll(async () => {
    purgeAllClientUserState();
    await prisma.notification.deleteMany({
      where: { userId: { in: [ownerUserId, finderUserId] } },
    });
    await prisma.notificationPreference.deleteMany({
      where: { userId: { in: [ownerUserId, finderUserId] } },
    });
    await prisma.message.deleteMany({
      where: { senderId: { in: [ownerUserId, finderUserId] } },
    });
    await prisma.conversationParticipant.deleteMany({
      where: { userId: { in: [ownerUserId, finderUserId] } },
    });
    await prisma.conversation.deleteMany({ where: { collegeId } });
    await prisma.handoverChallenge.deleteMany({
      where: { claim: { item: { collegeId } } },
    });
    await prisma.claimStatusHistory.deleteMany({
      where: { claim: { item: { collegeId } } },
    });
    await prisma.claim.deleteMany({ where: { item: { collegeId } } });
    await prisma.match.deleteMany({
      where: { OR: [{ lostItem: { collegeId } }, { foundItem: { collegeId } }] },
    });
    await prisma.itemImage.deleteMany({ where: { item: { collegeId } } });
    await prisma.privateItemEvidence.deleteMany({ where: { item: { collegeId } } });
    await prisma.item.deleteMany({ where: { collegeId } });
    await prisma.studentProfile.deleteMany({
      where: { userId: { in: [ownerUserId, finderUserId] } },
    });
    await prisma.auditLog.deleteMany({
      where: { actorId: { in: [ownerUserId, finderUserId] } },
    });
    await prisma.session.deleteMany({
      where: { userId: { in: [ownerUserId, finderUserId] } },
    });
    await prisma.collegeMembership.deleteMany({ where: { collegeId } });
    await prisma.user.deleteMany({
      where: { id: { in: [ownerUserId, finderUserId] } },
    });
    await prisma.campus.deleteMany({ where: { collegeId } });
    await prisma.college.deleteMany({ where: { id: collegeId } });
  });

  beforeEach(() => {
    purgeAllClientUserState();
  });

  describe('1. PWA Manifest, Binary Icon Verification & Self-Contained Offline Security (A-11)', () => {
    it('exports a valid standalone PWA manifest with honest web-app settings and verified icon PNG dimensions', () => {
      const m = manifest();
      expect(m.id).toBe('/');
      expect(m.start_url).toBe('/');
      expect(m.scope).toBe('/');
      expect(m.display).toBe('standalone');
      expect(m.prefer_related_applications).toBe(false);
      expect(m.background_color).toBe('#F5F3EB');
      expect(m.theme_color).toBe('#163D30');
      expect(Array.isArray(m.shortcuts)).toBe(true);
      expect((m.shortcuts || []).length).toBeGreaterThanOrEqual(4);

      const icons = m.icons || [];
      expect(icons.some((i) => i.purpose === 'maskable' && i.sizes === '512x512')).toBe(true);
      expect(icons.some((i) => i.purpose === 'any' && i.sizes === '192x192')).toBe(true);

      // Verify actual PNG binaries exist and match declared sizes
      expect(readPngDimensions(path.join(repoRoot, 'public/icons/apple-touch-icon.png'))).toEqual({
        width: 180,
        height: 180,
      });
      expect(readPngDimensions(path.join(repoRoot, 'public/icons/icon-192.png'))).toEqual({
        width: 192,
        height: 192,
      });
      expect(readPngDimensions(path.join(repoRoot, 'public/icons/icon-512.png'))).toEqual({
        width: 512,
        height: 512,
      });
      expect(readPngDimensions(path.join(repoRoot, 'public/icons/icon-maskable-512.png'))).toEqual({
        width: 512,
        height: 512,
      });
    });

    it('enforces A-11 invariants in public/sw.js and zero external chunk dependencies in public/offline.html', () => {
      const swPath = path.join(repoRoot, 'public/sw.js');
      const swCode = fs.readFileSync(swPath, 'utf8');

      expect(swCode).toContain("const CACHE_VERSION = 'lostlink-static-v3'");
      expect(swCode).toContain("'/offline.html'");
      expect(swCode).toContain("url.pathname.startsWith('/api/')");
      expect(swCode).toContain("url.pathname.startsWith('/_next/')");
      expect(swCode).toContain("url.searchParams.has('_rsc')");
      expect(swCode).toContain("request.headers.get('RSC') === '1'");
      expect(swCode).toContain("event.data.type === 'SKIP_WAITING'");
      expect(swCode).toContain("event.data.type === 'CLEAR_USER_CACHE'");

      // CRITICAL A-11 check: install listener executable code MUST NOT call self.skipWaiting() unconditionally
      const installBlock = swCode.match(
        /self\.addEventListener\('install'[\s\S]*?self\.addEventListener\('activate'/
      );
      expect(installBlock).toBeTruthy();
      const executableInstallCode = installBlock![0].replace(/\/\/.*$/gm, '');
      expect(executableInstallCode).not.toMatch(/\bself\.skipWaiting\s*\(/);

      // Self-contained public/offline.html MUST have zero external /_next/ CSS or JS dependencies
      const offlineHtmlPath = path.join(repoRoot, 'public/offline.html');
      const offlineHtml = fs.readFileSync(offlineHtmlPath, 'utf8');
      expect(offlineHtml).not.toContain('/_next/');
      expect(offlineHtml).not.toMatch(/<script[^>]+src=/i);
      expect(offlineHtml).not.toMatch(/<link[^>]+rel=["']stylesheet["']/i);
      expect(offlineHtml).toContain('#163d30');
      expect(offlineHtml).toContain('#f5f3eb');
      expect(offlineHtml).toContain('#111713');
      expect(offlineHtml).toContain('You are offline');
      expect(offlineHtml).toContain("window.addEventListener('online'");
    });
  });

  describe('2. Client Sync Deduplication, Tag Invalidation, Account-Switch & Logout Purge', () => {
    it('coalesces concurrent identical GET requests, evicts by tag, and purges memory on user switch', async () => {
      setSyncUserScope('user-alpha');

      let fetchCalls = 0;
      const slowFetcher = async () => {
        fetchCalls += 1;
        await new Promise((r) => setTimeout(r, 25));
        return { unread: 3, owner: 'user-alpha' };
      };

      const [r1, r2, r3] = await Promise.all([
        dedupedFetch('inbox:counts', slowFetcher, { ttlMs: 5000, tags: ['messages'] }),
        dedupedFetch('inbox:counts', slowFetcher, { ttlMs: 5000, tags: ['messages'] }),
        dedupedFetch('inbox:counts', slowFetcher, { ttlMs: 5000, tags: ['messages'] }),
      ]);

      expect(fetchCalls).toBe(1);
      expect(r1).toEqual(r2);
      expect(r2).toEqual(r3);
      expect(getSyncCacheStats().entries).toBe(1);

      // Cached hit within TTL does not refetch
      await dedupedFetch('inbox:counts', slowFetcher, { ttlMs: 5000, tags: ['messages'] });
      expect(fetchCalls).toBe(1);

      // Unrelated tag invalidation preserves messages cache
      invalidateSyncTags(['items'], { broadcast: false });
      expect(getSyncCacheStats().entries).toBe(1);

      // Matching tag invalidation evicts entry immediately
      invalidateSyncTags(['messages'], { broadcast: false });
      expect(getSyncCacheStats().entries).toBe(0);

      // Populate again, then switch user -> cache immediately purged (zero cross-user leakage)
      await dedupedFetch('profile:me', async () => ({ name: 'Alpha' }), {
        ttlMs: 10000,
        tags: ['profile'],
      });
      expect(getSyncCacheStats().entries).toBe(1);

      setSyncUserScope('user-beta');
      expect(getSyncCacheStats().entries).toBe(0);
      expect(getSyncCacheStats().userId).toBe('user-beta');
    });

    it('POST /api/auth/logout revokes DB session and clears both lostlink_session and lostlink_sudo cookies', async () => {
      const tempSession = await createSession(ownerUserId);
      const tempCookie = `${SESSION_COOKIE_NAME}=${tempSession.token}; ${SUDO_COOKIE_NAME}=stale-sudo`;

      const res = await logoutPost(
        new Request('http://localhost:3000/api/auth/logout', {
          method: 'POST',
          headers: { cookie: tempCookie },
        })
      );
      expect(res.status).toBe(200);
      expect(res.headers.get('cache-control')).toContain('no-store');

      const setCookies =
        typeof res.headers.getSetCookie === 'function'
          ? res.headers.getSetCookie().join('; ')
          : res.headers.get('set-cookie') || '';
      expect(setCookies).toContain(`${SESSION_COOKIE_NAME}=`);
      expect(setCookies).toContain(`${SUDO_COOKIE_NAME}=`);
      expect(setCookies).toContain('Max-Age=0');

      // Revoked session resolves to unauthenticated { user: null } on /api/auth/me and 401 on protected APIs
      const verifyRevokedMe = await meGet(
        new Request('http://localhost:3000/api/auth/me', {
          headers: { cookie: `${SESSION_COOKIE_NAME}=${tempSession.token}` },
        })
      );
      expect(verifyRevokedMe.status).toBe(200);
      expect((await verifyRevokedMe.json()).user).toBeNull();

      const verifyRevokedItems = await itemsGet(
        new Request('http://localhost:3000/api/items', {
          headers: { cookie: `${SESSION_COOKIE_NAME}=${tempSession.token}` },
        })
      );
      expect(verifyRevokedItems.status).toBe(401);
    });
  });

  describe('3. Two-Device Authoritative Backend Synchronization Across All 12 Domains', () => {
    it('synchronizes account, membership, reports, photos, matches, claims, handovers, conversations, messages, read states, notification prefs, and profile settings', async () => {
      // Domain 1 & 2: Account & Membership Status (PENDING -> VERIFIED synced across Desktop & Mobile)
      const meBefore = await meGet(
        new Request('http://localhost:3000/api/auth/me', { headers: { cookie: mobileOwnerCookie } })
      );
      expect(meBefore.status).toBe(200);
      const meBeforeJson = await meBefore.json();
      expect(meBeforeJson.user.memberships[0].status).toBe('PENDING');

      await prisma.collegeMembership.update({
        where: { id: membershipId },
        data: { status: MembershipStatus.VERIFIED, verifiedAt: new Date() },
      });

      const meAfter = await meGet(
        new Request('http://localhost:3000/api/auth/me', { headers: { cookie: mobileOwnerCookie } })
      );
      const meAfterJson = await meAfter.json();
      expect(meAfterJson.user.memberships[0].status).toBe('VERIFIED');

      // Domain 12: Profile settings updated on Desktop -> immediately read on Mobile
      const profileUpdateRes = await usersMePatch(
        new Request('http://localhost:3000/api/users/me', {
          method: 'PATCH',
          headers: { cookie: desktopOwnerCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Aarav Synced',
            course: 'B.Tech CSE',
            department: 'School of Engineering',
            currentYear: 3,
          }),
        })
      );
      expect(profileUpdateRes.status).toBe(200);

      const mobileProfileRes = await usersMeGet(
        new Request('http://localhost:3000/api/users/me', { headers: { cookie: mobileOwnerCookie } })
      );
      expect(mobileProfileRes.status).toBe(200);
      const mobileProfile = await mobileProfileRes.json();
      expect(mobileProfile.user.name).toBe('Aarav Synced');
      expect(mobileProfile.user.studentProfile.course).toBe('B.Tech CSE');

      // Domain 11: Notification preferences updated on Mobile -> reflected on Desktop
      const prefPatchRes = await notifPrefsPatch(
        new Request('http://localhost:3000/api/notifications/preferences', {
          method: 'PATCH',
          headers: { cookie: mobileOwnerCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ emailMatches: false, emailHandovers: true }),
        })
      );
      expect(prefPatchRes.status).toBe(200);

      const desktopPrefsRes = await notifPrefsGet(
        new Request('http://localhost:3000/api/notifications/preferences', {
          headers: { cookie: desktopOwnerCookie },
        })
      );
      const desktopPrefs = await desktopPrefsRes.json();
      expect(desktopPrefs.preferences.emailMatches).toBe(false);
      expect(desktopPrefs.preferences.emailHandovers).toBe(true);

      // Domain 3 & 4: Reports & Uploaded Photographs created on Desktop -> visible on Mobile
      const photoUrl = 'https://storage.lostlink.cv/items/p09-watch.jpg';
      const lostCreateRes = await itemsPost(
        new Request('http://localhost:3000/api/items', {
          method: 'POST',
          headers: { cookie: desktopOwnerCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'LOST',
            title: `Casio Matte Watch ${suffix}`,
            category: 'electronics',
            brand: 'Casio',
            color: 'Matte Black',
            description: 'Black resin digital Casio wristwatch lost near Central Library reading table.',
            collegeId,
            campusId,
            locationDescription: 'Central Library',
            dateIncident: '2026-10-14',
            images: [{ url: photoUrl, isPrimary: true }],
          }),
        })
      );
      expect(lostCreateRes.status).toBe(201);
      const lostItem = (await lostCreateRes.json()).item;

      // Mobile immediately sees the report and uploaded photograph
      const mobileItemRes = await itemDetailGet(
        new Request(`http://localhost:3000/api/items/${lostItem.id}`, {
          headers: { cookie: mobileOwnerCookie },
        }),
        { params: Promise.resolve({ id: lostItem.id }) }
      );
      expect(mobileItemRes.status).toBe(200);
      const mobileItem = (await mobileItemRes.json()).item;
      expect(mobileItem.name || mobileItem.title).toContain(`Casio Matte Watch ${suffix}`);
      expect(
        mobileItem.images.some((img: any) => (typeof img === 'string' ? img : img.url) === photoUrl)
      ).toBe(true);

      // Edit on Mobile -> reflected on Desktop directory search
      const mobileEditRes = await itemDetailPatch(
        new Request(`http://localhost:3000/api/items/${lostItem.id}`, {
          method: 'PATCH',
          headers: { cookie: mobileOwnerCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ locationSpecifics: 'Quiet Reading Desk 4' }),
        }),
        { params: Promise.resolve({ id: lostItem.id }) }
      );
      expect(mobileEditRes.status).toBe(200);

      const desktopListRes = await itemsGet(
        new Request(`http://localhost:3000/api/items?collegeId=${collegeId}&search=${suffix}`, {
          headers: { cookie: desktopOwnerCookie },
        })
      );
      const desktopList = await desktopListRes.json();
      expect(desktopList.items.some((i: any) => i.id === lostItem.id)).toBe(true);

      // Domain 5: Finder posts matching Found item -> Match generated -> Dismissed on Mobile -> Synced on Desktop -> Restored
      const foundCreateRes = await itemsPost(
        new Request('http://localhost:3000/api/items', {
          method: 'POST',
          headers: { cookie: mobileFinderCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'FOUND',
            title: `Casio Black Digital Watch ${suffix}`,
            category: 'electronics',
            brand: 'Casio',
            color: 'Matte Black',
            description: 'Found matte black Casio digital wristwatch on Central Library reading desk.',
            collegeId,
            campusId,
            locationDescription: 'Central Library',
            dateIncident: '2026-10-14',
          }),
        })
      );
      expect(foundCreateRes.status).toBe(201);
      const foundItem = (await foundCreateRes.json()).item;

      const desktopMatchesRes = await matchesGet(
        new Request(`http://localhost:3000/api/matches?collegeId=${collegeId}`, {
          headers: { cookie: desktopOwnerCookie },
        })
      );
      expect(desktopMatchesRes.status).toBe(200);
      const desktopMatches = (await desktopMatchesRes.json()).matches;
      const targetMatch = desktopMatches.find(
        (m: any) => m.lostItem.id === lostItem.id && m.foundItem.id === foundItem.id
      );
      expect(targetMatch).toBeTruthy();

      const dismissRes = await dismissMatchPost(
        new NextRequest(`http://localhost:3000/api/matches/${targetMatch.id}/dismiss`, {
          method: 'POST',
          headers: { cookie: mobileOwnerCookie },
        }),
        { params: Promise.resolve({ id: targetMatch.id }) }
      );
      expect(dismissRes.status).toBe(200);

      const desktopAfterDismiss = await (
        await matchesGet(
          new Request(
            `http://localhost:3000/api/matches?collegeId=${collegeId}&includeDismissed=true`,
            { headers: { cookie: desktopOwnerCookie } }
          )
        )
      ).json();
      const dismissedEntry = desktopAfterDismiss.matches.find((m: any) => m.id === targetMatch.id);
      expect(dismissedEntry.status).toBe('DISMISSED');

      const restoreRes = await restoreMatchPost(
        new NextRequest(`http://localhost:3000/api/matches/${targetMatch.id}/restore`, {
          method: 'POST',
          headers: { cookie: desktopOwnerCookie },
        }),
        { params: Promise.resolve({ id: targetMatch.id }) }
      );
      expect(restoreRes.status).toBe(200);

      // Domain 6 & 7: Claim submitted on Mobile -> Supplemental proof on Desktop -> Approved & Handover confirmed -> Synced everywhere
      const claimRes = await claimsPost(
        new Request('http://localhost:3000/api/claims', {
          method: 'POST',
          headers: { cookie: mobileOwnerCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            itemId: foundItem.id,
            linkedLostItemId: lostItem.id,
            verificationNotes: 'Initials scratched lightly near clasp.',
          }),
        })
      );
      expect(claimRes.status).toBe(201);
      const claimId = (await claimRes.json()).claim.id;

      const evidenceRes = await claimEvidencePost(
        new Request(`http://localhost:3000/api/claims/${claimId}/evidence`, {
          method: 'POST',
          headers: { cookie: desktopOwnerCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            notes: 'Alarm set to 06:45 AM daily.',
            serialSnippet: '912W',
          }),
        }),
        { params: Promise.resolve({ id: claimId }) }
      );
      expect(evidenceRes.status).toBe(200);

      const approveRes = await claimDetailPatch(
        new Request(`http://localhost:3000/api/claims/${claimId}`, {
          method: 'PATCH',
          headers: { cookie: mobileFinderCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'APPROVED', reviewNotes: 'Clasp detail verified' }),
        }),
        { params: Promise.resolve({ id: claimId }) }
      );
      expect(approveRes.status).toBe(200);

      // Owner reads single-use handover code on Mobile
      const mobileClaimRes = await claimDetailGet(
        new Request(`http://localhost:3000/api/claims/${claimId}`, {
          headers: { cookie: mobileOwnerCookie },
        }),
        { params: Promise.resolve({ id: claimId }) }
      );
      const mobileClaim = (await mobileClaimRes.json()).claim;
      expect(mobileClaim.handoverCode).toMatch(/^\d{6}$/);

      // Finder confirms handover -> Desktop immediately sees RETURNED status
      const confirmRes = await handoverConfirmPost(
        new Request(`http://localhost:3000/api/handovers/${claimId}/confirm`, {
          method: 'POST',
          headers: { cookie: mobileFinderCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: mobileClaim.handoverCode }),
        }),
        { params: Promise.resolve({ id: claimId }) }
      );
      expect(confirmRes.status).toBe(200);

      const desktopClaimFinal = await (
        await claimDetailGet(
          new Request(`http://localhost:3000/api/claims/${claimId}`, {
            headers: { cookie: desktopOwnerCookie },
          }),
          { params: Promise.resolve({ id: claimId }) }
        )
      ).json();
      expect(desktopClaimFinal.claim.status).toBe('RETURNED');

      // Domain 8, 9 & 10: Conversations, Messages & Read States synced across devices
      const convCreateRes = await conversationsPost(
        new Request('http://localhost:3000/api/conversations', {
          method: 'POST',
          headers: { cookie: mobileFinderCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            recipientId: ownerUserId,
            claimId,
            initialMessage: 'I am at the Main Security Desk now.',
          }),
        })
      );
      expect([200, 201]).toContain(convCreateRes.status);
      const conversationId = (await convCreateRes.json()).conversation.id;

      // Desktop sees 1 unread message
      const desktopConvsBefore = await (
        await conversationsGet(
          new Request('http://localhost:3000/api/conversations', {
            headers: { cookie: desktopOwnerCookie },
          })
        )
      ).json();
      expect(desktopConvsBefore.totalUnread).toBeGreaterThanOrEqual(1);

      // Mobile marks conversation read -> Desktop immediately sees 0 unread
      const readRes = await convReadPost(
        new Request(`http://localhost:3000/api/conversations/${conversationId}/read`, {
          method: 'POST',
          headers: { cookie: mobileOwnerCookie },
        }),
        { params: Promise.resolve({ id: conversationId }) }
      );
      expect(readRes.status).toBe(200);

      const desktopConvsAfter = await (
        await conversationsGet(
          new Request('http://localhost:3000/api/conversations', {
            headers: { cookie: desktopOwnerCookie },
          })
        )
      ).json();
      const syncedConv = desktopConvsAfter.conversations.find((c: any) => c.id === conversationId);
      expect(syncedConv.unreadCount).toBe(0);

      // Desktop sends reply -> Mobile fetches thread and sees it
      const replyText = `Thanks, heading down now ${suffix}`;
      const sendRes = await messagesPost(
        new Request(`http://localhost:3000/api/conversations/${conversationId}/messages`, {
          method: 'POST',
          headers: { cookie: desktopOwnerCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ content: replyText, clientMessageId: `cmsg_${suffix}` }),
        }),
        { params: Promise.resolve({ id: conversationId }) }
      );
      expect(sendRes.status).toBe(201);

      const mobileMsgs = await (
        await messagesGet(
          new Request(`http://localhost:3000/api/conversations/${conversationId}/messages`, {
            headers: { cookie: mobileOwnerCookie },
          }),
          { params: Promise.resolve({ id: conversationId }) }
        )
      ).json();
      expect(mobileMsgs.messages.some((m: any) => m.content === replyText)).toBe(true);

      // Notification read state synced across Mobile -> Desktop
      const desktopNotifsBefore = await (
        await notificationsGet(
          new Request('http://localhost:3000/api/notifications', {
            headers: { cookie: desktopOwnerCookie },
          })
        )
      ).json();
      const firstUnreadNotif = desktopNotifsBefore.notifications.find((n: any) => !n.isRead);
      expect(firstUnreadNotif).toBeTruthy();

      const markNotifRes = await notificationReadPatch(
        new Request(`http://localhost:3000/api/notifications/${firstUnreadNotif.id}/read`, {
          method: 'PATCH',
          headers: { cookie: mobileOwnerCookie, 'Content-Type': 'application/json' },
          body: JSON.stringify({ isRead: true }),
        }),
        { params: Promise.resolve({ id: firstUnreadNotif.id }) }
      );
      expect(markNotifRes.status).toBe(200);

      const desktopNotifsAfter = await (
        await notificationsGet(
          new Request('http://localhost:3000/api/notifications', {
            headers: { cookie: desktopOwnerCookie },
          })
        )
      ).json();
      const updatedNotif = desktopNotifsAfter.notifications.find(
        (n: any) => n.id === firstUnreadNotif.id
      );
      expect(updatedNotif.isRead).toBe(true);
    });
  });
});
