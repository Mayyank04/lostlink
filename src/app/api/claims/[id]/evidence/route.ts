import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { claimService } from '@/server/services/claim.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const evidenceSchema = z.object({
  notes: z.string().trim().min(3, 'Please provide ownership evidence details').max(2000),
  fileUrl: z.string().trim().max(1024).optional().nullable(),
  serialSnippet: z.string().trim().max(120).optional().nullable(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);
    const { id } = await params;

    const rate = await checkDistributedRateLimit(`claim-add-ev:${user.id}:${ip}`, 15, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many evidence submissions. Please wait a few minutes.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = evidenceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid evidence submission' },
        { status: 400 }
      );
    }

    const updated = await claimService.submitSupplementalEvidence(user, id, parsed.data);

    return NextResponse.json({
      success: true,
      message: 'Supplemental ownership evidence securely recorded.',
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
