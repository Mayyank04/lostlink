import { prisma } from '@/lib/db';
import { CollegeStatus, DomainStatus } from '@prisma/client';

export const PUBLIC_EMAIL_PROVIDERS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'yahoo.co.in',
  'yahoo.co.uk',
  'ymail.com',
  'rocketmail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'protonmail.com',
  'proton.me',
  'pm.me',
  'mail.com',
  'aol.com',
  'zoho.com',
  'zohomail.com',
  'zohomail.in',
  'rediffmail.com',
  'gmx.com',
  'gmx.net',
  'yandex.com',
  'yandex.ru',
  'fastmail.com',
  'tutanota.com',
  'tutamail.com',
  'tuta.io',
  'hey.com',
  'duck.com',
  'mailinator.com',
  'guerrillamail.com',
  'tempmail.com',
  '10minutemail.com',
]);

export interface CollegeResolutionSuccess {
  success: true;
  collegeId: string;
  collegeName: string;
  shortName: string | null;
  slug: string;
  domain: string;
  status: 'ACTIVE';
  domainStatus: 'VERIFIED';
  campusSlug?: string;
  primaryColor?: string;
  logoUrl?: string | null;
}

export interface CollegeResolutionFailure {
  success: false;
  code:
    | 'INVALID_EMAIL_FORMAT'
    | 'PUBLIC_EMAIL_PROVIDER'
    | 'NON_EDUCATIONAL_DOMAIN'
    | 'UNREGISTERED_DOMAIN'
    | 'AMBIGUOUS_DOMAIN'
    | 'COLLEGE_INACTIVE'
    | 'DOMAIN_PENDING_VERIFICATION'
    | 'DOMAIN_REJECTED';
  message: string;
  domain?: string;
  collegeName?: string;
}

export type CollegeResolutionResult = CollegeResolutionSuccess | CollegeResolutionFailure;

export function extractDomainFromEmail(email: string): string | null {
  if (!email || typeof email !== 'string') return null;
  const parts = email.trim().toLowerCase().split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const domain = parts[1].trim();
  if (!domain.includes('.') || domain.startsWith('.') || domain.endsWith('.') || /\s/.test(domain)) {
    return null;
  }
  return domain;
}

export function isPublicEmailProvider(domain: string): boolean {
  if (!domain) return false;
  return PUBLIC_EMAIL_PROVIDERS.has(domain.toLowerCase().trim());
}

export function isValidEducationalEmail(email: string): boolean {
  const domain = extractDomainFromEmail(email);
  if (!domain || isPublicEmailProvider(domain)) return false;

  return (
    domain.endsWith('.edu') ||
    domain.endsWith('.ac.in') ||
    domain.endsWith('.edu.in') ||
    domain.endsWith('.ac.uk') ||
    domain.endsWith('.edu.au') ||
    domain.endsWith('.edu.sg') ||
    domain.endsWith('.ac.nz') ||
    domain.endsWith('.res.in')
  );
}

/**
 * Authoritatively resolves an active, verified institution from a student email address.
 *
 * Security Invariants:
 * 1. Rejects public/consumer email providers.
 * 2. Checks relational CollegeEmailDomain first (case-insensitive).
 * 3. Rejects archived or non-ACTIVE colleges.
 * 4. Rejects unverified, pending, rejected, or revoked domains.
 * 5. Detects and rejects ambiguous multi-college domain matches safely.
 */
export async function resolveCollegeFromEmail(email: string): Promise<CollegeResolutionResult> {
  const domain = extractDomainFromEmail(email);
  if (!domain) {
    return {
      success: false,
      code: 'INVALID_EMAIL_FORMAT',
      message: 'Please provide a valid institutional email address (e.g. yourname@university.edu).',
    };
  }

  if (isPublicEmailProvider(domain)) {
    return {
      success: false,
      code: 'PUBLIC_EMAIL_PROVIDER',
      domain,
      message:
        'Personal email addresses (e.g. @gmail.com, @yahoo.com, @outlook.com) cannot auto-verify a campus. Use your college-issued email, or request administrator-reviewed membership if your college does not issue student emails.',
    };
  }

  // 1. Check relational CollegeEmailDomain first (case-insensitive)
  const domainRecord = await prisma.collegeEmailDomain.findFirst({
    where: {
      domain: { equals: domain, mode: 'insensitive' },
    },
    include: {
      college: {
        include: {
          campuses: {
            where: { status: 'ACTIVE' },
            take: 1,
            orderBy: { createdAt: 'asc' },
          },
        },
      },
    },
  });

  if (domainRecord) {
    const { college } = domainRecord;

    if (college.status !== CollegeStatus.ACTIVE || college.isArchived) {
      return {
        success: false,
        code: 'COLLEGE_INACTIVE',
        collegeName: college.name,
        domain,
        message: `${college.name} is currently inactive or suspended on LostLink. Please contact campus administration.`,
      };
    }

    if (domainRecord.verificationStatus === DomainStatus.PENDING_VERIFICATION) {
      return {
        success: false,
        code: 'DOMAIN_PENDING_VERIFICATION',
        collegeName: college.name,
        domain,
        message: `The domain "@${domain}" is currently pending official institutional verification.`,
      };
    }

    if (domainRecord.verificationStatus !== DomainStatus.VERIFIED) {
      return {
        success: false,
        code: 'DOMAIN_REJECTED',
        collegeName: college.name,
        domain,
        message: `The domain "@${domain}" is not authorized or has been revoked.`,
      };
    }

    const defaultCampusSlug = college.campuses[0]?.code?.toLowerCase() || college.slug;
    return {
      success: true,
      collegeId: college.id,
      collegeName: college.name,
      shortName: college.shortName,
      slug: college.slug,
      domain,
      status: 'ACTIVE',
      domainStatus: 'VERIFIED',
      campusSlug: defaultCampusSlug,
      primaryColor: college.primaryColor,
      logoUrl: college.logoUrl,
    };
  }

  // 2. Fallback to College.emailDomains array (strictly requiring ACTIVE, non-archived, and VERIFIED)
  const legacyMatches = await prisma.college.findMany({
    where: {
      emailDomains: { has: domain },
      isArchived: false,
    },
    include: {
      campuses: {
        where: { status: 'ACTIVE' },
        take: 1,
        orderBy: { createdAt: 'asc' },
      },
    },
    take: 5,
  });

  if (legacyMatches.length > 0) {
    const activeVerifiedMatches = legacyMatches.filter(
      (c) => c.status === CollegeStatus.ACTIVE && c.domainVerificationStatus === 'VERIFIED'
    );

    if (activeVerifiedMatches.length > 1) {
      return {
        success: false,
        code: 'AMBIGUOUS_DOMAIN',
        domain,
        message: `The domain "@${domain}" matches multiple institutions. Please select your institution manually or contact support.`,
      };
    }

    if (activeVerifiedMatches.length === 1) {
      const college = activeVerifiedMatches[0];
      const defaultCampusSlug = college.campuses[0]?.code?.toLowerCase() || college.slug;
      return {
        success: true,
        collegeId: college.id,
        collegeName: college.name,
        shortName: college.shortName,
        slug: college.slug,
        domain,
        status: 'ACTIVE',
        domainStatus: 'VERIFIED',
        campusSlug: defaultCampusSlug,
        primaryColor: college.primaryColor,
        logoUrl: college.logoUrl,
      };
    }

    const first = legacyMatches[0];
    if (first.status !== CollegeStatus.ACTIVE) {
      return {
        success: false,
        code: 'COLLEGE_INACTIVE',
        collegeName: first.name,
        domain,
        message: `${first.name} is currently inactive or suspended on LostLink.`,
      };
    }

    if (first.domainVerificationStatus === 'REJECTED') {
      return {
        success: false,
        code: 'DOMAIN_REJECTED',
        collegeName: first.name,
        domain,
        message: `The domain "@${domain}" is not authorized for registration.`,
      };
    }

    return {
      success: false,
      code: 'DOMAIN_PENDING_VERIFICATION',
      collegeName: first.name,
      domain,
      message: `The domain "@${domain}" is currently pending official verification.`,
    };
  }

  return {
    success: false,
    code: 'UNREGISTERED_DOMAIN',
    domain,
    message: `The email domain "@${domain}" is not registered on LostLink. Use your official college email, select your college to request administrator verification, or apply to add your institution.`,
  };
}
