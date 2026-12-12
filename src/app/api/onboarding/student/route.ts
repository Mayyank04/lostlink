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
});

export async function GET(req: Request) {
  try {
    const user = await getCurrentUser(req);
    if (!user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    if (user.role !== 'STUDENT') {
      return NextResponse.json({ error: 'Onboarding is exclusively for students' }, { status: 403 });
    }

    const verifiedMembership = user.memberships.find(isActiveVerifiedMembership);
    if (!verifiedMembership || !user.emailVerified) {
      return NextResponse.json(
        {
          error:
            'Active institutional college membership and verified email are required before accessing onboarding.',
        },
        { status: 403 }
      );
    }

    const profile = await prisma.studentProfile.findUnique({
      where: { userId: user.id },
    });

    return NextResponse.json({
      success: true,
      student: {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        college: {
          id: verifiedMembership.college.id,
          name: verifiedMembership.college.name,
          slug: verifiedMembership.college.slug,
          logoUrl: verifiedMembership.college.logoUrl,
          city: verifiedMembership.college.city,
          state: verifiedMembership.college.state,
        },
        profile: profile || null,
        isOnboarded: Boolean(user.isOnboarded || profile?.isOnboardingDone),
      },
    });
  } catch (error) {
    console.error('Error fetching student onboarding status:', error);
    return NextResponse.json({ error: 'Failed to retrieve onboarding context' }, { status: 500 });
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

    const verifiedMembership = user.memberships.find(isActiveVerifiedMembership);
    if (!verifiedMembership || !user.emailVerified) {
      return NextResponse.json(
        {
          error:
            'Active institutional college membership and verified email are required before completing onboarding.',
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

      await tx.collegeMembership.update({
        where: { id: verifiedMembership.id },
        data: {
          studentIdentifier: studentIdNumber,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: verifiedMembership.collegeId,
          action: 'STUDENT_ONBOARDING_COMPLETED',
          resourceType: 'STUDENT_PROFILE',
          resourceId: user.id,
          ipAddress: ip,
          metadata: JSON.stringify({
            course,
            department,
            batch,
            admissionYear,
            currentYear,
          }),
        },
      });
    });

    // CRITICAL FIX: Refresh session JWT immediately so middleware sees isOnboarded: true
    const freshSession = await refreshSessionCookie(user.id, req);

    const targetRedirect = verifiedMembership.college.slug
      ? `/campus/${verifiedMembership.college.slug}/dashboard`
      : '/dashboard';

    const response = NextResponse.json({
      success: true,
      message: 'Academic profile completed successfully.',
      redirectTo: targetRedirect,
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
      { error: 'An unexpected error occurred while completing onboarding.' },
      { status: 500 }
    );
  }
}
