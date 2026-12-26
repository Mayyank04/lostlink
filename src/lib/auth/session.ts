import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import crypto from 'crypto';
import { prisma } from '@/lib/db';
import { getAuthSecret } from '@/lib/config/env';
import { authConfig } from '@/lib/config/auth';
import { getClientIp } from './rateLimit';
import { CollegeStatus, UserRole, MembershipStatus, UserStatus, Prisma } from '@prisma/client';

export const SESSION_COOKIE_NAME = authConfig.cookieName;

function getSecretKey(): Uint8Array {
  return new TextEncoder().encode(getAuthSecret());
}

export interface SessionPayload {
  sessionId: string;
  sessionToken: string;
  userId: string;
  email: string;
  role: UserRole;
  isOnboarded?: boolean;
}

export interface AuthenticatedUser {
  id: string;
  sessionId?: string;
  sessionCreatedAt?: Date;
  name: string;
  email: string;
  role: UserRole;
  status: UserStatus;
  emailVerified: Date | null;
  image: string | null;
  phone?: string | null;
  department?: string | null;
  gradYear?: number | null;
  isOnboarded?: boolean;
  mustChangePassword?: boolean;
  mfaEnabled?: boolean;
  studentProfile?: {
    id: string;
    studentIdNumber: string | null;
    course: string;
    department: string;
    batch: string;
    admissionYear: number;
    currentYear: number;
    section: string | null;
    semester: number | null;
    phoneNumber: string | null;
    avatarUrl: string | null;
    isOnboardingDone: boolean;
  } | null;
  memberships: {
    id: string;
    collegeId: string;
    role?: UserRole | null;
    status: MembershipStatus;
    verifiedAt: Date | null;
    studentIdentifier: string | null;
    college: {
      id: string;
      name: string;
      slug: string;
      logoUrl: string | null;
      city: string | null;
      state: string | null;
      status: CollegeStatus;
      isArchived: boolean;
    };
  }[];
}

export function getSessionCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    path: '/',
    expires: expiresAt,
    maxAge: authConfig.sessionDurationSeconds,
  };
}

/**
 * Creates a database-backed session and returns the signed HS256 JWT token.
 */
export async function createSession(
  userId: string,
  req?: Request
): Promise<{ token: string; expiresAt: Date }> {
  const secret = getSecretKey();
  const sessionToken = crypto.randomBytes(32).toString('hex');
  const durationSeconds = authConfig.sessionDurationSeconds;
  const durationDays = authConfig.sessionDurationDays;
  const expiresAt = new Date(Date.now() + durationSeconds * 1000);

  const ipAddress = req ? getClientIp(req) : null;
  const userAgent = req ? (req.headers.get('user-agent') || '').slice(0, 255) : null;

  const dbSession = await prisma.session.create({
    data: {
      sessionToken,
      userId,
      expiresAt,
      ipAddress,
      userAgent,
    },
    include: {
      user: true,
    },
  });

  const token = await new SignJWT({
    sessionId: dbSession.id,
    sessionToken: dbSession.sessionToken,
    userId: dbSession.userId,
    email: dbSession.user.email,
    role: dbSession.user.role,
    isOnboarded: Boolean(dbSession.user.isOnboarded),
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${durationDays}d`)
    .sign(secret);

  return { token, expiresAt };
}

/**
 * Re-signs the current user's session cookie with fresh DB claims (e.g. after onboarding completion)
 * while preserving the underlying database session record so concurrent tabs remain valid.
 */
export async function refreshSessionCookie(
  userId: string,
  req?: Request
): Promise<{ token: string; expiresAt: Date }> {
  const secret = getSecretKey();
  const durationDays = authConfig.sessionDurationDays;
  const oldToken = await extractTokenFromRequest(req);

  if (oldToken) {
    try {
      const { payload } = await jwtVerify(oldToken, secret, { algorithms: ['HS256'] });
      const existingSessionToken = (payload as Record<string, unknown>).sessionToken;
      if (typeof existingSessionToken === 'string' && existingSessionToken) {
        const dbSession = await prisma.session.findUnique({
          where: { sessionToken: existingSessionToken },
          include: { user: true },
        });
        if (dbSession && dbSession.userId === userId && dbSession.expiresAt > new Date()) {
          const refreshedToken = await new SignJWT({
            sessionId: dbSession.id,
            sessionToken: dbSession.sessionToken,
            userId: dbSession.userId,
            email: dbSession.user.email,
            role: dbSession.user.role,
            isOnboarded: Boolean(dbSession.user.isOnboarded),
          })
            .setProtectedHeader({ alg: 'HS256' })
            .setIssuedAt()
            .setExpirationTime(`${durationDays}d`)
            .sign(secret);

          return { token: refreshedToken, expiresAt: dbSession.expiresAt };
        }
      }
    } catch {
      // Fall back to issuing a fresh session below
    }
  }

  return createSession(userId, req);
}

/**
 * Sets the HTTP-only session cookie via Next.js async cookies() store.
 */
export async function setSessionCookie(token: string, expiresAt: Date) {
  try {
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(expiresAt));
  } catch (error) {
    console.warn('[Session] Failed to set cookie in current context:', error);
  }
}

/**
 * Clears the session cookie with matching security attributes.
 */
export async function clearSessionCookie() {
  try {
    const cookieStore = await cookies();
    cookieStore.set(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      expires: new Date(0),
      maxAge: 0,
    });
  } catch (error) {
    console.warn('[Session] Failed to clear cookie in current context:', error);
  }
}

/**
 * Extracts session token from Cookie header, Authorization header, or Next.js cookies() store.
 */
export async function extractTokenFromRequest(req?: Request): Promise<string | null> {
  if (req) {
    const cookieHeader = req.headers.get('cookie');
    if (cookieHeader) {
      const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${SESSION_COOKIE_NAME}=([^;]+)`));
      if (match && match[1]) {
        try {
          return decodeURIComponent(match[1]);
        } catch {
          return match[1];
        }
      }
    }
    const authHeader = req.headers.get('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.substring(7).trim();
    }
  }

  try {
    const cookieStore = await cookies();
    const cookie = cookieStore.get(SESSION_COOKIE_NAME);
    return cookie ? cookie.value : null;
  } catch {
    return null;
  }
}

export interface SessionInspectionResult {
  user: AuthenticatedUser | null;
  shouldClearCookie: boolean;
}

async function hasSessionCookieInRequest(req?: Request): Promise<boolean> {
  if (req) {
    const cookieHeader = req.headers.get('cookie');
    if (cookieHeader) {
      return new RegExp(`(?:^|;\\s*)${SESSION_COOKIE_NAME}=[^;]+`).test(cookieHeader);
    }
    return false;
  }

  try {
    const cookieStore = await cookies();
    return Boolean(cookieStore.get(SESSION_COOKIE_NAME)?.value);
  } catch {
    return false;
  }
}

/**
 * Inspects the active database-backed session and distinguishes invalid/revoked/expired
 * session cookies (`shouldClearCookie: true`) from anonymous requests or transient DB outages
 * (`shouldClearCookie: false`).
 */
export async function inspectSessionState(req?: Request): Promise<SessionInspectionResult> {
  const [token, hasCookie] = await Promise.all([
    extractTokenFromRequest(req),
    hasSessionCookieInRequest(req),
  ]);
  if (!token) return { user: null, shouldClearCookie: false };

  let secret: Uint8Array;
  try {
    secret = getSecretKey();
  } catch (err) {
    console.error('[Session] Secret key configuration error:', err);
    return { user: null, shouldClearCookie: false };
  }

  let sessionToken: unknown;
  try {
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
    sessionToken = (payload as Record<string, unknown>).sessionToken;
  } catch {
    return { user: null, shouldClearCookie: hasCookie };
  }

  if (typeof sessionToken !== 'string' || !sessionToken) {
    return { user: null, shouldClearCookie: hasCookie };
  }

  let session;
  try {
    session = await prisma.session.findUnique({
      where: { sessionToken },
      include: {
        user: {
          include: {
            studentProfile: true,
            memberships: {
              include: {
                college: {
                  select: {
                    id: true,
                    name: true,
                    slug: true,
                    logoUrl: true,
                    city: true,
                    state: true,
                    status: true,
                    isArchived: true,
                  },
                },
              },
            },
          },
        },
      },
    });
  } catch {
    // Transient database failure — do not clear a potentially valid browser session cookie
    return { user: null, shouldClearCookie: false };
  }

  if (!session || session.expiresAt < new Date()) {
    if (session) {
      await prisma.session.delete({ where: { id: session.id } }).catch(() => {});
    }
    return { user: null, shouldClearCookie: hasCookie };
  }

  // Reject suspended or non-active accounts immediately even if a JWT was previously issued
  if (session.user.status !== UserStatus.ACTIVE) {
    return { user: null, shouldClearCookie: hasCookie };
  }

  return {
    shouldClearCookie: false,
    user: {
      id: session.user.id,
      sessionId: session.id,
      sessionCreatedAt: session.createdAt,
      name: session.user.name,
      email: session.user.email,
      role: session.user.role,
      status: session.user.status,
      emailVerified: session.user.emailVerified,
      image: session.user.image,
      phone: session.user.phone,
      department: session.user.department,
      gradYear: session.user.gradYear,
      isOnboarded: session.user.isOnboarded,
      mustChangePassword: session.user.mustChangePassword,
      mfaEnabled: Boolean(session.user.mfaEnabled),
      studentProfile: session.user.studentProfile
        ? {
            id: session.user.studentProfile.id,
            studentIdNumber: session.user.studentProfile.studentIdNumber,
            course: session.user.studentProfile.course,
            department: session.user.studentProfile.department,
            batch: session.user.studentProfile.batch,
            admissionYear: session.user.studentProfile.admissionYear,
            currentYear: session.user.studentProfile.currentYear,
            section: session.user.studentProfile.section,
            semester: session.user.studentProfile.semester,
            phoneNumber: session.user.studentProfile.phoneNumber,
            avatarUrl: session.user.studentProfile.avatarUrl,
            isOnboardingDone: session.user.studentProfile.isOnboardingDone,
          }
        : null,
      memberships: session.user.memberships.map((m) => ({
        id: m.id,
        collegeId: m.collegeId,
        role: m.role,
        status: m.status,
        verifiedAt: m.verifiedAt,
        studentIdentifier: m.studentIdentifier,
        college: m.college,
      })),
    },
  };
}

/**
 * Resolves and validates the authenticated user from the active database session.
 * Rejects expired sessions and suspended/non-active user accounts.
 */
export async function getCurrentUser(req?: Request): Promise<AuthenticatedUser | null> {
  const { user } = await inspectSessionState(req);
  return user;
}

/**
 * Destroys the current session in the database and clears the cookie.
 */
export async function destroySession(req?: Request) {
  const token = await extractTokenFromRequest(req);
  if (token) {
    try {
      const secret = getSecretKey();
      const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
      const sessionToken = (payload as Record<string, unknown>).sessionToken;
      if (typeof sessionToken === 'string' && sessionToken) {
        await prisma.session.deleteMany({ where: { sessionToken } }).catch(() => {});
      }
    } catch {
      // Ignore already invalid token
    }
  }
  await clearSessionCookie();
}

/**
 * Destroys ONLY the database session record associated with the incoming request
 * without throwing when called outside a Next.js cookies() request context.
 * Used for session rotation before issuing a new session on login / OAuth / invite accept (L-2).
 */
export async function destroyRequestSessionRecord(req?: Request): Promise<void> {
  if (!req) return;
  const token = await extractTokenFromRequest(req);
  if (!token) return;
  try {
    const secret = getSecretKey();
    const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
    const sessionToken = (payload as Record<string, unknown>).sessionToken;
    if (typeof sessionToken === 'string' && sessionToken) {
      await prisma.session.deleteMany({ where: { sessionToken } }).catch(() => {});
    }
  } catch {
    // Ignore expired or invalid prior token
  }
}

/**
 * Revokes all active sessions for `userId` EXCEPT the current request's active session.
 * Used when enabling or disabling MFA so stolen sibling device sessions are invalidated immediately (L-2).
 */
export async function revokeOtherUserSessions(
  userId: string,
  req?: Request
): Promise<number> {
  let currentSessionToken: string | null = null;
  if (req) {
    const token = await extractTokenFromRequest(req);
    if (token) {
      try {
        const secret = getSecretKey();
        const { payload } = await jwtVerify(token, secret, { algorithms: ['HS256'] });
        const st = (payload as Record<string, unknown>).sessionToken;
        if (typeof st === 'string' && st) {
          currentSessionToken = st;
        }
      } catch {
        // Ignore invalid token
      }
    }
  }

  const result = await prisma.session.deleteMany({
    where: {
      userId,
      ...(currentSessionToken ? { sessionToken: { not: currentSessionToken } } : {}),
    },
  });
  return result.count;
}

/**
 * Revokes all active sessions for a user (used on account suspension, password reset, or deletion).
 */
export async function revokeAllUserSessions(userId: string): Promise<number> {
  const result = await prisma.session.deleteMany({ where: { userId } });
  return result.count;
}

const INSTITUTIONAL_ROLE_RANK: Record<UserRole, number> = {
  [UserRole.STUDENT]: 1,
  [UserRole.CAMPUS_SECURITY]: 2,
  [UserRole.COLLEGE_MODERATOR]: 3,
  [UserRole.COLLEGE_ADMIN]: 4,
  [UserRole.PLATFORM_ADMIN]: 5,
};

/**
 * Recomputes a non-PLATFORM_ADMIN user's routing role (`User.role`) from their highest
 * active verified `CollegeMembership.role`. Never promotes into PLATFORM_ADMIN and never
 * grants cross-institution permissions (all tenant checks authorize against CollegeMembership.role).
 */
export async function syncUserHighestStaffRole(
  tx: Prisma.TransactionClient,
  userId: string
): Promise<UserRole> {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      role: true,
      memberships: {
        where: {
          status: MembershipStatus.VERIFIED,
          college: { status: CollegeStatus.ACTIVE, isArchived: false },
        },
        select: { role: true },
      },
    },
  });

  if (!user) return UserRole.STUDENT;
  if (user.role === UserRole.PLATFORM_ADMIN) return UserRole.PLATFORM_ADMIN;

  let highest: UserRole = UserRole.STUDENT;
  for (const m of user.memberships) {
    const candidate =
      m.role && m.role !== UserRole.PLATFORM_ADMIN ? m.role : UserRole.STUDENT;
    if (INSTITUTIONAL_ROLE_RANK[candidate] > INSTITUTIONAL_ROLE_RANK[highest]) {
      highest = candidate;
    }
  }

  if (user.role !== highest) {
    await tx.user.update({
      where: { id: userId },
      data: { role: highest },
    });
  }

  return highest;
}
