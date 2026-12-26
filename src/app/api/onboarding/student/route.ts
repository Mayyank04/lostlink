import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import {
  getCurrentUser,
  refreshSessionCookie,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from '@/lib/auth/session';
import { isActiveVerifiedMembership } from '@/lib/auth/tenant';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { validateSafeUrl } from '@/lib/security/ssrf';
import { resolveStudentDestination } from '@/lib/navigation/safeRedirect';
import { CollegeStatus, MembershipStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const studentOnboardingSchema = z.object({
  name: z.string().trim().min(2, 'Full name must be at least 2 characters').max(120),
  studentIdNumber: z.string().trim().min(2, 'Student ID / Enrollment number is required').max(64),
  course: z.string().trim().min(2, 'Course / Program is required').max(120),
  department: z.string().trim().min(2, 'Department is required').max(120),
  batch: z.string().trim().min(4, 'Batch is required (e.g. 2023-2027)').max(32),
  admissionYear: z.coerce.number().int().min(2000).max(2035, 'Invalid admission year'),
  currentYear: z.coerce.number().int().min(1).max(6, 'Academic year must be between 1 and 6'),
  section: z.string().trim().max(32).optional().nullable(),
  semester: z.coerce.number().int().min(1).max(12).optional().nullable(),
  phoneNumber: z.string().trim().max(24).optional().nullable(),
  avatarUrl: z.string().trim().max(512).optional().nullable(),
  intent: z.string().trim().max(16).optional().nullable(),
  next: z.string().trim().max(256).optional().nullable(),
});

function pickPrimaryMembership<
  T extends {
    id: string;
    collegeId: string;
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
  },
>(memberships: T[]): T | null {
  const verified = memberships.find(isActiveVerifiedMembership);
  if (verified) return verified;

  const activePending = memberships.find(
    (m) =>
      m.status === MembershipStatus.PENDING &&
      m.college.status === CollegeStatus.ACTIVE &&
      !m.college.isArchived
  );
  if (activePending) return activePending;

  return memberships[0] || null;
}

function buildVerifyUrl(
  email: string,
  collegeId?: string | null,
  verificationMethod?: string | null
): string {
  const params = new URLSearchParams({
    email,
    ...(collegeId ? { college: collegeId } : {}),
    ...(verificationMethod === 'ADMIN_MANUAL_REVIEW' ? { mode: 'manual' } : {}),
  });
  return `/auth/verify-college?${params.toString()}`;
}

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    if (user.role !== 'STUDENT') {
      return NextResponse.json({ error: 'Onboarding is exclusively for students' }, { status: 403 });
    }

    const primaryMembership = pickPrimaryMembership(user.memberships);
    const membershipMeta = primaryMembership
      ? await prisma.collegeMembership.findUnique({
          where: { id: primaryMembership.id },
          select: { verificationMethod: true },
        })
      : null;

    if (!user.emailVerified) {
      return NextResponse.json(
        {
          error: 'Verify your email address with the 6-digit code before completing your student profile.',
          code: 'EMAIL_NOT_VERIFIED',
          verifyUrl: buildVerifyUrl(
            user.email,
            primaryMembership?.collegeId,
            membershipMeta?.verificationMethod
          ),
        },
        { status: 403 }
      );
    }

    const profile = await prisma.studentProfile.findUnique({
      where: { userId: user.id },
    });

    const membershipStatus = primaryMembership
      ? primaryMembership.status
      : 'NONE';

    return NextResponse.json({
      success: true,
      student: {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        membershipStatus,
        verificationMethod: membershipMeta?.verificationMethod || null,
        studentIdentifier: primaryMembership?.studentIdentifier || null,
        college: primaryMembership
          ? {
              id: primaryMembership.college.id,
              name: primaryMembership.college.name,
              slug: primaryMembership.college.slug,
              logoUrl: primaryMembership.college.logoUrl,
              city: primaryMembership.college.city,
              state: primaryMembership.college.state,
            }
          : null,
        profile: profile || null,
        isOnboarded: Boolean(user.isOnboarded || profile?.isOnboardingDone),
      },
    });
  } catch (error) {
    console.error('Error fetching student onboarding status:', error);
    return NextResponse.json(
      { error: 'Unable to load your student onboarding details right now.' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`onboarding:${user.id}:${ip}`, 10, 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many requests. Please slow down.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    if (user.role !== 'STUDENT') {
      return NextResponse.json({ error: 'Onboarding is exclusively for students' }, { status: 403 });
    }

    const primaryMembership = pickPrimaryMembership(user.memberships);

    if (!user.emailVerified) {
      const membershipMeta = primaryMembership
        ? await prisma.collegeMembership.findUnique({
            where: { id: primaryMembership.id },
            select: { verificationMethod: true },
          })
        : null;
      return NextResponse.json(
        {
          error: 'Verify your email address before saving your student profile.',
          code: 'EMAIL_NOT_VERIFIED',
          verifyUrl: buildVerifyUrl(
            user.email,
            primaryMembership?.collegeId,
            membershipMeta?.verificationMethod
          ),
        },
        { status: 403 }
      );
    }

    // Allow VERIFIED or PENDING memberships (for admin-reviewed students) on an active college.
    // Strictly reject SUSPENDED, REJECTED, archived-college, or missing memberships.
    const canSaveProfile = Boolean(
      primaryMembership &&
        (primaryMembership.status === MembershipStatus.VERIFIED ||
          primaryMembership.status === MembershipStatus.PENDING) &&
        primaryMembership.college.status === CollegeStatus.ACTIVE &&
        !primaryMembership.college.isArchived
    );

    if (!canSaveProfile || !primaryMembership) {
      return NextResponse.json(
        {
          error:
            'Your institutional membership is currently declined, suspended, or inactive. Contact campus support for assistance.',
          code: 'MEMBERSHIP_NOT_ELIGIBLE',
        },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const parseResult = studentOnboardingSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: parseResult.error.issues[0]?.message || 'Invalid academic information' },
        { status: 400 }
      );
    }

    const {
      name,
      studentIdNumber,
      course,
      department,
      batch,
      admissionYear,
      currentYear,
      section,
      semester,
      phoneNumber,
      avatarUrl,
      intent,
      next,
    } = parseResult.data;

    let safeAvatarUrl: string | null = null;
    if (avatarUrl) {
      const check = validateSafeUrl(avatarUrl, {
        allowedProtocols: ['https:'],
        allowRelative: true,
      });
      if (!check.safe) {
        return NextResponse.json({ error: 'Invalid avatar URL provided.' }, { status: 400 });
      }
      safeAvatarUrl = check.normalizedUrl || null;
    }

    const batchYears = batch.match(/(\d{4})\s*-\s*(\d{4})/);
    const gradYear = batchYears ? parseInt(batchYears[2], 10) : admissionYear + 4;
    const isApproved = primaryMembership.status === MembershipStatus.VERIFIED;

    await prisma.$transaction(async (tx) => {
      await tx.studentProfile.upsert({
        where: { userId: user.id },
        update: {
          studentIdNumber,
          course,
          department,
          batch,
          admissionYear,
          currentYear,
          section: section || null,
          semester: semester || null,
          phoneNumber: phoneNumber || null,
          avatarUrl: safeAvatarUrl,
          isOnboardingDone: true,
          completedAt: new Date(),
        },
        create: {
          userId: user.id,
          studentIdNumber,
          course,
          department,
          batch,
          admissionYear,
          currentYear,
          section: section || null,
          semester: semester || null,
          phoneNumber: phoneNumber || null,
          avatarUrl: safeAvatarUrl,
          isOnboardingDone: true,
          completedAt: new Date(),
        },
      });

      await tx.user.update({
        where: { id: user.id },
        data: {
          name,
          phone: phoneNumber || user.phone,
          department,
          gradYear,
          image: safeAvatarUrl || user.image,
          isOnboarded: true,
        },
      });

      // Strictly preserve CollegeMembership.status (never self-promote PENDING to VERIFIED)
      await tx.collegeMembership.update({
        where: { id: primaryMembership.id },
        data: {
          studentIdentifier: studentIdNumber,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: primaryMembership.collegeId,
          action: 'STUDENT_ONBOARDING_COMPLETED',
          resourceType: 'STUDENT_PROFILE',
          resourceId: user.id,
          ipAddress: ip,
          metadata: JSON.stringify({
            membershipStatus: primaryMembership.status,
            course,
            department,
            batch,
            admissionYear,
            currentYear,
          }),
        },
      });
    });

    // Refresh session JWT immediately so middleware sees isOnboarded: true
    const freshSession = await refreshSessionCookie(user.id, req);

    const defaultCampusDashboard = primaryMembership.college.slug
      ? `/campus/${primaryMembership.college.slug}/dashboard`
      : '/dashboard';

    const resolvedTarget = isApproved
      ? resolveStudentDestination({
          intent,
          next,
          fallback: defaultCampusDashboard,
        })
      : { href: '/onboarding/student', label: 'Membership pending review', isCustomWorkflow: false };

    const response = NextResponse.json({
      success: true,
      message: isApproved
        ? 'Student profile saved. Your campus access is active.'
        : 'Student profile saved. A campus administrator will now review your enrollment details.',
      membershipStatus: primaryMembership.status,
      isApproved,
      redirectTo: resolvedTarget.href,
      redirectLabel: resolvedTarget.label,
    });

    response.cookies.set(
      SESSION_COOKIE_NAME,
      freshSession.token,
      getSessionCookieOptions(freshSession.expiresAt)
    );

    return response;
  } catch (error) {
    console.error('Error completing student onboarding:', error);
    return NextResponse.json(
      { error: 'An unexpected error occurred while saving your profile.' },
      { status: 500 }
    );
  }
}
