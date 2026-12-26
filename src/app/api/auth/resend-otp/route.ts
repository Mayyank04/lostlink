import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { createEmailVerificationOTP } from '@/lib/auth/emailVerification';
import { resolveCollegeFromEmail } from '@/lib/college/resolve-college';
import { isSandboxModeEnabled, SANDBOX_OTP } from '@/lib/auth/sandbox';
import { errorResponse } from '@/lib/auth/tenant';
import { UserStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const resendSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    // Standalone per-IP rate limit (M-3)
    const ipRate = await checkDistributedRateLimit(`resend-otp:ip:${ip}`, 10, 5 * 60 * 1000);
    if (!ipRate.allowed) {
      return NextResponse.json(
        {
          error: ipRate.unavailable
            ? 'Verification service temporarily unavailable. Please try again shortly.'
            : 'Too many verification code requests. Please wait a few minutes before trying again.',
        },
        { status: ipRate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = resendSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json({ error: 'Valid email address is required' }, { status: 400 });
    }

    const { email } = result.data;

    // Standalone per-email rate limit prevents distributed bombing of one inbox (M-3)
    const emailRate = await checkDistributedRateLimit(
      `resend-otp:email:${email}`,
      4,
      15 * 60 * 1000
    );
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

    // Combined per-IP + email rate limit: max 3 resends per 5 minutes
    const rate = await checkDistributedRateLimit(`resend-otp:${ip}:${email}`, 3, 5 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Verification service temporarily unavailable. Please try again shortly.'
            : 'Too many verification code requests. Please wait a few minutes before trying again.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email },
      include: { memberships: { include: { college: true } } },
    });

    // Anti-enumeration: uniform response if account doesn't exist, is suspended, or is already verified
    const sandbox = isSandboxModeEnabled();
    const uniformMessage = sandbox
      ? `LOCAL SANDBOX MODE — If an unverified account exists, use test OTP: ${SANDBOX_OTP}`
      : 'If an unverified account matches that email, a fresh 6-digit verification code has been sent.';

    if (!user || user.status !== UserStatus.ACTIVE || user.emailVerified) {
      return NextResponse.json({
        success: true,
        sandboxMode: sandbox,
        message: uniformMessage,
      });
    }

    // Authoritatively resolve college (never trust client-supplied collegeId!)
    const resolution = await resolveCollegeFromEmail(email);
    let effectiveCollegeId: string | undefined;
    let effectiveCollegeName: string | undefined;

    if (resolution.success) {
      effectiveCollegeId = resolution.collegeId;
      effectiveCollegeName = resolution.collegeName;
    } else {
      const pendingManual = user.memberships.find(
        (m) => m.verificationMethod === 'ADMIN_MANUAL_REVIEW' && m.college.status === 'ACTIVE' && !m.college.isArchived
      );
      if (!pendingManual) {
        return NextResponse.json({
          success: true,
          sandboxMode: sandbox,
          message: uniformMessage,
        });
      }
      effectiveCollegeId = pendingManual.collegeId;
      effectiveCollegeName = pendingManual.college.name;
    }

    await createEmailVerificationOTP(email, effectiveCollegeId, user.id, {
      purpose: 'REGISTRATION',
      collegeName: effectiveCollegeName,
      enforceCooldown: true,
    });

    return NextResponse.json({
      success: true,
      sandboxMode: sandbox,
      message: uniformMessage,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
