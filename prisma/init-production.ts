#!/usr/bin/env tsx
// ==============================================================================
// LOSTLINK — SAFE IDEMPOTENT PRODUCTION INITIALIZATION
//
// Safe to run repeatedly against staging or production databases:
//   - NEVER deletes or truncates any existing records.
//   - Creates default PlatformSetting rows ONLY if absent (preserves operator edits).
//   - Creates explicitly configured approved colleges ONLY when INIT_COLLEGES is set.
//   - Creates ZERO fake students, ZERO fake reports, ZERO default passwords.
//
// Usage:
//   npm run db:init
//   INIT_COLLEGES="iilm" npm run db:init
// ==============================================================================

import { PrismaClient, CollegeStatus, DomainStatus } from '@prisma/client';

const prisma = new PrismaClient();

interface ApprovedCollegeSeedSpec {
  slug: string;
  name: string;
  shortName: string;
  emailDomains: string[];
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

const APPROVED_COLLEGE_CATALOG: Record<string, ApprovedCollegeSeedSpec> = {
  iilm: {
    slug: 'iilm-university',
    name: 'IILM University, Greater Noida',
    shortName: 'IILM',
    emailDomains: ['iilm.edu'],
    city: 'Greater Noida',
    state: 'Uttar Pradesh',
    country: 'India',
    primaryColor: '#0F766E',
    institutionType: 'Private University',
    website: 'https://iilm.edu',
    address: 'Plot 16-18, Knowledge Park II, Greater Noida, Uttar Pradesh 201306',
    contactEmail: 'lostfound@iilm.edu',
    campuses: [
      {
        code: 'IILM-GN',
        name: 'Greater Noida Main Campus',
        addressLabel: 'Plot 16-18, Knowledge Park II, Greater Noida',
        lostFoundDeskRoom: 'Academic Block A — Reception & Security Desk',
        operatingHours: 'Mon - Sat: 8:30 AM - 6:00 PM IST',
        contactEmail: 'security.gn@iilm.edu',
        locations: [
          { name: 'Central Library', building: 'Academic Block A', floorLabel: '2nd Floor', locationType: 'library', hasDesk: false },
          { name: 'Main Security & Custody Desk', building: 'Academic Block A', floorLabel: 'Ground Floor', locationType: 'desk', hasDesk: true },
          { name: 'Student Cafeteria', building: 'Student Center', floorLabel: 'Ground Floor', locationType: 'canteen', hasDesk: false },
          { name: 'Engineering Labs Wing', building: 'Academic Block B', floorLabel: '1st Floor', locationType: 'lab', hasDesk: false },
          { name: 'Auditorium & Seminar Hall', building: 'Academic Block C', floorLabel: 'Ground Floor', locationType: 'auditorium', hasDesk: false },
          { name: 'Sports Complex & Ground', building: 'Sports Arena', locationType: 'sports', hasDesk: false },
        ],
      },
    ],
  },
};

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
  console.log(`[db:init] Platform settings verified (${created} created, ${DEFAULT_PLATFORM_SETTINGS.length - created} preserved).`);
}

async function initConfiguredColleges() {
  const rawList = (process.env.INIT_COLLEGES || '').trim();
  if (!rawList) {
    console.log('[db:init] INIT_COLLEGES not set — skipping starter college provisioning (existing colleges preserved).');
    return;
  }

  const keys = rawList
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  for (const key of keys) {
    const spec = APPROVED_COLLEGE_CATALOG[key];
    if (!spec) {
      console.warn(`[db:init] Unknown INIT_COLLEGES key "${key}". Supported keys: ${Object.keys(APPROVED_COLLEGE_CATALOG).join(', ')}`);
      continue;
    }

    const college = await prisma.college.upsert({
      where: { slug: spec.slug },
      update: {}, // Preserve any existing admin modifications
      create: {
        name: spec.name,
        shortName: spec.shortName,
        slug: spec.slug,
        emailDomains: spec.emailDomains,
        city: spec.city,
        state: spec.state,
        country: spec.country,
        primaryColor: spec.primaryColor,
        status: CollegeStatus.ACTIVE,
        domainVerificationStatus: 'VERIFIED',
        institutionType: spec.institutionType,
        website: spec.website,
        address: spec.address,
        contactEmail: spec.contactEmail,
      },
    });

    for (let i = 0; i < spec.emailDomains.length; i++) {
      const domain = spec.emailDomains[i].toLowerCase().trim();
      const existingDomain = await prisma.collegeEmailDomain.findUnique({ where: { domain } });
      if (!existingDomain) {
        await prisma.collegeEmailDomain.create({
          data: {
            collegeId: college.id,
            domain,
            verificationStatus: DomainStatus.VERIFIED,
            verifiedAt: new Date(),
            verificationSource: 'PRODUCTION_INIT',
            isPrimary: i === 0,
          },
        });
      }
    }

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

    console.log(`[db:init] Verified college "${college.name}" (${college.slug}) with campuses and locations.`);
  }
}

async function main() {
  console.log('[db:init] Starting safe idempotent production initialization...');
  await initPlatformSettings();
  await initConfiguredColleges();
  console.log('[db:init] Production initialization complete. Existing data preserved.');
}

main()
  .catch((err) => {
    console.error('[db:init] Initialization failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
