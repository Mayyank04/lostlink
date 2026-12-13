import { prisma } from '@/lib/db';
import { CollegeStatus } from '@prisma/client';

/**
 * University-First Feature Flag & Configurable Default Institution Resolver.
 *
 * Initial Launch:
 * - ENABLE_MULTI_UNIVERSITY defaults to `false` in production and development so students
 *   enter the configured launch institution (IILM University, Greater Noida) directly
 *   without multi-college onboarding friction.
 * - In automated test suites (`NODE_ENV === 'test'`) where ENABLE_MULTI_UNIVERSITY is not
 *   explicitly set, multi-university remains enabled so multi-tenant isolation test suites
 *   can exercise cross-college boundaries cleanly. Tests may override `process.env.ENABLE_MULTI_UNIVERSITY`
 *   to `'false'` or `'true'` at any time.
 */
export function isMultiUniversityEnabled(): boolean {
  const raw = process.env.ENABLE_MULTI_UNIVERSITY ?? process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY;
  if (raw !== undefined && raw !== '') {
    return raw.toLowerCase() === 'true' || raw === '1';
  }
  return process.env.NODE_ENV === 'test';
}

export function getDefaultInstitutionSlug(): string {
  return (process.env.DEFAULT_INSTITUTION_SLUG || 'iilm-university').trim().toLowerCase();
}

export interface DefaultInstitutionSummary {
  id: string;
  name: string;
  shortName: string | null;
  slug: string;
  city: string;
  state: string;
  country: string;
  emailDomains: string[];
  primaryColor: string;
  logoUrl: string | null;
  campuses: Array<{
    id: string;
    name: string;
    code: string;
    lostFoundDeskRoom: string;
    operatingHours: string;
  }>;
}

/**
 * Resolves the configured default launch institution from PostgreSQL without hardcoding IDs.
 * Supports alias matching between `iilm-greater-noida` and `iilm-university`.
 */
export async function getDefaultInstitution(): Promise<DefaultInstitutionSummary | null> {
  const configuredSlug = getDefaultInstitutionSlug();
  const candidateSlugs = Array.from(
    new Set(
      configuredSlug === 'iilm-greater-noida'
        ? ['iilm-greater-noida', 'iilm-university']
        : configuredSlug === 'iilm-university'
          ? ['iilm-university', 'iilm-greater-noida']
          : [configuredSlug]
    )
  );

  const selectFields = {
    id: true,
    name: true,
    shortName: true,
    slug: true,
    city: true,
    state: true,
    country: true,
    emailDomains: true,
    primaryColor: true,
    logoUrl: true,
    campuses: {
      where: { status: 'ACTIVE' },
      select: {
        id: true,
        name: true,
        code: true,
        lostFoundDeskRoom: true,
        operatingHours: true,
      },
      orderBy: { createdAt: 'asc' as const },
    },
  };

  for (const slug of candidateSlugs) {
    const match = await prisma.college.findFirst({
      where: {
        slug,
        status: CollegeStatus.ACTIVE,
        isArchived: false,
      },
      select: selectFields,
    });
    if (match) return match;
  }

  // Fallback to the first active non-archived institution if custom slug isn't initialized yet
  return prisma.college.findFirst({
    where: {
      status: CollegeStatus.ACTIVE,
      isArchived: false,
    },
    orderBy: { createdAt: 'asc' },
    select: selectFields,
  });
}

/**
 * Server-side quota configuration for free-tier sustainability and anti-abuse protection.
 */
export function getFreeTierQuotas() {
  return {
    maxActiveReportsPerUser: Math.max(1, Number(process.env.MAX_ACTIVE_REPORTS_PER_USER || 10)),
    maxImagesPerReport: Math.min(5, Math.max(1, Number(process.env.MAX_IMAGES_PER_REPORT || 3))),
    maxActiveClaimsPerUser: Math.max(1, Number(process.env.MAX_ACTIVE_CLAIMS_PER_USER || 5)),
    reportExpiryDays: Math.max(14, Number(process.env.REPORT_EXPIRY_DAYS || 90)),
  };
}
