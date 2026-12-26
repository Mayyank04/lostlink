import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { claimService, serializeClaimForViewer } from '@/server/services/claim.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reviewClaimSchema = z.object({
  status: z.enum(['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'DISPUTED', 'CANCELLED']),
  reviewNotes: z.string().trim().max(1000).optional(),
  reasonCode: z.string().trim().max(80).optional(),
  handoverLocation: z.string().trim().max(200).optional(),
});

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const claim = await claimService.getClaimById(user, id);

    return NextResponse.json({
      claim: serializeClaimForViewer(claim, user),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `claim-review:${user.id}:${getClientIp(req)}`,
      20,
      10 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const { id } = await params;

    const body = await req.json().catch(() => null);
    const result = reviewClaimSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Invalid review status transition' },
        { status: 400 }
      );
    }

    const updated = await claimService.reviewClaim(user, id, {
      decision: result.data.status,
      reviewNotes: result.data.reviewNotes,
      reasonCode: result.data.reasonCode,
      handoverLocation: result.data.handoverLocation,
    });

    return NextResponse.json({
      success: true,
      message: `Claim successfully updated to ${updated.status}`,
      claim: {
        id: updated.id,
        referenceNumber: updated.referenceNumber,
        status: updated.status,
        handoverLocation: updated.handoverLocation,
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
