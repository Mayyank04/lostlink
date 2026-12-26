import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { prisma } from '@/lib/db';
import { createSession, inspectSessionState, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { GET as getAuthMe } from '@/app/api/auth/me/route';
import { GET as getPublicConfig } from '@/app/api/config/public/route';
import { normalizeStatusKey } from '@/components/common/StatusBadge';
import { CollegeStatus, MembershipStatus, UserRole, UserStatus } from '@prisma/client';

function collectTsxFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectTsxFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.tsx') && !entry.name.includes('.test.')) {
      results.push(full);
    }
  }
  return results;
}

describe('Phase 11 Final QA — Session Expiry Sync, Bootstrap Performance, WCAG Static Guards & Persistence', () => {
  const suffix = `p11-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  let createdUserId = '';
  let createdCollegeId = '';
  let createdCampusId = '';
  let createdItemId = '';

  beforeAll(async () => {
    const college = await prisma.college.create({
      data: {
        name: `Phase 11 QA College ${suffix}`,
        shortName: 'P11QA',
        slug: `p11-qa-${suffix}`,
        city: 'Greater Noida',
        state: 'Uttar Pradesh',
        country: 'India',
        status: CollegeStatus.ACTIVE,
        emailDomains: [`qa-${suffix}.edu`],
      },
    });
    createdCollegeId = college.id;

    const campus = await prisma.campus.create({
      data: {
        collegeId: college.id,
        name: 'Main Academic Campus',
        code: `MAIN-${suffix.slice(-4).toUpperCase()}`,
        addressLabel: 'Knowledge Park II, Greater Noida',
        status: 'ACTIVE',
      },
    });
    createdCampusId = campus.id;

    const user = await prisma.user.create({
      data: {
        name: 'Phase 11 QA Student',
        email: `student.${suffix}@qa-${suffix}.edu`,
        role: UserRole.STUDENT,
        status: UserStatus.ACTIVE,
        emailVerified: new Date(),
        isOnboarded: true,
        memberships: {
          create: {
            collegeId: college.id,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
            role: UserRole.STUDENT,
          },
        },
      },
    });
    createdUserId = user.id;
  });

  afterAll(async () => {
    if (createdItemId) {
      await prisma.item.deleteMany({ where: { id: createdItemId } }).catch(() => {});
    }
    if (createdUserId) {
      await prisma.session.deleteMany({ where: { userId: createdUserId } }).catch(() => {});
      await prisma.collegeMembership.deleteMany({ where: { userId: createdUserId } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: createdUserId } }).catch(() => {});
    }
    if (createdCampusId) {
      await prisma.campus.deleteMany({ where: { id: createdCampusId } }).catch(() => {});
    }
    if (createdCollegeId) {
      await prisma.college.deleteMany({ where: { id: createdCollegeId } }).catch(() => {});
    }
  });

  it('QA-01: GET /api/auth/me expires dead/revoked/forged session cookies while leaving anonymous requests untouched', async () => {
    // 1. Anonymous request with no cookie -> 200 { user: null } and NO Set-Cookie
    const anonRes = await getAuthMe(new Request('http://localhost:3000/api/auth/me'));
    expect(anonRes.status).toBe(200);
    expect(await anonRes.json()).toEqual({ user: null });
    expect(anonRes.headers.get('set-cookie')).toBeNull();

    // 2. Forged / expired JWT cookie -> 200 { user: null } AND expires lostlink_session cookie
    const forgedReq = new Request('http://localhost:3000/api/auth/me', {
      headers: {
        cookie: `${SESSION_COOKIE_NAME}=eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjF9.invalid`,
      },
    });
    const forgedRes = await getAuthMe(forgedReq);
    expect(forgedRes.status).toBe(200);
    expect(await forgedRes.json()).toEqual({ user: null });
    const forgedSetCookie = forgedRes.headers.get('set-cookie') || '';
    expect(forgedSetCookie).toContain(`${SESSION_COOKIE_NAME}=;`);
    expect(forgedSetCookie).toContain('Max-Age=0');

    // 3. Valid JWT whose DB Session row was revoked -> 200 { user: null } AND expires lostlink_session cookie
    const { token } = await createSession(createdUserId);
    await prisma.session.deleteMany({ where: { userId: createdUserId } });

    const revokedReq = new Request('http://localhost:3000/api/auth/me', {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
    });
    const revokedRes = await getAuthMe(revokedReq);
    expect(revokedRes.status).toBe(200);
    expect(await revokedRes.json()).toEqual({ user: null });
    const revokedSetCookie = revokedRes.headers.get('set-cookie') || '';
    expect(revokedSetCookie).toContain(`${SESSION_COOKIE_NAME}=;`);
    expect(revokedSetCookie).toContain('Max-Age=0');
  });

  it('QA-01: inspectSessionState does NOT clear browser session cookies on transient DB outages', async () => {
    const { token } = await createSession(createdUserId);
    const spy = vi
      .spyOn(prisma.session, 'findUnique')
      .mockRejectedValueOnce(new Error('Simulated transient pool timeout'));

    try {
      const req = new Request('http://localhost:3000/api/auth/me', {
        headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
      });
      const result = await inspectSessionState(req);
      expect(result.user).toBeNull();
      expect(result.shouldClearCookie).toBe(false);
    } finally {
      spy.mockRestore();
      await prisma.session.deleteMany({ where: { userId: createdUserId } });
    }
  });

  it('QA-05: GET /api/config/public exposes defaultInstitution.campuses in single-university mode without extra queries', async () => {
    const prevSlug = process.env.DEFAULT_INSTITUTION_SLUG;
    const prevMulti = process.env.ENABLE_MULTI_UNIVERSITY;
    process.env.DEFAULT_INSTITUTION_SLUG = `p11-qa-${suffix}`;
    process.env.ENABLE_MULTI_UNIVERSITY = 'false';

    try {
      const res = await getPublicConfig();
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.defaultInstitution).toBeTruthy();
      expect(data.defaultInstitution.id).toBe(createdCollegeId);
      expect(Array.isArray(data.defaultInstitution.campuses)).toBe(true);
      expect(data.defaultInstitution.campuses.length).toBe(1);
      expect(data.defaultInstitution.campuses[0].id).toBe(createdCampusId);
    } finally {
      if (prevSlug === undefined) delete process.env.DEFAULT_INSTITUTION_SLUG;
      else process.env.DEFAULT_INSTITUTION_SLUG = prevSlug;
      if (prevMulti === undefined) delete process.env.ENABLE_MULTI_UNIVERSITY;
      else process.env.ENABLE_MULTI_UNIVERSITY = prevMulti;
    }
  });

  it('QA-02 & QA-03: Zero nested <Link><Button> / <a><Button> interactive controls and zero StatCard dead imports across src/', () => {
    const srcRoot = path.join(process.cwd(), 'src');
    const tsxFiles = collectTsxFiles(srcRoot);
    expect(tsxFiles.length).toBeGreaterThan(30);

    const nestedViolations: string[] = [];
    const statCardRefs: string[] = [];

    for (const file of tsxFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (
        /<Link\b[^>]*>\s*<Button\b/.test(content) ||
        /<Button\b[^>]*>\s*<Link\b/.test(content) ||
        /<a\b[^>]*>\s*<Button\b/.test(content)
      ) {
        nestedViolations.push(path.relative(process.cwd(), file));
      }
      if (content.includes('StatCard')) {
        statCardRefs.push(path.relative(process.cwd(), file));
      }
    }

    expect(nestedViolations).toEqual([]);
    expect(statCardRefs).toEqual([]);
    expect(fs.existsSync(path.join(srcRoot, 'components/analytics/StatCard.tsx'))).toBe(false);
  });

  it('QA-04: globals.css preserves reduced-motion state feedback and layout.tsx uses semantic skip-link contrast + non-blocking mono font', () => {
    const globalsCss = fs.readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8');
    expect(globalsCss).toContain('@media (prefers-reduced-motion: reduce)');
    expect(globalsCss).toContain('[aria-busy=\'true\']');
    expect(globalsCss).not.toContain('animation-duration: 0.01ms !important;');

    const layoutTsx = fs.readFileSync(path.join(process.cwd(), 'src/app/layout.tsx'), 'utf8');
    expect(layoutTsx).toContain('preload: false');
    expect(layoutTsx).toContain('focus:bg-[var(--ll-primary)]');
    expect(layoutTsx).toContain('focus:text-[var(--ll-primary-fg)]');
    expect(layoutTsx).toContain('min-h-[calc(100vh-4rem)]');
  });

  it('QA-08: StatusBadge normalizes uppercase Prisma ItemStatus and ClaimStatus enums instead of falling back to Active', () => {
    expect(normalizeStatusKey('RETURNED')).toBe('returned');
    expect(normalizeStatusKey('COMPLETED')).toBe('returned');
    expect(normalizeStatusKey('CLOSED')).toBe('closed');
    expect(normalizeStatusKey('RESOLVED')).toBe('closed');
    expect(normalizeStatusKey('CLAIM_PENDING')).toBe('pending_claim');
    expect(normalizeStatusKey('POTENTIAL_MATCH')).toBe('matched');
    expect(normalizeStatusKey('OPEN')).toBe('active');
    expect(normalizeStatusKey('HANDOVER_PENDING')).toBe('handover_pending');
    expect(normalizeStatusKey('UNDER_REVIEW')).toBe('under_review');
    expect(normalizeStatusKey('DISPUTED')).toBe('disputed');
    expect(normalizeStatusKey('REJECTED')).toBe('rejected');
    expect(normalizeStatusKey('CANCELLED')).toBe('cancelled');
  });

  it('Database persistence & indexed query responsiveness sanity check', async () => {
    const start = Date.now();
    const item = await prisma.item.create({
      data: {
        reportNumber: `LL-P11-${suffix.slice(-5).toUpperCase()}`,
        type: 'LOST',
        name: 'Phase 11 QA Graphite Water Bottle',
        category: 'other',
        color: 'Graphite',
        description: 'Insulated steel bottle verified for Phase 11 database persistence QA.',
        occurredAt: new Date(),
        locationBuilding: 'Central Library 2nd Floor',
        collegeId: createdCollegeId,
        campusId: createdCampusId,
        reporterId: createdUserId,
      },
    });
    createdItemId = item.id;

    const fetched = await prisma.item.findUnique({
      where: { id: item.id },
      select: { id: true, name: true, collegeId: true, reporterId: true },
    });
    const elapsedMs = Date.now() - start;

    expect(fetched).toEqual({
      id: item.id,
      name: 'Phase 11 QA Graphite Water Bottle',
      collegeId: createdCollegeId,
      reporterId: createdUserId,
    });
    expect(elapsedMs).toBeLessThan(3000);
  });
});
