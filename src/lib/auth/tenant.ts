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

/**
 * Returns true when mandatory TOTP MFA enforcement is active for PLATFORM_ADMIN and COLLEGE_ADMIN.
 * Enabled by default in production (`NODE_ENV === 'production'` unless `REQUIRE_ADMIN_MFA=false`),
 * and opt-in in test/development via `REQUIRE_ADMIN_MFA=true` (H-4).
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
 * Resolves the authoritative per-institution role for a single verified membership (C-2).
 *
 * - Whenever `membership.role` is explicitly stored (all app routes, seeds, and migrations),
 *   it is strictly authoritative and NEVER escalated by global `user.role`.
 * - For legacy single-membership fixtures where `membership.role` is null/omitted, falls back
 *   to `user.role` ONLY if the user holds exactly one membership and no explicit staff role
 *   on any membership. Multi-membership users with null `membership.role` fail closed to STUDENT.
 */
export function getEffectiveMembershipRole(
  user: AuthenticatedUser,
  membership: AuthenticatedUser['memberships'][number]
): UserRole | null {
  if (!isActiveVerifiedMembership(membership)) return null;

  if (membership.role != null) {
    return membership.role === UserRole.PLATFORM_ADMIN
      ? UserRole.COLLEGE_ADMIN
      : membership.role;
  }

  const hasMultipleMemberships = user.memberships.length > 1;
  const hasExplicitStaffRoleElsewhere = user.memberships.some(
    (m) => m.role != null && m.role !== UserRole.STUDENT
  );
  if (hasMultipleMemberships || hasExplicitStaffRoleElsewhere) {
    return UserRole.STUDENT;
  }

  return user.role === UserRole.PLATFORM_ADMIN ? UserRole.COLLEGE_ADMIN : user.role;
}

/**
 * Returns the highest effective institutional role for `user` inside `collegeId`.
 */
export function getHighestInstitutionalRoleFor(
  user: AuthenticatedUser,
  collegeId: string
): UserRole | null {
  if (user.status !== UserStatus.ACTIVE) return null;
  if (user.role === UserRole.PLATFORM_ADMIN) return UserRole.PLATFORM_ADMIN;

  const membership = user.memberships.find((m) => m.collegeId === collegeId);
  if (!membership) return null;
  return getEffectiveMembershipRole(user, membership);
}

/**
 * Checks whether a user holds PLATFORM_ADMIN or an active verified COLLEGE_ADMIN role
 * (for `collegeId` if provided, or across any institution otherwise).
 */
export function userHasExecutiveAdminRole(
  user: AuthenticatedUser,
  collegeId?: string
): boolean {
  if (user.role === UserRole.PLATFORM_ADMIN) return true;
  if (collegeId) {
    return getHighestInstitutionalRoleFor(user, collegeId) === UserRole.COLLEGE_ADMIN;
  }
  if (user.role === UserRole.COLLEGE_ADMIN && user.memberships.length === 0) {
    return true;
  }
  return user.memberships.some(
    (m) => getEffectiveMembershipRole(user, m) === UserRole.COLLEGE_ADMIN
  );
}

function assertAdminMfaIfRequired(user: AuthenticatedUser, collegeId?: string): void {
  if (isAdminMfaRequired() && userHasExecutiveAdminRole(user, collegeId) && !user.mfaEnabled) {
    throw new AuthError(
      'Multi-factor authentication (MFA) must be enabled on administrator accounts before accessing administrative controls. Complete MFA setup in Account Settings (/profile).',
      403
    );
  }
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
      role: UserRole.COLLEGE_ADMIN,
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

// ------------------------------------------------------------------------------
// TIER 1: CAMPUS CUSTODY / SECURITY STAFF (CAMPUS_SECURITY | MODERATOR | ADMIN)
// ------------------------------------------------------------------------------

export function isCampusCustodyStaffFor(user: AuthenticatedUser, collegeId: string): boolean {
  if (user.status !== UserStatus.ACTIVE) return false;
  if (user.role === UserRole.PLATFORM_ADMIN) return true;
  const eff = getHighestInstitutionalRoleFor(user, collegeId);
  return (
    eff === UserRole.CAMPUS_SECURITY ||
    eff === UserRole.COLLEGE_MODERATOR ||
    eff === UserRole.COLLEGE_ADMIN
  );
}

export function getCustodyCollegeIds(user: AuthenticatedUser): string[] {
  if (user.status !== UserStatus.ACTIVE) return [];
  return user.memberships
    .filter((m) => {
      const eff = getEffectiveMembershipRole(user, m);
      return (
        eff === UserRole.CAMPUS_SECURITY ||
        eff === UserRole.COLLEGE_MODERATOR ||
        eff === UserRole.COLLEGE_ADMIN
      );
    })
    .map((m) => m.collegeId);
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
  assertAdminMfaIfRequired(user, collegeId);
  if (user.role === UserRole.PLATFORM_ADMIN) return true;

  if (collegeId) {
    if (isCampusCustodyStaffFor(user, collegeId)) return true;
    throw new AuthError(
      'Campus security or administrative privileges required for this institution.',
      403
    );
  }

  if (getCustodyCollegeIds(user).length > 0) return true;

  throw new AuthError('Campus security or administrative privileges required.', 403);
}

export function resolveAuthorizedCustodyCollegeId(
  user: AuthenticatedUser,
  requestedCollegeId?: string | null
): string | null {
  requireCampusCustodyStaff(user, requestedCollegeId && requestedCollegeId !== 'all' ? requestedCollegeId : undefined);

  if (user.role === UserRole.PLATFORM_ADMIN) {
    if (!requestedCollegeId || requestedCollegeId === 'all') return null;
    return requestedCollegeId;
  }

  const custodyCollegeIds = getCustodyCollegeIds(user);
  if (custodyCollegeIds.length === 0) {
    throw new AuthError('No active verified campus desk or administrative membership found.', 403);
  }

  if (requestedCollegeId && requestedCollegeId !== 'all') {
    if (!custodyCollegeIds.includes(requestedCollegeId)) {
      throw new AuthError('Cross-institution administrative access is prohibited.', 403);
    }
    return requestedCollegeId;
  }

  return custodyCollegeIds[0];
}

// ------------------------------------------------------------------------------
// TIER 2: MODERATION & ADJUDICATION (COLLEGE_MODERATOR | COLLEGE_ADMIN | PLATFORM_ADMIN)
// ------------------------------------------------------------------------------

/**
 * Returns true if the user is a Platform Admin OR holds a verified College Admin / Moderator
 * membership role specifically for `collegeId` (C-2).
 */
export function isCollegeAdminFor(user: AuthenticatedUser, collegeId: string): boolean {
  if (user.status !== UserStatus.ACTIVE) return false;
  if (user.role === UserRole.PLATFORM_ADMIN) return true;
  const eff = getHighestInstitutionalRoleFor(user, collegeId);
  return eff === UserRole.COLLEGE_ADMIN || eff === UserRole.COLLEGE_MODERATOR;
}

/**
 * Returns the verified active college IDs where `user` holds COLLEGE_ADMIN or COLLEGE_MODERATOR.
 */
export function getAdminCollegeIds(user: AuthenticatedUser): string[] {
  if (user.status !== UserStatus.ACTIVE) return [];
  return user.memberships
    .filter((m) => {
      const eff = getEffectiveMembershipRole(user, m);
      return eff === UserRole.COLLEGE_ADMIN || eff === UserRole.COLLEGE_MODERATOR;
    })
    .map((m) => m.collegeId);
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
  assertAdminMfaIfRequired(user, collegeId);
  if (user.role === UserRole.PLATFORM_ADMIN) return true;

  if (collegeId) {
    if (isCollegeAdminFor(user, collegeId)) return true;
    throw new AuthError('College administrative privileges required for this institution.', 403);
  }

  if (getAdminCollegeIds(user).length > 0) return true;

  throw new AuthError('College administrative privileges required.', 403);
}

/**
 * Resolves the authorized target collegeId for a College Admin / Moderator API request.
 */
export function resolveAuthorizedAdminCollegeId(
  user: AuthenticatedUser,
  requestedCollegeId?: string | null
): string | null {
  requireCollegeAdmin(
    user,
    requestedCollegeId && requestedCollegeId !== 'all' ? requestedCollegeId : undefined
  );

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

// ------------------------------------------------------------------------------
// TIER 3: STRICT EXECUTIVE UNIVERSITY ADMIN (COLLEGE_ADMIN | PLATFORM_ADMIN ONLY — M-1)
// ------------------------------------------------------------------------------

/**
 * Strictly authorizes COLLEGE_ADMIN (or PLATFORM_ADMIN) for `collegeId`.
 * Explicitly excludes COLLEGE_MODERATOR and CAMPUS_SECURITY (M-1).
 */
export function isStrictCollegeAdminFor(user: AuthenticatedUser, collegeId: string): boolean {
  if (user.status !== UserStatus.ACTIVE) return false;
  if (user.role === UserRole.PLATFORM_ADMIN) return true;
  return getHighestInstitutionalRoleFor(user, collegeId) === UserRole.COLLEGE_ADMIN;
}

export function getStrictAdminCollegeIds(user: AuthenticatedUser): string[] {
  if (user.status !== UserStatus.ACTIVE) return [];
  return user.memberships
    .filter((m) => getEffectiveMembershipRole(user, m) === UserRole.COLLEGE_ADMIN)
    .map((m) => m.collegeId);
}

export function requireStrictCollegeAdmin(
  user: AuthenticatedUser,
  collegeId?: string
): boolean {
  if (user.status !== UserStatus.ACTIVE) {
    throw new AuthError('Account is suspended or inactive. Access denied.', 403);
  }
  assertAdminMfaIfRequired(user, collegeId);
  if (user.role === UserRole.PLATFORM_ADMIN) return true;

  if (collegeId) {
    if (isStrictCollegeAdminFor(user, collegeId)) return true;
    throw new AuthError(
      'University Administrator (COLLEGE_ADMIN) privileges for this institution are required for this action.',
      403
    );
  }

  if (getStrictAdminCollegeIds(user).length > 0) return true;

  throw new AuthError(
    'University Administrator (COLLEGE_ADMIN) privileges are required for this action.',
    403
  );
}

export function resolveAuthorizedStrictCollegeId(
  user: AuthenticatedUser,
  requestedCollegeId?: string | null
): string | null {
  requireStrictCollegeAdmin(
    user,
    requestedCollegeId && requestedCollegeId !== 'all' ? requestedCollegeId : undefined
  );

  if (user.role === UserRole.PLATFORM_ADMIN) {
    if (!requestedCollegeId || requestedCollegeId === 'all') return null;
    return requestedCollegeId;
  }

  const strictIds = getStrictAdminCollegeIds(user);
  if (strictIds.length === 0) {
    throw new AuthError('No active verified University Administrator membership found.', 403);
  }

  if (requestedCollegeId && requestedCollegeId !== 'all') {
    if (!strictIds.includes(requestedCollegeId)) {
      throw new AuthError('Cross-institution administrative access is prohibited.', 403);
    }
    return requestedCollegeId;
  }

  return strictIds[0];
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
  assertAdminMfaIfRequired(user);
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
        headers: {
          'Retry-After': String(error.retryAfterSeconds),
        },
      }
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: error.issues[0]?.message || 'Invalid request input.',
        details: error.flatten(),
      },
      { status: 400 }
    );
  }

  logger.error('[API Error]', {
    message: error instanceof Error ? error.message : String(error),
  });

  return NextResponse.json(
    {
      error: 'An unexpected server error occurred. Please try again later.',
    },
    { status: 500 }
  );
}
