import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { handoverService } from '@/server/services/handover.service';
import { HandoverStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const confirmHandoverSchema = z.object({
  code: z.string().trim().max(16).optional(),
  qrToken: z.string().trim().max(128).optional(),
  moderatorOverride: z.boolean().optional(),
  notes: z.string().trim().max(1000).optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);
    const { id } = await params;

    // Rate limit verification calls per challenge/IP in addition to persistent DB attempt lockout
    const rate = await checkDistributedRateLimit(`handover-confirm:${id}:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Handover verification temporarily unavailable. Please try again shortly.'
            : 'Too many verification attempts for this handover. Please wait 15 minutes or regenerate the code.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = confirmHandoverSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Invalid input' },
        { status: 400 }
      );
    }

    const confirmed = await handoverService.confirmHandover(user, {
      claimIdOrChallengeId: id,
      code: result.data.code,
      qrToken: result.data.qrToken,
      moderatorOverride: result.data.moderatorOverride,
      notes: result.data.notes,
    });

    // Safe response: NEVER expose codeHash, qrTokenHash, or privateEvidenceReference
    return NextResponse.json({
      success: true,
      message: 'Physical handover verified. Item status updated to RETURNED.',
      handover: {
        id: confirmed.challengeId,
        claimId: confirmed.claimId,
        status: HandoverStatus.CONFIRMED,
        confirmedAt: confirmed.confirmedAt,
      },
      claim: {
        id: confirmed.claimId,
        referenceNumber: confirmed.claimRef,
        status: confirmed.claimStatus,
      },
      item: {
        id: confirmed.itemId,
        reportNumber: confirmed.itemReportNumber,
        status: confirmed.itemStatus,
      },
      linkedLostItemId: confirmed.linkedLostItemId,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
