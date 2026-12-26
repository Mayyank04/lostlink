import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { claimService } from '@/server/services/claim.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const requestEvidenceSchema = z.object({
  message: z.string().trim().min(5, 'Specify what additional proof is requested').max(1000),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);
    const { id } = await params;

    const rate = await checkDistributedRateLimit(`claim-req-ev:${user.id}:${ip}`, 15, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many evidence requests. Please wait a few minutes.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = requestEvidenceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Request message is required' },
        { status: 400 }
      );
    }

    const updated = await claimService.requestAdditionalEvidence(user, id, parsed.data.message);

    return NextResponse.json({
      success: true,
      message: 'Evidence request sent to claimant.',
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
