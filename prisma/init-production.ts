#!/usr/bin/env tsx
// ==============================================================================
// LOSTLINK — SAFE IDEMPOTENT PRODUCTION INITIALIZATION & IILM REPAIR
//
// Safe to run repeatedly against staging or production databases:
//   - Auto-loads `.env` / `.env.local` without overriding exported shell vars.
//   - NEVER deletes or truncates any existing records.
//   - Creates default PlatformSetting rows ONLY if absent (preserves operator edits).
//   - Reconciles `iilm-university` and `iilm-greater-noida` aliases safely without
//     creating duplicate institutions or breaking foreign keys.
//   - Treats `iilm.edu` as a candidate domain unless APPROVE_IILM_DOMAINS=true is
//     explicitly supplied by an authorized operator after institutional confirmation.
//   - Creates ZERO fake students, ZERO fake reports, ZERO default passwords.
//
// Usage:
//   npm run db:init
//   INIT_COLLEGES="iilm" npm run db:init
//   INIT_COLLEGES="iilm" INIT_IILM_DOMAINS="iilm.edu" APPROVE_IILM_DOMAINS="true" npm run db:init
//   npm run db:repair-iilm
// ==============================================================================

import { loadCliEnv, describeDatabaseTarget } from '../scripts/load-env';
loadCliEnv();

import { PrismaClient, CollegeStatus, DomainStatus } from '@prisma/client';
import { normalizeDatabaseUrl } from '../src/lib/db';

const normalizedDbUrl = normalizeDatabaseUrl(process.env.DATABASE_URL);
const prisma = new PrismaClient(
  normalizedDbUrl ? { datasources: { db: { url: normalizedDbUrl } } } : undefined
);

interface ApprovedCollegeSeedSpec {
  canonicalSlug: string;
  aliasSlugs: string[];
  name: string;
  shortName: string;
  candidateDomains: string[];
  approveDomains: boolean;
  city: string;
  state: string;
  country: string;
  primaryColor: string;
  institutionType: string;
  website: string;
  address: string;
  contactEmail: string;
  campuses: Array<{
    code: string;
    name: string;
    addressLabel: string;
    lostFoundDeskRoom: string;
    operatingHours: string;
    contactEmail: string;
    locations: Array<{
      name: string;
      building: string;
      floorLabel?: string;
      locationType: string;
      hasDesk?: boolean;
    }>;
  }>;
}

function parseIilmDomains(): string[] {
  const raw = (process.env.INIT_IILM_DOMAINS || 'iilm.edu')
    .split(',')
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);
  return raw.length > 0 ? Array.from(new Set(raw)) : ['iilm.edu'];
}

function buildIilmSpec(approveDomains: boolean): ApprovedCollegeSeedSpec {
  const canonicalSlug = (process.env.DEFAULT_INSTITUTION_SLUG || 'iilm-greater-noida')
    .trim()
    .toLowerCase();
  const aliasSlugs = Array.from(
    new Set([canonicalSlug, 'iilm-greater-noida', 'iilm-university'])
  );

  return {
    canonicalSlug,
    aliasSlugs,
    name: 'IILM University, Greater Noida',
    shortName: 'IILM',
    candidateDomains: parseIilmDomains(),
    approveDomains,
    city: 'Greater Noida',
    state: 'Uttar Pradesh',
    country: 'India',
    primaryColor: '#163D30',
    institutionType: 'University',
    website: 'https://iilm.edu',
    address: 'Knowledge Park II, Greater Noida, Uttar Pradesh, India',
    contactEmail: process.env.INIT_IILM_CONTACT_EMAIL || 'support@lostlink.cv',
    campuses: [
      {
        code: 'IILM-GN',
        name: 'Greater Noida Campus',
        addressLabel: 'Greater Noida, Uttar Pradesh (configure exact campus address in University Admin)',
        lostFoundDeskRoom: 'Unconfigured — enter official approved handover desk in University Admin',
        operatingHours: 'Configure official campus desk hours in University Admin',
        contactEmail: process.env.INIT_IILM_CONTACT_EMAIL || 'support@lostlink.cv',
        // Configurable location categories only — NOT official handover desks until confirmed by IILM admin
        locations: [
          { name: 'Security Desk / Lost & Found Office (Configure Official Location)', building: 'Security Desk Category', locationType: 'security_desk', hasDesk: false },
          { name: 'Campus Reception', building: 'Reception Category', locationType: 'reception', hasDesk: false },
          { name: 'Library', building: 'Library Category', locationType: 'library', hasDesk: false },
          { name: 'Academic Buildings & Classrooms', building: 'Academic Area', locationType: 'academic_building', hasDesk: false },
          { name: 'Laboratories', building: 'Laboratory Area', locationType: 'laboratory', hasDesk: false },
          { name: 'Cafeteria / Dining Area', building: 'Cafeteria', locationType: 'cafeteria', hasDesk: false },
          { name: 'Hostel Common Areas', building: 'Hostel Common Area', locationType: 'hostel_common_area', hasDesk: false },
          { name: 'Sports Facilities', building: 'Sports Area', locationType: 'sports_facility', hasDesk: false },
          { name: 'Auditorium', building: 'Auditorium', locationType: 'auditorium', hasDesk: false },
          { name: 'Parking Areas', building: 'Campus Parking', locationType: 'parking_area', hasDesk: false },
        ],
      },
    ],
  };
}

const DEFAULT_PLATFORM_SETTINGS = [
  {
    key: 'maintenanceMode',
    value: 'false',
    description: 'When true, displays a platform maintenance notice to non-admin users.',
    isPublic: true,
  },
  {
    key: 'openRegistration',
    value: 'true',
    description: 'Allows eligible students from approved institutions to register.',
    isPublic: true,
  },
  {
    key: 'requireEmailDomainMatch',
    value: 'true',
    description: 'Requires institutional email domain verification for automatic membership.',
    isPublic: true,
  },
  {
    key: 'defaultMatchThreshold',
    value: '55',
    description: 'Minimum deterministic match score (0-100) to persist a potential match.',
    isPublic: false,
  },
  {
    key: 'maxClaimsPerStudent',
    value: '5',
    description: 'Maximum concurrent active claims permitted per student account.',
    isPublic: false,
  },
  {
    key: 'platformAnnouncement',
    value: '',
    description: 'Optional public banner announcement shown across campus dashboards.',
    isPublic: true,
  },
];

async function initPlatformSettings() {
  let created = 0;
  for (const setting of DEFAULT_PLATFORM_SETTINGS) {
    const existing = await prisma.platformSetting.findUnique({ where: { key: setting.key } });
    if (!existing) {
      await prisma.platformSetting.create({ data: setting });
      created++;
    }
  }
  console.log(
    `[db:init] Platform settings verified (${created} created, ${DEFAULT_PLATFORM_SETTINGS.length - created} preserved).`
  );
}

/**
 * Safely reconciles an existing IILM record across `iilm-greater-noida` and `iilm-university`
 * aliases without creating duplicates or breaking any existing user/item/claim foreign keys.
 */
async function upsertIilmInstitution(spec: ApprovedCollegeSeedSpec) {
  const existingMatches = await prisma.college.findMany({
    where: {
      slug: { in: spec.aliasSlugs },
    },
    orderBy: { createdAt: 'asc' },
  });

  if (existingMatches.length > 1) {
    console.warn(
      `[db:init] WARNING: Found ${existingMatches.length} IILM records (${existingMatches
        .map((c) => `${c.slug}:${c.status}`)
        .join(', ')}). Preserving all records without destructive merge; reconciling primary active record.`
    );
  }

  let college =
    existingMatches.find(
      (c) => c.slug === spec.canonicalSlug && !c.isArchived
    ) ||
    existingMatches.find((c) => !c.isArchived) ||
    existingMatches[0] ||
    null;

  if (!college) {
    college = await prisma.college.create({
      data: {
        name: spec.name,
        shortName: spec.shortName,
        slug: spec.canonicalSlug,
        emailDomains: spec.approveDomains ? spec.candidateDomains : [],
        city: spec.city,
        state: spec.state,
        country: spec.country,
        primaryColor: spec.primaryColor,
        status: CollegeStatus.ACTIVE,
        domainVerificationStatus: spec.approveDomains ? 'VERIFIED' : 'PENDING_VERIFICATION',
        institutionType: spec.institutionType,
        website: spec.website,
        address: spec.address,
        contactEmail: spec.contactEmail,
      },
    });
    console.log(`[db:init] Created launch institution "${college.name}" (slug: ${college.slug}).`);
  } else {
    // Reconcile alias slug safely ONLY when no other record already holds the canonical slug
    const canonicalOccupiedByOther = existingMatches.some(
      (c) => c.slug === spec.canonicalSlug && c.id !== college!.id
    );
    const updates: Record<string, unknown> = {};
    if (!canonicalOccupiedByOther && college.slug !== spec.canonicalSlug) {
      updates.slug = spec.canonicalSlug;
    }
    if (college.status !== CollegeStatus.ACTIVE && !college.isArchived) {
      updates.status = CollegeStatus.ACTIVE;
    }
    if (spec.approveDomains) {
      const mergedDomains = Array.from(
        new Set([...college.emailDomains.map((d) => d.toLowerCase()), ...spec.candidateDomains])
      );
      updates.emailDomains = mergedDomains;
      updates.domainVerificationStatus = 'VERIFIED';
    }
    if (Object.keys(updates).length > 0) {
      college = await prisma.college.update({
        where: { id: college.id },
        data: updates,
      });
      console.log(
        `[db:init] Reconciled existing institution "${college.name}" (slug: ${college.slug}, updated: ${Object.keys(updates).join(', ')}).`
      );
    } else {
      console.log(`[db:init] Preserved existing institution "${college.name}" (slug: ${college.slug}).`);
    }
  }

  // Reconcile institutional email domains — NEVER silently mark unapproved candidate domains VERIFIED
  for (let i = 0; i < spec.candidateDomains.length; i++) {
    const domain = spec.candidateDomains[i].toLowerCase().trim();
    const existingDomain = await prisma.collegeEmailDomain.findUnique({ where: { domain } });
    if (!existingDomain) {
      await prisma.collegeEmailDomain.create({
        data: {
          collegeId: college.id,
          domain,
          verificationStatus: spec.approveDomains
            ? DomainStatus.VERIFIED
            : DomainStatus.PENDING_VERIFICATION,
          verifiedAt: spec.approveDomains ? new Date() : null,
          verificationSource: spec.approveDomains
            ? 'AUTHORIZED_OPERATOR_INIT'
            : 'CANDIDATE_PENDING_APPROVAL',
          isPrimary: i === 0,
        },
      });
    } else if (
      existingDomain.collegeId === college.id &&
      spec.approveDomains &&
      existingDomain.verificationStatus !== DomainStatus.VERIFIED
    ) {
      await prisma.collegeEmailDomain.update({
        where: { id: existingDomain.id },
        data: {
          verificationStatus: DomainStatus.VERIFIED,
          verifiedAt: new Date(),
          verificationSource: 'AUTHORIZED_OPERATOR_INIT',
        },
      });
    }
  }

  // Ensure campus and configurable location categories exist without duplicates
  for (const campusSpec of spec.campuses) {
    const campus = await prisma.campus.upsert({
      where: {
        collegeId_code: {
          collegeId: college.id,
          code: campusSpec.code,
        },
      },
      update: {},
      create: {
        collegeId: college.id,
        code: campusSpec.code,
        name: campusSpec.name,
        addressLabel: campusSpec.addressLabel,
        lostFoundDeskRoom: campusSpec.lostFoundDeskRoom,
        operatingHours: campusSpec.operatingHours,
        contactEmail: campusSpec.contactEmail,
        status: 'ACTIVE',
      },
    });

    for (const loc of campusSpec.locations) {
      const existingLoc = await prisma.campusLocation.findFirst({
        where: {
          campusId: campus.id,
          name: loc.name,
          building: loc.building,
        },
      });
      if (!existingLoc) {
        await prisma.campusLocation.create({
          data: {
            campusId: campus.id,
            name: loc.name,
            building: loc.building,
            floorLabel: loc.floorLabel || null,
            locationType: loc.locationType,
            hasDesk: Boolean(loc.hasDesk),
            active: true,
          },
        });
      }
    }
  }

  const [campusCount, locationCount, verifiedDomainCount] = await Promise.all([
    prisma.campus.count({ where: { collegeId: college.id, status: 'ACTIVE' } }),
    prisma.campusLocation.count({ where: { campus: { collegeId: college.id }, active: true } }),
    prisma.collegeEmailDomain.count({
      where: { collegeId: college.id, verificationStatus: DomainStatus.VERIFIED },
    }),
  ]);

  console.log(
    `[db:init] Verified college "${college.name}" (${college.slug}) — campuses=${campusCount}, locations=${locationCount}, verifiedDomains=${verifiedDomainCount}, domain approval mode: ${
      spec.approveDomains ? 'VERIFIED (authorized)' : 'PENDING_VERIFICATION (candidate only)'
    }.`
  );
}

async function initConfiguredColleges() {
  const args = process.argv.slice(2);
  const repairIilm = args.includes('--iilm') || args.includes('--repair');
  const approveDomains =
    args.includes('--approve-domains') ||
    (process.env.APPROVE_IILM_DOMAINS || '').toLowerCase() === 'true';

  const rawList = (process.env.INIT_COLLEGES || (repairIilm ? 'iilm' : '')).trim();
  if (!rawList) {
    console.log(
      '[db:init] INIT_COLLEGES not set — skipping starter college provisioning (existing colleges preserved).'
    );
    console.log(
      '[db:init] To initialize or repair IILM University explicitly, run:\n' +
        '          INIT_COLLEGES="iilm" npm run db:init\n' +
        '          # Or, once IILM IT confirms official student email domains:\n' +
        '          INIT_COLLEGES="iilm" INIT_IILM_DOMAINS="iilm.edu" APPROVE_IILM_DOMAINS="true" npm run db:init'
    );
    return;
  }

  const keys = rawList
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  let iilmHandled = false;
  for (const key of keys) {
    if (key === 'iilm' || key === 'iilm-greater-noida' || key === 'iilm-university') {
      if (!iilmHandled) {
        await upsertIilmInstitution(buildIilmSpec(approveDomains));
        iilmHandled = true;
      }
    } else {
      console.warn(
        `[db:init] Unknown INIT_COLLEGES key "${key}". Supported keys: iilm, iilm-greater-noida, iilm-university`
      );
    }
  }
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('[db:init] ERROR: DATABASE_URL is not set. Configure .env.local or export DATABASE_URL first.');
    process.exit(1);
  }
  console.log(`[db:init] Target database: ${describeDatabaseTarget(process.env.DATABASE_URL)}`);
  console.log('[db:init] Starting safe idempotent production initialization...');
  await initPlatformSettings();
  await initConfiguredColleges();
  console.log('[db:init] Production initialization complete. Existing data preserved.');
}

main()
  .catch((err) => {
    console.error('[db:init] Initialization failed:', err instanceof Error ? err.message : err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
