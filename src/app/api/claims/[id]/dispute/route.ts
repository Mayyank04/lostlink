import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { claimService } from '@/server/services/claim.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const disputeSchema = z.object({
  reason: z.string().trim().min(5, 'Please explain the reason for the dispute').max(1500),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);
    const { id } = await params;

    const rate = await checkDistributedRateLimit(`claim-dispute:${user.id}:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many dispute requests. Please wait a few minutes.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = disputeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Dispute reason is required' },
        { status: 400 }
      );
    }

    const updated = await claimService.disputeClaim(user, id, parsed.data.reason);

    return NextResponse.json({
      success: true,
      message: 'Claim escalated for campus custodian review.',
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
