import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { hashPassword } from '@/lib/auth/password';
import { createSession, getSessionCookieOptions, SESSION_COOKIE_NAME } from '@/lib/auth/session';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import {
  createEmailVerificationOTP,
  verifyEmailVerificationOTP,
} from '@/lib/auth/emailVerification';
import { resolveCollegeFromEmail } from '@/lib/college/resolve-college';
import { getDefaultInstitution, isMultiUniversityEnabled } from '@/lib/config/institution';
import { verifyTurnstileToken } from '@/lib/security/turnstile';
import { errorResponse } from '@/lib/auth/tenant';
import { CollegeStatus, MembershipStatus, UserRole, UserStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').max(120),
  email: z.string().trim().email('Valid email address required').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must not exceed 128 characters'),
  collegeId: z.string().trim().optional(),
  studentId: z.string().trim().max(64).optional(),
  otp: z.string().trim().optional(),
  otpCode: z.string().trim().optional(),
  manualVerification: z.boolean().optional(),
  verificationNotes: z.string().trim().max(500).optional(),
  turnstileToken: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`register:ip:${ip}`, 8, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Registration service is temporarily unavailable. Please try again shortly.'
            : 'Too many registration attempts. Please try again shortly.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = registerSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Invalid input data' },
        { status: 400 }
      );
    }

    // Check openRegistration platform setting
    const regSetting = await prisma.platformSetting.findUnique({
      where: { key: 'openRegistration' },
    });
    if (regSetting && regSetting.value === 'false') {
      return NextResponse.json(
        { error: 'New student registrations are currently paused by the platform administrator.' },
        { status: 403 }
      );
    }

    const {
      name,
      email,
      password,
      collegeId,
      studentId,
      manualVerification,
      verificationNotes,
      turnstileToken,
    } = result.data;

    const turnstile = await verifyTurnstileToken(turnstileToken, ip);
    if (!turnstile.verified) {
      return NextResponse.json(
        { error: turnstile.error || 'Human verification check failed.' },
        { status: 400 }
      );
    }

    // 1. Check for existing account FIRST (before consuming any OTP!)
    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existingUser) {
      return NextResponse.json(
        { error: 'An account with this email already exists. Please sign in.' },
        { status: 409 }
      );
    }

    // 2. Resolve college either automatically from verified institutional domain OR via manual admin-reviewed request
    let targetCollegeId: string;
    let collegeName: string;
    let verificationMethod: string = 'EMAIL_OTP';
    let allowAutoMembershipVerification = true;

    const resolution = await resolveCollegeFromEmail(email);

    const multiUni = isMultiUniversityEnabled();
    const defaultInst = !multiUni ? await getDefaultInstitution() : null;

    if (resolution.success) {
      if (!multiUni && defaultInst && resolution.collegeId !== defaultInst.id) {
        return NextResponse.json(
          {
            error: `LostLink is currently open exclusively for ${defaultInst.name}. Additional institutions will be activated in a future release.`,
          },
          { status: 403 }
        );
      }
      targetCollegeId = resolution.collegeId;
      collegeName = resolution.collegeName;

      if (collegeId && collegeId !== targetCollegeId) {
        const requestedCollege = await prisma.college.findUnique({
          where: { id: collegeId },
          select: { name: true },
        });
        const requestedName = requestedCollege?.name || 'the selected institution';
        return NextResponse.json(
          {
            error: `Email domain "@${resolution.domain}" belongs to ${resolution.collegeName} and cannot be used to register under ${requestedName}.`,
          },
          { status: 400 }
        );
      }
    } else if (manualVerification && (collegeId || (!multiUni && defaultInst))) {
      // Supported alternative for students without an institutional email address:
      // creates a PENDING membership requiring University Administrator review & approval.
      const resolvedManualCollegeId = multiUni ? collegeId : defaultInst?.id || collegeId;
      if (!resolvedManualCollegeId) {
        return NextResponse.json(
          { error: 'Please select an active institution for membership review.' },
          { status: 400 }
        );
      }
      if (!studentId || studentId.length < 2) {
        return NextResponse.json(
          {
            error:
              'Your official Student ID / Roll Number is required when requesting administrator-reviewed campus verification.',
          },
          { status: 400 }
        );
      }

      const selectedCollege = await prisma.college.findUnique({
        where: { id: resolvedManualCollegeId },
      });

      if (!selectedCollege || selectedCollege.status !== CollegeStatus.ACTIVE || selectedCollege.isArchived) {
        return NextResponse.json(
          { error: 'Selected institution is not active or available for membership requests.' },
          { status: 400 }
        );
      }

      targetCollegeId = selectedCollege.id;
      collegeName = selectedCollege.name;
      verificationMethod = 'ADMIN_MANUAL_REVIEW';
      allowAutoMembershipVerification = false;
    } else {
      return NextResponse.json(
        { error: resolution.message, code: resolution.code },
        { status: 400 }
      );
    }

    const college = await prisma.college.findUnique({
      where: { id: targetCollegeId },
    });

    if (!college || college.status !== CollegeStatus.ACTIVE || college.isArchived) {
      return NextResponse.json(
        { error: 'Selected institution is currently suspended or inactive.' },
        { status: 400 }
      );
    }

    // 3. Optional pre-verification OTP validation (only activates membership automatically for verified domains)
    const otpCandidate = result.data.otpCode || result.data.otp;
    let isPreVerified = false;
    let usedSandbox = false;

    if (otpCandidate && allowAutoMembershipVerification) {
      const otpCheck = await verifyEmailVerificationOTP(email, otpCandidate, college.id);
      if (!otpCheck.success) {
        return NextResponse.json(
          { error: otpCheck.error || 'Invalid or expired verification code.' },
          { status: 400 }
        );
      }
      isPreVerified = true;
      usedSandbox = Boolean(otpCheck.isSandbox);
    }

    const membershipStatus =
      isPreVerified && allowAutoMembershipVerification
        ? MembershipStatus.VERIFIED
        : MembershipStatus.PENDING;

    const passwordHash = await hashPassword(password);

    const newUser = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          name,
          email,
          passwordHash,
          role: UserRole.STUDENT,
          status: UserStatus.ACTIVE,
          emailVerified: isPreVerified ? new Date() : null,
          isOnboarded: false,
        },
      });

      await tx.collegeMembership.create({
        data: {
          userId: user.id,
          collegeId: college.id,
          status: membershipStatus,
          studentIdentifier: studentId || null,
          verificationMethod: usedSandbox ? 'SANDBOX_OTP' : verificationMethod,
          verificationNotes: verificationNotes || null,
          verifiedAt: membershipStatus === MembershipStatus.VERIFIED ? new Date() : null,
          verifiedBy:
            membershipStatus === MembershipStatus.VERIFIED
              ? usedSandbox
                ? 'SANDBOX_OTP'
                : 'SYSTEM_OTP_VERIFICATION'
              : null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: college.id,
          action: 'USER_REGISTERED',
          resourceType: 'USER',
          resourceId: user.id,
          ipAddress: ip,
          metadata: JSON.stringify({
            membershipStatus,
            verificationMethod,
            verifiedViaOtp: isPreVerified,
          }),
        },
      });

      return user;
    });

    // 4. Dispatch real verification OTP email when not already pre-verified
    if (!isPreVerified) {
      await createEmailVerificationOTP(newUser.email, college.id, newUser.id, {
        purpose: 'REGISTRATION',
        collegeName: college.name,
      });
    }

    const { token, expiresAt } = await createSession(newUser.id, req);

    const redirectTo =
      membershipStatus === MembershipStatus.VERIFIED
        ? '/onboarding/student'
        : '/auth/verify-college';

    const response = NextResponse.json(
      {
        message:
          membershipStatus === MembershipStatus.VERIFIED
            ? 'Account created and verified successfully.'
            : !allowAutoMembershipVerification
            ? 'Account created. Verify your email address while your campus administrator reviews your membership request.'
            : 'Account created. A 6-digit verification code has been sent to your institutional email.',
        redirectTo,
        user: {
          id: newUser.id,
          name: newUser.name,
          email: newUser.email,
          role: newUser.role,
          collegeId: college.id,
          collegeName,
          membershipStatus,
          emailVerified: Boolean(newUser.emailVerified),
          isOnboarded: false,
        },
      },
      { status: 201 }
    );

    response.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(expiresAt));
    return response;
  } catch (error) {
    return errorResponse(error);
  }
}
