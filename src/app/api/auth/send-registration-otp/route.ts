import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { resolveCollegeFromEmail } from '@/lib/college/resolve-college';
import { createEmailVerificationOTP } from '@/lib/auth/emailVerification';
import { errorResponse } from '@/lib/auth/tenant';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const sendOtpSchema = z.object({
  email: z.string().trim().email('Valid institutional email required').toLowerCase(),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`send-reg-otp:ip:${ip}`, 5, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Verification service temporarily unavailable. Please try again shortly.'
            : 'Too many OTP requests. Please wait a few minutes before trying again.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = sendOtpSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Valid email is required' },
        { status: 400 }
      );
    }

    const { email } = result.data;

    const emailRate = await checkDistributedRateLimit(`send-reg-otp:email:${email}`, 4, 15 * 60 * 1000);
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

    const resolution = await resolveCollegeFromEmail(email);
    if (!resolution.success) {
      return NextResponse.json(
        { error: resolution.message, code: resolution.code },
        { status: 400 }
      );
    }

    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUser) {
      return NextResponse.json(
        { error: 'An account with this institutional email already exists. Please sign in instead.' },
        { status: 409 }
      );
    }

    await createEmailVerificationOTP(email, resolution.collegeId, undefined, {
      purpose: 'REGISTRATION',
      collegeName: resolution.collegeName,
      enforceCooldown: true,
    });

    return NextResponse.json({
      success: true,
      message: `A 6-digit verification code has been sent to ${email}.`,
      college: {
        id: resolution.collegeId,
        name: resolution.collegeName,
        shortName: resolution.shortName,
        slug: resolution.slug,
        domain: resolution.domain,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
