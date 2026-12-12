import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, isCollegeAdminFor, errorResponse } from '@/lib/auth/tenant';
import { ClaimStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const requestEvidenceSchema = z.object({
  message: z.string().trim().min(5, 'Specify what additional proof is requested').max(1000),
});

const REQUESTABLE_STATUSES = new Set<ClaimStatus>([
  ClaimStatus.PENDING,
  ClaimStatus.UNDER_REVIEW,
]);

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const claim = await prisma.claim.findUnique({
      where: { id },
      include: { item: true },
    });

    if (!claim) {
      return NextResponse.json({ error: 'Claim not found' }, { status: 404 });
    }

    const isFinder = claim.item.reporterId === user.id;
    const isAdmin = isCollegeAdminFor(user, claim.item.collegeId);
    if (!isFinder && !isAdmin) {
      return NextResponse.json(
        { error: 'Only the finder or a verified campus custodian may request more evidence.' },
        { status: 403 }
      );
    }

    if (!REQUESTABLE_STATUSES.has(claim.status)) {
      return NextResponse.json(
        { error: `Cannot request evidence for a claim in ${claim.status} status.` },
        { status: 400 }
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

    const updated = await prisma.$transaction(async (tx) => {
      const current = await tx.claim.findUnique({ where: { id } });
      if (!current || !REQUESTABLE_STATUSES.has(current.status)) {
        throw new Error('Claim status no longer permits requesting additional evidence.');
      }

      const updatedClaim = await tx.claim.update({
        where: { id },
        data: {
          status: ClaimStatus.UNDER_REVIEW,
          additionalProofNotes: `${current.additionalProofNotes || ''}\n[Custodian Request]: ${parsed.data.message}`.trim(),
        },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: claim.id,
          fromStatus: current.status,
          toStatus: ClaimStatus.UNDER_REVIEW,
          actorId: user.id,
          notes: `Requested additional proof: ${parsed.data.message}`,
        },
      });

      await tx.notification.create({
        data: {
          userId: claim.claimantId,
          type: 'claim_received',
          title: 'Additional Ownership Proof Requested',
          message: `The reviewer requested more verification details for "${claim.item.name}".`,
          resourceId: claim.id,
          linkUrl: `/claims/${claim.id}`,
        },
      });

      return updatedClaim;
    });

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
