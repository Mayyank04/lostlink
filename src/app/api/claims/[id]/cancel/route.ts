import { NextResponse } from 'next/server';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { claimService } from '@/server/services/claim.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `claim-cancel:${user.id}:${getClientIp(req)}`,
      15,
      10 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const notes = typeof body?.notes === 'string' ? body.notes : undefined;

    const updated = await claimService.cancelClaim(user, id, notes);

    return NextResponse.json({
      success: true,
      message: 'Claim cancelled successfully.',
      claim: {
        id: updated.id,
        referenceNumber: updated.referenceNumber,
        status: updated.status,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
