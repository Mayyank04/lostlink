import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { hashPassword, verifyPassword } from '@/lib/auth/password';
import {
  createSession,
  destroyRequestSessionRecord,
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from '@/lib/auth/session';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import {
  createEmailVerificationOTP,
  verifyEmailVerificationOTP,
} from '@/lib/auth/emailVerification';
import { resolveCollegeFromEmail } from '@/lib/college/resolve-college';
import {
  isMultiUniversityEnabled,
  resolveDefaultInstitutionStatus,
} from '@/lib/config/institution';
import { verifyTurnstileToken } from '@/lib/security/turnstile';
import { assertNotInMaintenanceMode } from '@/lib/config/platformSettings';
import { errorResponse } from '@/lib/auth/tenant';
import { logger } from '@/lib/logger';
import { CollegeStatus, MembershipStatus, Prisma, UserRole, UserStatus } from '@prisma/client';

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
  registrationMode: z.enum(['university_email', 'manual_review']).optional(),
  manualVerification: z.boolean().optional(),
  verificationNotes: z.string().trim().max(500).optional(),
  acceptedTerms: z.boolean().optional(),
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
    await assertNotInMaintenanceMode(null);

    if (regSetting && regSetting.value === 'false') {
      return NextResponse.json(
        {
          error: 'New student registrations are currently paused by the platform administrator.',
          code: 'REGISTRATION_CLOSED',
        },
        { status: 403 }
      );
    }

    const {
      name,
      email,
      password,
      collegeId,
      studentId,
      registrationMode,
      manualVerification,
      verificationNotes,
      turnstileToken,
    } = result.data;

    // Standalone per-email rate limit (M-3) preventing distributed registration spam against one address
    const emailRate = await checkDistributedRateLimit(`register:email:${email}`, 5, 15 * 60 * 1000);
    if (!emailRate.allowed) {
      return NextResponse.json(
        {
          error: emailRate.unavailable
            ? 'Registration service is temporarily unavailable. Please try again shortly.'
            : 'Too many registration attempts for this email. Please wait a few minutes.',
        },
        { status: emailRate.unavailable ? 503 : 429 }
      );
    }

    // Resolve explicit mode — NEVER silently override manual_review into university_email mode
    const isManualMode =
      registrationMode === 'manual_review' ||
      (registrationMode === undefined && manualVerification === true);

    const turnstile = await verifyTurnstileToken(turnstileToken, ip, {
      expectedAction: 'register',
    });
    if (!turnstile.verified) {
      return NextResponse.json(
        {
          error: turnstile.error || 'Human verification check failed.',
          code: turnstile.misconfigured ? 'TURNSTILE_MISCONFIGURED' : 'TURNSTILE_FAILED',
        },
        { status: turnstile.misconfigured ? 503 : 400 }
      );
    }

    // Check launch institution readiness in single-university mode BEFORE proceeding
    const multiUni = isMultiUniversityEnabled();
    const defaultInstResolution = !multiUni ? await resolveDefaultInstitutionStatus() : null;

    if (!multiUni && defaultInstResolution) {
      if (
        defaultInstResolution.status === 'database_unavailable' ||
        defaultInstResolution.status === 'schema_not_migrated'
      ) {
        return NextResponse.json(
          {
            error:
              'LostLink database setup is temporarily unavailable. Please try again in a moment.',
            code: defaultInstResolution.status.toUpperCase(),
          },
          { status: 503 }
        );
      }
      if (!defaultInstResolution.institution) {
        return NextResponse.json(
          {
            error:
              'IILM University configuration has not been initialized yet. An administrator must complete setup before registrations open.',
            code: 'INSTITUTION_NOT_INITIALIZED',
          },
          { status: 503 }
        );
      }
    }

    const defaultInst = defaultInstResolution?.institution || null;

    // 1. Check for existing account FIRST (with safe pending-verification recovery!)
    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        name: true,
        email: true,
        passwordHash: true,
        role: true,
        status: true,
        emailVerified: true,
        memberships: {
          select: {
            collegeId: true,
            status: true,
            verificationMethod: true,
            college: { select: { id: true, name: true } },
          },
        },
      },
    });

    if (existingUser) {
      // Safe recovery for an unverified pending student account whose earlier verification email
      // failed to send or expired (no active unexpired VerificationToken exists).
      // Requires proving ownership with the exact password set during initial signup.
      if (
        !existingUser.emailVerified &&
        existingUser.status === UserStatus.ACTIVE &&
        existingUser.role === UserRole.STUDENT &&
        existingUser.passwordHash &&
        (await verifyPassword(existingUser.passwordHash, password))
      ) {
        const activeToken = await prisma.verificationToken.findFirst({
          where: {
            identifier: email,
            consumedAt: null,
            expiresAt: { gt: new Date() },
          },
          select: { id: true },
        });

        const primaryMembership = existingUser.memberships[0];
        const targetCid = primaryMembership?.collegeId || defaultInst?.id;
        const targetCName = primaryMembership?.college?.name || defaultInst?.name || 'IILM University';
        const pendingManual = primaryMembership?.verificationMethod === 'ADMIN_MANUAL_REVIEW';

        if (!activeToken) {
          let emailDispatched = false;
          let emailError: string | undefined;
          try {
            await createEmailVerificationOTP(existingUser.email, targetCid, existingUser.id, {
              purpose: 'REGISTRATION',
              collegeName: targetCName,
              enforceCooldown: false,
            });
            emailDispatched = true;
          } catch (err) {
            emailError =
              err instanceof Error
                ? err.message
                : 'Verification email could not be delivered right now.';
            logger.warn('[Register] Recovery OTP delivery failed', {
              userId: existingUser.id,
              error: emailError,
            });
          }

          await destroyRequestSessionRecord(req);
          const { token, expiresAt } = await createSession(existingUser.id, req);
          const verifyParams = new URLSearchParams({
            email: existingUser.email,
            ...(targetCid ? { college: targetCid } : {}),
            ...(pendingManual ? { mode: 'manual' } : {}),
            ...(!emailDispatched ? { emailFailed: '1' } : {}),
          });
          const redirectTo = `/auth/verify-college?${verifyParams.toString()}`;

          const res = NextResponse.json(
            {
              recovered: true,
              emailDispatched,
              ...(emailError ? { emailError } : {}),
              message: emailDispatched
                ? 'We found your pending registration and sent a fresh 6-digit verification code to your email.'
                : 'Your pending account is ready, but email delivery is temporarily unavailable. Use Resend Code on the verification screen shortly.',
              redirectTo,
              membershipStatus: primaryMembership?.status || MembershipStatus.PENDING,
              user: {
                id: existingUser.id,
                name: existingUser.name,
                email: existingUser.email,
                role: existingUser.role,
                collegeId: targetCid || null,
                collegeName: targetCName,
                membershipStatus: primaryMembership?.status || MembershipStatus.PENDING,
                emailVerified: false,
                isOnboarded: false,
              },
            },
            { status: 200 }
          );
          res.cookies.set(SESSION_COOKIE_NAME, token, getSessionCookieOptions(expiresAt));
          return res;
        }

        // An active verification code is already pending — return 409 Conflict with recovery URL
        const verifyParams = new URLSearchParams({
          email: existingUser.email,
          ...(targetCid ? { college: targetCid } : {}),
          ...(pendingManual ? { mode: 'manual' } : {}),
        });
        return NextResponse.json(
          {
            error:
              'An account with this email already exists and has a pending verification code. Check your inbox or continue to email verification.',
            code: 'PENDING_VERIFICATION_EXISTS',
            recoveryUrl: `/auth/verify-college?${verifyParams.toString()}`,
          },
          { status: 409 }
        );
      }

      return NextResponse.json(
        {
          error:
            'An account with this email already exists. Please sign in, reset your password, or verify your pending email.',
          code: 'ACCOUNT_EXISTS',
        },
        { status: 409 }
      );
    }

    // 2. Enforce explicit registration workflow (Method A vs Method B)
    let targetCollegeId: string;
    let collegeName: string;
    let verificationMethod: string;
    let allowAutoMembershipVerification: boolean;

    const resolution = await resolveCollegeFromEmail(email);

    if (isManualMode) {
      // Method B: Student explicitly chose "No University Email" (administrator-reviewed membership).
      // If they typed an already-approved institutional email, do NOT silently switch workflows —
      // instruct them cleanly to switch to Method A (University Email).
      if (resolution.success && (!defaultInst || resolution.collegeId === defaultInst.id)) {
        return NextResponse.json(
          {
            error: `Your email "@${resolution.domain}" is an approved ${resolution.collegeName} domain. Switch to "University Email" registration for automatic campus verification.`,
            code: 'USE_UNIVERSITY_EMAIL_MODE',
            suggestedMode: 'university_email',
            college: {
              id: resolution.collegeId,
              name: resolution.collegeName,
              domain: resolution.domain,
            },
          },
          { status: 400 }
        );
      }

      const resolvedManualCollegeId = multiUni ? collegeId : defaultInst?.id;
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
              'Your official Student Enrollment Number / Roll Number is required when requesting administrator-reviewed campus verification.',
          },
          { status: 400 }
        );
      }

      const selectedCollege = await prisma.college.findUnique({
        where: { id: resolvedManualCollegeId },
      });

      if (
        !selectedCollege ||
        selectedCollege.status !== CollegeStatus.ACTIVE ||
        selectedCollege.isArchived
      ) {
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
      // Method A: University Email registration
      if (!resolution.success) {
        return NextResponse.json(
          {
            error: resolution.message,
            code: resolution.code,
            suggestedMode:
              resolution.code === 'PUBLIC_EMAIL_PROVIDER' ||
              resolution.code === 'UNREGISTERED_DOMAIN' ||
              resolution.code === 'DOMAIN_PENDING_VERIFICATION'
                ? 'manual_review'
                : undefined,
          },
          { status: 400 }
        );
      }

      if (!multiUni && defaultInst && resolution.collegeId !== defaultInst.id) {
        return NextResponse.json(
          {
            error: `LostLink is currently open exclusively for ${defaultInst.name}. Additional institutions will be activated in a future release.`,
            code: 'INSTITUTION_OUT_OF_SCOPE',
          },
          { status: 403 }
        );
      }

      targetCollegeId = resolution.collegeId;
      collegeName = resolution.collegeName;
      verificationMethod = 'EMAIL_OTP';
      allowAutoMembershipVerification = true;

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

    // 3. Optional pre-verification OTP validation (only activates membership automatically for Method A)
    const otpCandidate = result.data.otpCode || result.data.otp;
    let isPreVerified = false;
    let usedSandbox = false;

    if (otpCandidate && allowAutoMembershipVerification) {
      const otpCheck = await verifyEmailVerificationOTP(email, otpCandidate, college.id, {
        purpose: 'REGISTRATION',
        allowSandbox: true,
      });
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

    let newUser;
    try {
      newUser = await prisma.$transaction(async (tx) => {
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
            role: UserRole.STUDENT,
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
              registrationMode: isManualMode ? 'manual_review' : 'university_email',
              membershipStatus,
              verificationMethod,
              verifiedViaOtp: isPreVerified,
            }),
          },
        });

        return user;
      });
    } catch (txErr) {
      // Handle race condition from concurrent duplicate registrations cleanly
      if (txErr instanceof Prisma.PrismaClientKnownRequestError && txErr.code === 'P2002') {
        return NextResponse.json(
          {
            error: 'An account with this email was just registered. Please sign in or verify your email.',
            code: 'ACCOUNT_EXISTS',
          },
          { status: 409 }
        );
      }
      throw txErr;
    }

    // 4. Dispatch verification OTP email cleanly — if provider fails, preserve account & guide recovery
    let emailDispatched = isPreVerified;
    let emailError: string | undefined;

    if (!isPreVerified) {
      try {
        await createEmailVerificationOTP(newUser.email, college.id, newUser.id, {
          purpose: 'REGISTRATION',
          collegeName: college.name,
        });
        emailDispatched = true;
      } catch (err) {
        emailDispatched = false;
        emailError =
          err instanceof Error
            ? err.message
            : 'Unable to send verification email right now. Use Resend Code shortly.';
        logger.error('[Register] Verification OTP email delivery failed after account creation', {
          userId: newUser.id,
          collegeId: college.id,
          error: emailError,
        });
      }
    }

    await destroyRequestSessionRecord(req);
    const { token, expiresAt } = await createSession(newUser.id, req);

    const verifyParams = new URLSearchParams({
      email: newUser.email,
      college: college.id,
      ...(isManualMode ? { mode: 'manual' } : {}),
      ...(!emailDispatched ? { emailFailed: '1' } : {}),
    });

    const redirectTo =
      membershipStatus === MembershipStatus.VERIFIED
        ? '/onboarding/student'
        : `/auth/verify-college?${verifyParams.toString()}`;

    const message =
      membershipStatus === MembershipStatus.VERIFIED
        ? 'Account created and verified successfully.'
        : !emailDispatched
        ? 'Account created, but we could not send the verification code right now. Continue to the verification page and tap "Resend Code" shortly.'
        : isManualMode
        ? 'Account created. Verify your personal email address using the 6-digit code we sent while a campus administrator reviews your Student ID.'
        : 'Account created. A 6-digit verification code has been sent to your university email.';

    const response = NextResponse.json(
      {
        message,
        redirectTo,
        emailDispatched,
        ...(emailError ? { emailError } : {}),
        membershipStatus,
        registrationMode: isManualMode ? 'manual_review' : 'university_email',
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
