import { NextResponse } from 'next/server';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { claimService } from '@/server/services/claim.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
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
