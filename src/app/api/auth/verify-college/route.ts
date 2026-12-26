import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { verifyEmailVerificationOTP } from '@/lib/auth/emailVerification';
import { getCurrentUser, refreshSessionCookie, getSessionCookieOptions, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { resolveCollegeFromEmail } from '@/lib/college/resolve-college';
import { MembershipStatus, UserRole, UserStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const verifySchema = z
  .object({
    email: z.string().trim().email().toLowerCase(),
    collegeId: z.string().optional(),
    otpCode: z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits').optional(),
    otp: z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits').optional(),
  })
  .refine((data) => Boolean(data.otpCode || data.otp), {
    message: 'Verification code must be 6 digits',
    path: ['otpCode'],
  });

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const body = await req.json().catch(() => null);
    const result = verifySchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Valid email and 6-digit verification code are required' },
        { status: 400 }
      );
    }

    const { email, collegeId } = result.data;
    const otpCode = (result.data.otpCode || result.data.otp) as string;

    // 1. Standalone per-IP, per-email, and composite distributed rate limits (M-3)
    const ipRate = await checkDistributedRateLimit(`verify-college:ip:${ip}`, 15, 10 * 60 * 1000);
    if (!ipRate.allowed) {
      return NextResponse.json(
        {
          error: ipRate.unavailable
            ? 'Verification service temporarily unavailable. Please try again shortly.'
            : 'Too many verification attempts from this network. Please wait a few minutes.',
        },
        { status: ipRate.unavailable ? 503 : 429 }
      );
    }

    const emailRate = await checkDistributedRateLimit(`verify-college:email:${email}`, 8, 15 * 60 * 1000);
    if (!emailRate.allowed) {
      return NextResponse.json(
        {
          error: emailRate.unavailable
            ? 'Verification service temporarily unavailable. Please try again shortly.'
            : 'Too many verification attempts for this email. Please wait a few minutes.',
        },
        { status: emailRate.unavailable ? 503 : 429 }
      );
    }

    const rate = await checkDistributedRateLimit(`verify-college:${ip}:${email}`, 8, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Verification service temporarily unavailable. Please try again shortly.'
            : 'Too many verification attempts. Please wait a few minutes before trying again.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    // 2. Active session ownership check
    const sessionUser = await getCurrentUser(req);
    if (
      sessionUser &&
      sessionUser.email.toLowerCase() !== email.toLowerCase() &&
      sessionUser.role !== UserRole.PLATFORM_ADMIN
    ) {
      return NextResponse.json(
        {
          error: `Active session conflict: You are authenticated as ${sessionUser.email}. Please sign out before verifying ${email}.`,
        },
        { status: 403 }
      );
    }

    // 3. Resolve target college authoritatively (handles both verified-domain and manual pending-membership verification)
    const resolution = await resolveCollegeFromEmail(email);

    const targetUser = await prisma.user.findUnique({
      where: { email },
      include: {
        memberships: {
          include: { college: true },
        },
      },
    });

    const hasStaffMembershipRole = Boolean(
      targetUser?.memberships.some((m) => m.role != null && m.role !== UserRole.STUDENT)
    );

    if (
      targetUser &&
      (targetUser.role === UserRole.PLATFORM_ADMIN ||
        targetUser.role === UserRole.COLLEGE_ADMIN ||
        targetUser.role === UserRole.COLLEGE_MODERATOR ||
        targetUser.role === UserRole.CAMPUS_SECURITY ||
        hasStaffMembershipRole)
    ) {
      return NextResponse.json(
        { error: 'Administrative and campus staff accounts cannot be verified through the student verification endpoint.' },
        { status: 403 }
      );
    }

    let resolvedCollegeId: string | undefined;
    let isAutoDomainVerified = false;

    if (resolution.success) {
      resolvedCollegeId = resolution.collegeId;
      isAutoDomainVerified = true;
      if (collegeId && collegeId !== resolvedCollegeId) {
        return NextResponse.json(
          {
            error: `Institutional mismatch: Email domain belongs to ${resolution.collegeName}. You cannot verify access to a different institution.`,
          },
          { status: 400 }
        );
      }
    } else if (targetUser) {
      // Allow verifying email address for a pending manual-review student membership without auto-approving membership
      const manualMembership = targetUser.memberships.find(
        (m) => m.verificationMethod === 'ADMIN_MANUAL_REVIEW' && (!collegeId || m.collegeId === collegeId)
      );
      if (manualMembership) {
        resolvedCollegeId = manualMembership.collegeId;
        isAutoDomainVerified = false;
      } else {
        return NextResponse.json(
          { error: resolution.message, code: resolution.code },
          { status: 400 }
        );
      }
    } else {
      return NextResponse.json(
        { error: resolution.message, code: resolution.code },
        { status: 400 }
      );
    }

    // 4. Verify cryptographic OTP strictly bound to registration/verification purposes (never LOGIN_OTP)
    const otpResult = await verifyEmailVerificationOTP(email, otpCode, resolvedCollegeId, {
      purpose: ['REGISTRATION', 'EMAIL_VERIFICATION', 'COLLEGE_VERIFY'],
      allowSandbox: true,
    });
    if (!otpResult.success) {
      return NextResponse.json(
        { error: otpResult.error || 'Invalid or expired verification code.' },
        { status: 400 }
      );
    }

    if (!targetUser || targetUser.status !== UserStatus.ACTIVE) {
      return NextResponse.json(
        { error: 'Verification could not be completed for this account.' },
        { status: 400 }
      );
    }

    const membership = targetUser.memberships.find((m) => m.collegeId === resolvedCollegeId);

    // NEVER reactivate SUSPENDED or REJECTED memberships
    if (
      membership &&
      (membership.status === MembershipStatus.SUSPENDED ||
        membership.status === MembershipStatus.REJECTED)
    ) {
      return NextResponse.json(
        {
          error:
            'Your institutional membership was suspended or declined. Please contact your campus administrator.',
        },
        { status: 403 }
      );
    }

    const college = await prisma.college.findUnique({ where: { id: resolvedCollegeId } });
    if (!college || college.status !== 'ACTIVE' || college.isArchived) {
      return NextResponse.json(
        { error: 'The selected institution is currently inactive or suspended.' },
        { status: 400 }
      );
    }

    // 5. Atomically update emailVerified and (if domain-verified) activate membership
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: targetUser.id },
        data: { emailVerified: targetUser.emailVerified || new Date() },
      });

      if (isAutoDomainVerified) {
        if (membership) {
          await tx.collegeMembership.update({
            where: { id: membership.id },
            data: {
              status: MembershipStatus.VERIFIED,
              verifiedAt: new Date(),
              verificationMethod: otpResult.isSandbox ? 'SANDBOX_OTP' : 'EMAIL_OTP',
              verifiedBy: otpResult.isSandbox ? 'SANDBOX_OTP' : 'SYSTEM_OTP_VERIFICATION',
            },
          });
        } else {
          await tx.collegeMembership.create({
            data: {
              userId: targetUser.id,
              collegeId: college.id,
              role: UserRole.STUDENT,
              status: MembershipStatus.VERIFIED,
              verifiedAt: new Date(),
              verificationMethod: otpResult.isSandbox ? 'SANDBOX_OTP' : 'EMAIL_OTP',
              verifiedBy: otpResult.isSandbox ? 'SANDBOX_OTP' : 'SYSTEM_OTP_VERIFICATION',
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorId: targetUser.id,
          collegeId: college.id,
          action: isAutoDomainVerified ? 'MEMBERSHIP_VERIFIED' : 'EMAIL_VERIFIED_PENDING_ADMIN_REVIEW',
          resourceType: 'COLLEGE_MEMBERSHIP',
          resourceId: membership?.id || targetUser.id,
          ipAddress: ip,
          metadata: JSON.stringify({
            collegeId: college.id,
            collegeName: college.name,
            method: otpResult.isSandbox ? 'SANDBOX_OTP' : 'EMAIL_OTP',
          }),
        },
      });
    });

    const response = NextResponse.json({
      success: true,
      message: isAutoDomainVerified
        ? 'College membership successfully verified. Institutional access granted.'
        : 'Email verified. Your campus administrator will review and approve your institutional membership.',
      pendingAdminReview: !isAutoDomainVerified,
      college: {
        id: college.id,
        name: college.name,
        slug: college.slug,
      },
    });

    if (sessionUser && sessionUser.id === targetUser.id) {
      const fresh = await refreshSessionCookie(targetUser.id, req);
      response.cookies.set(SESSION_COOKIE_NAME, fresh.token, getSessionCookieOptions(fresh.expiresAt));
    }

    return response;
  } catch (error) {
    console.error('Verify college error:', error);
    return NextResponse.json(
      { error: 'Failed to complete college verification.' },
      { status: 500 }
    );
  }
}
