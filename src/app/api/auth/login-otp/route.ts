import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { resolveCollegeFromEmail } from '@/lib/college/resolve-college';
import { verifyEmailVerificationOTP } from '@/lib/auth/emailVerification';
import {
  createSession,
  destroyRequestSessionRecord,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from '@/lib/auth/session';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { assertNotInMaintenanceMode } from '@/lib/config/platformSettings';
import { errorResponse } from '@/lib/auth/tenant';
import { UserRole, MembershipStatus, UserStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const loginOtpSchema = z.object({
  email: z.string().trim().email('Valid institutional email required').toLowerCase(),
  otp: z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits'),
  collegeId: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const ipRate = await checkDistributedRateLimit(`login-otp:ip:${ip}`, 15, 5 * 60 * 1000);
    if (!ipRate.allowed) {
      return NextResponse.json(
        {
          error: ipRate.unavailable
            ? 'Verification service temporarily unavailable. Please try again shortly.'
            : 'Too many login attempts. Please wait a few minutes before trying again.',
        },
        { status: ipRate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = loginOtpSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Valid email and 6-digit OTP code required' },
        { status: 400 }
      );
    }

    const { email, otp, collegeId } = result.data;

    const emailRate = await checkDistributedRateLimit(`login-otp:email:${email}`, 8, 10 * 60 * 1000);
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

    // 1. Authoritative Server-Side Institutional Domain Resolution
    const resolution = await resolveCollegeFromEmail(email);
    if (!resolution.success) {
      return NextResponse.json(
        { error: resolution.message, code: resolution.code },
        { status: 400 }
      );
    }

    const targetCollegeId = resolution.collegeId;
    if (collegeId && collegeId !== targetCollegeId) {
      return NextResponse.json(
        {
          error: `Email domain "@${resolution.domain}" belongs to ${resolution.collegeName}. You cannot select a different institution.`,
        },
        { status: 400 }
      );
    }

    await assertNotInMaintenanceMode(null);

    // 2. Check existing user BEFORE OTP verification for admin-only restriction
    const preLookupUser = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        role: true,
        status: true,
        memberships: { select: { role: true } },
      },
    });

    const isAdminRole =
      preLookupUser &&
      (preLookupUser.role === UserRole.PLATFORM_ADMIN ||
        preLookupUser.role === UserRole.COLLEGE_ADMIN ||
        preLookupUser.role === UserRole.COLLEGE_MODERATOR ||
        preLookupUser.role === UserRole.CAMPUS_SECURITY ||
        preLookupUser.memberships.some((m) => m.role != null && m.role !== UserRole.STUDENT));

    if (isAdminRole) {
      return NextResponse.json(
        {
          error:
            'Administrative and campus staff accounts must sign in with password credentials through the dedicated administrator login portal.',
        },
        { status: 403 }
      );
    }

    // 3. Validate cryptographic OTP strictly bound to LOGIN_OTP purpose, email, and college (H-1)
    const otpResult = await verifyEmailVerificationOTP(email, otp, targetCollegeId, {
      purpose: 'LOGIN_OTP',
      allowSandbox: true,
    });
    if (!otpResult.success) {
      return NextResponse.json(
        { error: otpResult.error || 'Invalid or expired verification code.' },
        { status: 400 }
      );
    }

    // 4. User Lookup or Auto-Registration (Student only)
    let user = await prisma.user.findUnique({
      where: { email },
      include: {
        studentProfile: true,
        memberships: {
          include: { college: true },
        },
      },
    });

    if (user) {
      if (user.status !== UserStatus.ACTIVE) {
        return NextResponse.json(
          { error: 'Your account is suspended or inactive. Please contact institutional support.' },
          { status: 403 }
        );
      }

      // CRITICAL: Never reactivate SUSPENDED or REJECTED memberships via OTP!
      const existingMembership = user.memberships.find((m) => m.collegeId === targetCollegeId);
      if (
        existingMembership &&
        (existingMembership.status === MembershipStatus.SUSPENDED ||
          existingMembership.status === MembershipStatus.REJECTED)
      ) {
        return NextResponse.json(
          {
            error:
              'Your campus membership has been suspended or declined by your institution. Please contact your campus administrator.',
          },
          { status: 403 }
        );
      }

      user = await prisma.$transaction(async (tx) => {
        if (!existingMembership) {
          await tx.collegeMembership.create({
            data: {
              userId: user!.id,
              collegeId: targetCollegeId,
              role: UserRole.STUDENT,
              status: MembershipStatus.VERIFIED,
              verifiedAt: new Date(),
              verificationMethod: otpResult.isSandbox ? 'SANDBOX_OTP' : 'EMAIL_OTP',
              verifiedBy: 'SYSTEM_OTP_VERIFICATION',
            },
          });
        } else if (existingMembership.status === MembershipStatus.PENDING) {
          await tx.collegeMembership.update({
            where: { id: existingMembership.id },
            data: {
              role: existingMembership.role ?? UserRole.STUDENT,
              status: MembershipStatus.VERIFIED,
              verifiedAt: new Date(),
              verificationMethod: otpResult.isSandbox ? 'SANDBOX_OTP' : 'EMAIL_OTP',
              verifiedBy: 'SYSTEM_OTP_VERIFICATION',
            },
          });
        }

        const updatedUser = await tx.user.update({
          where: { id: user!.id },
          data: {
            emailVerified: user!.emailVerified || new Date(),
            lastLoginAt: new Date(),
          },
          include: {
            studentProfile: true,
            memberships: {
              include: { college: true },
            },
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: updatedUser.id,
            collegeId: targetCollegeId,
            action: 'USER_LOGIN_OTP',
            resourceType: 'USER',
            resourceId: updatedUser.id,
            ipAddress: ip,
            metadata: JSON.stringify({
              emailDomain: resolution.domain,
              isSandbox: Boolean(otpResult.isSandbox),
            }),
          },
        });

        return updatedUser;
      });
    } else {
      // Check platform openRegistration setting before auto-registering new student
      const regSetting = await prisma.platformSetting.findUnique({
        where: { key: 'openRegistration' },
      });
      if (regSetting && regSetting.value === 'false') {
        return NextResponse.json(
          { error: 'New student registration is currently closed by the platform administrator.' },
          { status: 403 }
        );
      }

      user = await prisma.$transaction(async (tx) => {
        const newUser = await tx.user.create({
          data: {
            name: email.split('@')[0],
            email,
            role: UserRole.STUDENT,
            status: UserStatus.ACTIVE,
            emailVerified: new Date(),
            isOnboarded: false,
            lastLoginAt: new Date(),
          },
          include: {
            studentProfile: true,
            memberships: {
              include: { college: true },
            },
          },
        });

        await tx.collegeMembership.create({
          data: {
            userId: newUser.id,
            collegeId: targetCollegeId,
            role: UserRole.STUDENT,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
            verificationMethod: otpResult.isSandbox ? 'SANDBOX_OTP' : 'EMAIL_OTP',
            verifiedBy: 'SYSTEM_OTP_VERIFICATION',
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: newUser.id,
            collegeId: targetCollegeId,
            action: 'STUDENT_REGISTERED_VIA_OTP',
            resourceType: 'USER',
            resourceId: newUser.id,
            ipAddress: ip,
            metadata: JSON.stringify({
              emailDomain: resolution.domain,
              isSandbox: Boolean(otpResult.isSandbox),
            }),
          },
        });

        return newUser;
      });
    }

    // 5. Rotate any prior session record, create fresh Session & set cookie (L-2)
    await destroyRequestSessionRecord(req);
    const { token, expiresAt } = await createSession(user.id, req);

    const isOnboarded = Boolean(user.isOnboarded || user.studentProfile?.isOnboardingDone);
    const redirectTo = isOnboarded
      ? resolution.slug
        ? `/campus/${resolution.slug}/dashboard`
        : '/dashboard'
      : '/onboarding/student';

    const response = NextResponse.json({
      success: true,
      message: 'Signed in successfully.',
      redirectTo,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        image: user.image,
        emailVerified: user.emailVerified,
        isOnboarded,
        collegeId: targetCollegeId,
        collegeName: resolution.collegeName,
        collegeSlug: resolution.slug,
      },
    });

    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(expiresAt));
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
