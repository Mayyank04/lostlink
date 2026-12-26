import { NextResponse } from 'next/server';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { handoverService } from '@/server/services/handover.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);
    const { id } = await params;

    const rate = await checkDistributedRateLimit(`handover-regen:${user.id}:${ip}`, 8, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Handover service temporarily unavailable. Please try again shortly.'
            : 'Too many code regeneration attempts. Please wait a few minutes.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const handover = await handoverService.issueOrRegenerateHandover(user, {
      claimIdOrChallengeId: id,
      requireRegeneratePermission: true,
    });

    return NextResponse.json({
      success: true,
      message: 'New handover verification code generated.',
      handover,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
