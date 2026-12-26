import { prisma } from '@/lib/db';
import { CollegeStatus, DomainStatus } from '@prisma/client';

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
  return (process.env.DEFAULT_INSTITUTION_SLUG || 'iilm-greater-noida').trim().toLowerCase();
}

export function getInstitutionSlugAliases(configuredSlug: string): string[] {
  const normalized = configuredSlug.trim().toLowerCase();
  if (normalized === 'iilm-greater-noida') {
    return ['iilm-greater-noida', 'iilm-university'];
  }
  if (normalized === 'iilm-university') {
    return ['iilm-university', 'iilm-greater-noida'];
  }
  return [normalized];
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
  verifiedDomains: string[];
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

export type InstitutionConfigState =
  | 'ready'
  | 'institution_not_initialized'
  | 'schema_not_migrated'
  | 'database_unavailable';

export interface DefaultInstitutionResolution {
  status: InstitutionConfigState;
  institution: DefaultInstitutionSummary | null;
  configuredSlug: string;
  errorCode?: string;
}

/**
 * Classifies Prisma / PostgreSQL failures into sanitized operational categories
 * without leaking connection strings, credentials, or raw SQL errors.
 */
export function classifyDatabaseError(err: unknown): {
  status: 'schema_not_migrated' | 'database_unavailable';
  code: string;
} {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const message = err instanceof Error ? err.message : String(err || '');

  // Prisma P2021 (table does not exist) / P2022 (column does not exist) / Postgres 42P01, 42703, 42704
  if (
    code === 'P2021' ||
    code === 'P2022' ||
    code === '42P01' ||
    code === '42703' ||
    code === '42704' ||
    /does not exist in the current database/i.test(message) ||
    /relation .* does not exist/i.test(message) ||
    /column .* does not exist/i.test(message) ||
    /type .* does not exist/i.test(message)
  ) {
    return { status: 'schema_not_migrated', code: code || 'SCHEMA_MISSING' };
  }

  return { status: 'database_unavailable', code: code || 'DB_UNAVAILABLE' };
}

/**
 * Authoritatively resolves the configured launch institution and its configuration health.
 *
 * SECURITY & RELIABILITY INVARIANT:
 * - In single-university mode (`!isMultiUniversityEnabled()`), this NEVER falls back to an
 *   arbitrary unrelated college. It strictly requires the configured institution slug
 *   (supporting safe alias lookup between `iilm-greater-noida` and `iilm-university`).
 * - Database or schema errors are propagated into explicit sanitized status states rather
 *   than silently masked as a missing institution.
 */
export async function resolveDefaultInstitutionStatus(): Promise<DefaultInstitutionResolution> {
  const configuredSlug = getDefaultInstitutionSlug();
  const candidateSlugs = getInstitutionSlugAliases(configuredSlug);

  const selectFields = {
    id: true,
    name: true,
    shortName: true,
    slug: true,
    city: true,
    state: true,
    country: true,
    emailDomains: true,
    domainVerificationStatus: true,
    primaryColor: true,
    logoUrl: true,
    domains: {
      where: { verificationStatus: DomainStatus.VERIFIED },
      select: { domain: true },
      orderBy: [{ isPrimary: 'desc' as const }, { domain: 'asc' as const }],
    },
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

  try {
    for (const slug of candidateSlugs) {
      const match = await prisma.college.findFirst({
        where: {
          slug,
          status: CollegeStatus.ACTIVE,
          isArchived: false,
        },
        select: selectFields,
      });

      if (match) {
        const relationalDomains = match.domains.map((d) => d.domain.toLowerCase());
        const verifiedDomains =
          relationalDomains.length > 0
            ? relationalDomains
            : match.domainVerificationStatus === 'VERIFIED'
              ? match.emailDomains.map((d) => d.toLowerCase())
              : [];

        return {
          status: 'ready',
          configuredSlug,
          institution: {
            id: match.id,
            name: match.name,
            shortName: match.shortName,
            slug: match.slug,
            city: match.city,
            state: match.state,
            country: match.country,
            emailDomains: verifiedDomains,
            verifiedDomains,
            primaryColor: match.primaryColor,
            logoUrl: match.logoUrl,
            campuses: match.campuses,
          },
        };
      }
    }

    return {
      status: 'institution_not_initialized',
      configuredSlug,
      institution: null,
    };
  } catch (err) {
    const classified = classifyDatabaseError(err);
    return {
      status: classified.status,
      configuredSlug,
      institution: null,
      errorCode: classified.code,
    };
  }
}

/**
 * Convenience wrapper returning the strictly configured active launch institution or `null`.
 * Throws nothing on missing records, and NEVER falls back to an unrelated institution in
 * single-university mode.
 */
export async function getDefaultInstitution(): Promise<DefaultInstitutionSummary | null> {
  const result = await resolveDefaultInstitutionStatus();
  return result.institution;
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
