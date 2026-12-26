import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { AuthenticatedUser, getCurrentUser } from './session';
import { AppError } from '@/lib/errors';
import { EmailDeliveryError } from '@/lib/email/provider';
import { OtpCooldownError } from './emailVerification';
import { logger } from '@/lib/logger';
import { CollegeStatus, UserRole, MembershipStatus, UserStatus } from '@prisma/client';

export class AuthError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 401) {
    super(message);
    this.statusCode = statusCode;
    this.name = 'AuthError';
  }
}

const ADMIN_MFA_REQUIRED_MESSAGE =
  'Multi-factor authentication (MFA) must be enabled on administrator accounts before accessing administrative controls. Enable two-factor authentication in your profile security settings.';

/**
 * Enforces mandatory TOTP MFA on PLATFORM_ADMIN and COLLEGE_ADMIN accounts in production
 * (or whenever REQUIRE_ADMIN_MFA=true). Can be temporarily overridden only by explicit
 * REQUIRE_ADMIN_MFA=false during non-production or emergency operator bootstrap.
 */
export function isAdminMfaRequired(): boolean {
  if (process.env.REQUIRE_ADMIN_MFA === 'true') return true;
  if (process.env.REQUIRE_ADMIN_MFA === 'false') return false;
  return process.env.NODE_ENV === 'production';
}

/**
 * True if a membership is VERIFIED and its parent institution is ACTIVE and not archived.
 */
export function isActiveVerifiedMembership(
  membership: AuthenticatedUser['memberships'][number]
): boolean {
  if (membership.status !== MembershipStatus.VERIFIED) return false;
  if (membership.college.status !== CollegeStatus.ACTIVE) return false;
  if (membership.college.isArchived) return false;
  return true;
}

/**
 * Returns all active, verified college IDs for the user.
 */
export function getVerifiedCollegeIds(user: AuthenticatedUser): string[] {
  return user.memberships
    .filter(isActiveVerifiedMembership)
    .map((m) => m.collegeId);
}

/**
 * Ensures a request is authenticated with an active account.
 */
export async function requireAuth(req?: Request): Promise<AuthenticatedUser> {
  const user = await getCurrentUser(req);
  if (!user) {
    throw new AuthError('Authentication required. Please sign in.', 401);
  }
  if (user.status === UserStatus.SUSPENDED) {
    throw new AuthError('Account is suspended. Access denied.', 403);
  }
  if (user.status !== UserStatus.ACTIVE) {
    throw new AuthError('Account is not active. Access denied.', 403);
  }
  return user;
}

/**
 * Checks if the user has an active verified membership for the given college, or is a Platform Admin.
 */
export function hasCollegeMembership(user: AuthenticatedUser, collegeId: string): boolean {
  if (user.status !== UserStatus.ACTIVE) return false;
  if (user.role === UserRole.PLATFORM_ADMIN) return true;
  return user.memberships.some(
    (m) => m.collegeId === collegeId && isActiveVerifiedMembership(m)
  );
}

/**
 * Requires active verified college membership to access or mutate resources in a specific institution.
 */
export function requireCollegeMembership(
  user: AuthenticatedUser,
  collegeId: string
): NonNullable<AuthenticatedUser['memberships'][0]> {
  if (user.status !== UserStatus.ACTIVE) {
    throw new AuthError('Account is suspended or inactive. Access denied.', 403);
  }

  if (user.role === UserRole.PLATFORM_ADMIN) {
    return {
      id: 'platform-admin-membership',
      collegeId,
      status: MembershipStatus.VERIFIED,
      verifiedAt: new Date(),
      studentIdentifier: null,
      college: {
        id: collegeId,
        name: 'Platform Admin Scope',
        slug: 'platform-admin',
        logoUrl: null,
        city: 'Global',
        state: 'Global',
        status: CollegeStatus.ACTIVE,
        isArchived: false,
      },
    };
  }

  const membership = user.memberships.find(
    (m) => m.collegeId === collegeId && isActiveVerifiedMembership(m)
  );

  if (!membership) {
    throw new AuthError('Active verified college membership is required to access this resource.', 403);
  }

  return membership;
}

/**
 * Returns true if the user is verified Campus Security / Lost-and-Found staff (or Admin/Moderator) for `collegeId`.
 */
export function isCampusCustodyStaffFor(user: AuthenticatedUser, collegeId: string): boolean {
  if (user.status !== UserStatus.ACTIVE) return false;
  if (user.role === UserRole.PLATFORM_ADMIN) return true;
  if (
    user.role !== UserRole.CAMPUS_SECURITY &&
    user.role !== UserRole.COLLEGE_MODERATOR &&
    user.role !== UserRole.COLLEGE_ADMIN
  ) {
    return false;
  }
  return user.memberships.some(
    (m) => m.collegeId === collegeId && isActiveVerifiedMembership(m)
  );
}

/**
 * Requires verified Campus Security / Lost-and-Found desk staff or higher privileges for a college.
 * Follows least privilege: CAMPUS_SECURITY can manage deposited items & handovers, NOT college settings or roles.
 */
export function requireCampusCustodyStaff(
  user: AuthenticatedUser,
  collegeId?: string
): boolean {
  if (user.status !== UserStatus.ACTIVE) {
    throw new AuthError('Account is suspended or inactive. Access denied.', 403);
  }
  if (user.role === UserRole.PLATFORM_ADMIN) return true;

  if (
    user.role === UserRole.CAMPUS_SECURITY ||
    user.role === UserRole.COLLEGE_MODERATOR ||
    user.role === UserRole.COLLEGE_ADMIN
  ) {
    if (collegeId) {
      if (isCampusCustodyStaffFor(user, collegeId)) return true;
      throw new AuthError('Campus security or administrative privileges for this institution are required.', 403);
    }
    if (getVerifiedCollegeIds(user).length > 0) return true;
  }

  throw new AuthError('Campus security or administrative privileges required.', 403);
}

/**
 * Returns true if the user is a Platform Admin OR a verified College Admin / Moderator for `collegeId`.
 */
export function isCollegeAdminFor(user: AuthenticatedUser, collegeId: string): boolean {
  if (user.status !== UserStatus.ACTIVE) return false;
  if (user.role === UserRole.PLATFORM_ADMIN) return true;
  if (user.role !== UserRole.COLLEGE_ADMIN && user.role !== UserRole.COLLEGE_MODERATOR) {
    return false;
  }
  return user.memberships.some(
    (m) => m.collegeId === collegeId && isActiveVerifiedMembership(m)
  );
}

/**
 * Returns the verified active college IDs that a College Admin / Moderator may administer.
 */
export function getAdminCollegeIds(user: AuthenticatedUser): string[] {
  if (user.status !== UserStatus.ACTIVE) return [];
  if (user.role !== UserRole.COLLEGE_ADMIN && user.role !== UserRole.COLLEGE_MODERATOR) {
    return [];
  }
  return getVerifiedCollegeIds(user);
}

/**
 * Requires administrative or moderator privileges for a specific college (or at least one verified college if omitted).
 */
export function requireCollegeAdmin(
  user: AuthenticatedUser,
  collegeId?: string
): boolean {
  if (user.status !== UserStatus.ACTIVE) {
    throw new AuthError('Account is suspended or inactive. Access denied.', 403);
  }
  if (
    (user.role === UserRole.PLATFORM_ADMIN || user.role === UserRole.COLLEGE_ADMIN) &&
    isAdminMfaRequired() &&
    !user.mfaEnabled
  ) {
    throw new AuthError(ADMIN_MFA_REQUIRED_MESSAGE, 403);
  }
  if (user.role === UserRole.PLATFORM_ADMIN) return true;

  if (user.role === UserRole.COLLEGE_ADMIN || user.role === UserRole.COLLEGE_MODERATOR) {
    if (collegeId) {
      if (isCollegeAdminFor(user, collegeId)) return true;
      throw new AuthError('College administrative privileges for this institution are required.', 403);
    }

    const adminIds = getAdminCollegeIds(user);
    if (adminIds.length > 0) return true;
  }

  throw new AuthError('College administrative privileges required.', 403);
}

/**
 * Resolves the authorized target collegeId for a College Admin / Moderator API request.
 */
export function resolveAuthorizedAdminCollegeId(
  user: AuthenticatedUser,
  requestedCollegeId?: string | null
): string | null {
  requireCollegeAdmin(user);

  if (user.role === UserRole.PLATFORM_ADMIN) {
    if (!requestedCollegeId || requestedCollegeId === 'all') return null;
    return requestedCollegeId;
  }

  const adminCollegeIds = getAdminCollegeIds(user);
  if (adminCollegeIds.length === 0) {
    throw new AuthError('No active verified college administration membership found.', 403);
  }

  if (requestedCollegeId && requestedCollegeId !== 'all') {
    if (!adminCollegeIds.includes(requestedCollegeId)) {
      throw new AuthError('Cross-institution administrative access is prohibited.', 403);
    }
    return requestedCollegeId;
  }

  return adminCollegeIds[0];
}

/**
 * Requires Platform Administrator role.
 */
export function requirePlatformAdmin(user: AuthenticatedUser): boolean {
  if (user.status !== UserStatus.ACTIVE) {
    throw new AuthError('Account is suspended or inactive. Access denied.', 403);
  }
  if (user.role !== UserRole.PLATFORM_ADMIN) {
    throw new AuthError('Platform administrator privileges required.', 403);
  }
  if (isAdminMfaRequired() && !user.mfaEnabled) {
    throw new AuthError(ADMIN_MFA_REQUIRED_MESSAGE, 403);
  }
  return true;
}

/**
 * Standardized safe API error response handler.
 * Never exposes raw internal database or stack errors in production.
 */
export function errorResponse(error: unknown) {
  if (error instanceof AuthError) {
    return NextResponse.json({ error: error.message }, { status: error.statusCode });
  }

  if (error instanceof AppError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }

  if (error instanceof EmailDeliveryError) {
    return NextResponse.json(
      { error: error.message, code: error.code },
      { status: error.statusCode }
    );
  }

  if (error instanceof OtpCooldownError) {
    return NextResponse.json(
      { error: error.message, retryAfterSeconds: error.retryAfterSeconds },
      {
        status: 429,
        headers: { 'Retry-After': String(error.retryAfterSeconds) },
      }
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      { error: error.issues[0]?.message || 'Validation failed' },
      { status: 400 }
    );
  }

  logger.error('Unhandled server error', error);
  const message =
    process.env.NODE_ENV === 'production'
      ? 'An internal server error occurred. Please try again.'
      : error instanceof Error
      ? error.message
      : 'Internal server error';

  return NextResponse.json({ error: message }, { status: 500 });
}
