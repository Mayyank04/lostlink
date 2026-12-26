import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { handoverService } from '@/server/services/handover.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createHandoverSchema = z.object({
  claimId: z.string().min(1, 'Claim ID is required'),
  handoverLocation: z.string().trim().max(200).optional(),
  verificationMethod: z.enum(['OTP', 'QR', 'MANUAL_MODERATOR']).default('OTP'),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);

    const rate = await checkDistributedRateLimit(`handover-init:${user.id}:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Handover service temporarily unavailable. Please try again shortly.'
            : 'Too many handover code requests. Please wait a few minutes.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = createHandoverSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Invalid input' },
        { status: 400 }
      );
    }

    const handover = await handoverService.issueOrRegenerateHandover(user, {
      claimIdOrChallengeId: result.data.claimId,
      handoverLocation: result.data.handoverLocation,
      verificationMethod: result.data.verificationMethod,
    });

    return NextResponse.json({
      success: true,
      message: 'Handover challenge initialized.',
      handover,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
