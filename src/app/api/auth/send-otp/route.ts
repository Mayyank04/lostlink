import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { resolveCollegeFromEmail } from '@/lib/college/resolve-college';
import { createEmailVerificationOTP } from '@/lib/auth/emailVerification';
import { isSandboxModeEnabled, SANDBOX_OTP } from '@/lib/auth/sandbox';
import { errorResponse } from '@/lib/auth/tenant';
import { MembershipStatus, UserRole, UserStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const sendOtpSchema = z.object({
  email: z.string().trim().email('Valid institutional email required').toLowerCase(),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const ipRate = await checkDistributedRateLimit(`send-otp:ip:${ip}`, 10, 5 * 60 * 1000);
    if (!ipRate.allowed) {
      return NextResponse.json(
        {
          error: ipRate.unavailable
            ? 'Verification service temporarily unavailable. Please try again shortly.'
            : 'Too many OTP requests. Please wait a few minutes before trying again.',
        },
        { status: ipRate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = sendOtpSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Valid institutional email is required' },
        { status: 400 }
      );
    }

    const { email } = result.data;

    // Per-email abuse protection
    const emailRate = await checkDistributedRateLimit(`send-otp:email:${email}`, 5, 15 * 60 * 1000);
    if (!emailRate.allowed) {
      return NextResponse.json(
        {
          error: emailRate.unavailable
            ? 'Verification service temporarily unavailable. Please try again shortly.'
            : 'Too many verification code requests for this email. Please wait a few minutes.',
        },
        { status: emailRate.unavailable ? 503 : 429 }
      );
    }

    // 1. Authoritative Server-Side Institutional Domain Resolution
    const resolution = await resolveCollegeFromEmail(email);
    if (!resolution.success) {
      return NextResponse.json(
        { error: resolution.message, code: resolution.code },
        { status: 400 }
      );
    }

    // 2. Prevent issuing student login OTPs for suspended accounts, declined/suspended memberships, or privileged staff roles
    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        role: true,
        status: true,
        memberships: {
          select: { collegeId: true, status: true, role: true },
        },
      },
    });

    const hasStaffMembershipRole = Boolean(
      existingUser?.memberships.some((m) => m.role != null && m.role !== UserRole.STUDENT)
    );

    if (
      existingUser &&
      (existingUser.role === UserRole.PLATFORM_ADMIN ||
        existingUser.role === UserRole.COLLEGE_ADMIN ||
        existingUser.role === UserRole.COLLEGE_MODERATOR ||
        existingUser.role === UserRole.CAMPUS_SECURITY ||
        hasStaffMembershipRole)
    ) {
      return NextResponse.json(
        {
          error:
            'Administrator and campus staff accounts must sign in via the dedicated staff portal using password authentication.',
        },
        { status: 403 }
      );
    }

    if (existingUser && existingUser.status !== UserStatus.ACTIVE) {
      return NextResponse.json(
        { error: 'This account is suspended or inactive. Please contact institutional support.' },
        { status: 403 }
      );
    }

    const existingMembershipStatus = existingUser?.memberships.find(
      (m) => m.collegeId === resolution.collegeId
    )?.status;
    if (
      existingMembershipStatus === MembershipStatus.SUSPENDED ||
      existingMembershipStatus === MembershipStatus.REJECTED
    ) {
      return NextResponse.json(
        {
          error:
            'Your campus membership has been suspended or declined by your institution. Please contact your campus administrator.',
        },
        { status: 403 }
      );
    }

    const sandbox = isSandboxModeEnabled();

    // 3. Dispatch real OTP email strictly bound to LOGIN_OTP purpose (H-1)
    await createEmailVerificationOTP(email, resolution.collegeId, existingUser?.id, {
      purpose: 'LOGIN_OTP',
      collegeName: resolution.collegeName,
      enforceCooldown: true,
    });

    return NextResponse.json({
      success: true,
      sandboxMode: sandbox,
      ...(sandbox ? { sandboxOtp: SANDBOX_OTP } : {}),
      message: sandbox
        ? `LOCAL SANDBOX MODE — Use test verification OTP: ${SANDBOX_OTP}`
        : `A 6-digit verification code has been sent to ${email}.`,
      college: {
        id: resolution.collegeId,
        name: resolution.collegeName,
        shortName: resolution.shortName,
        slug: resolution.slug,
        domain: resolution.domain,
        campusSlug: resolution.campusSlug,
        primaryColor: resolution.primaryColor,
        logoUrl: resolution.logoUrl,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
