import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, isCollegeAdminFor, errorResponse } from '@/lib/auth/tenant';
import { ClaimStatus, HandoverStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const disputeSchema = z.object({
  reason: z.string().trim().min(5, 'Please explain the reason for the dispute').max(1500),
});

const DISPUTABLE_STATUSES = new Set<ClaimStatus>([
  ClaimStatus.PENDING,
  ClaimStatus.UNDER_REVIEW,
  ClaimStatus.APPROVED,
  ClaimStatus.HANDOVER_PENDING,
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

    const isClaimant = claim.claimantId === user.id;
    const isFinder = claim.item.reporterId === user.id;
    const isAdmin = isCollegeAdminFor(user, claim.item.collegeId);

    if (!isClaimant && !isFinder && !isAdmin) {
      return NextResponse.json(
        { error: 'You are not authorized to dispute this claim.' },
        { status: 403 }
      );
    }

    if (!DISPUTABLE_STATUSES.has(claim.status)) {
      return NextResponse.json(
        { error: `Cannot dispute a claim in ${claim.status} status.` },
        { status: 400 }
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

    const updated = await prisma.$transaction(async (tx) => {
      const updatedClaim = await tx.claim.update({
        where: { id },
        data: {
          status: ClaimStatus.DISPUTED,
          handoverCode: null,
        },
      });

      await tx.handoverChallenge.updateMany({
        where: { claimId: claim.id, status: HandoverStatus.PENDING },
        data: { status: HandoverStatus.CANCELLED },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: claim.id,
          fromStatus: claim.status,
          toStatus: ClaimStatus.DISPUTED,
          actorId: user.id,
          reasonCode: 'DISPUTE_OPENED',
          notes: parsed.data.reason,
        },
      });

      const otherUserId = isClaimant ? claim.item.reporterId : claim.claimantId;
      await tx.notification.create({
        data: {
          userId: otherUserId,
          type: 'claim_disputed',
          title: 'Claim Marked for Custody Review',
          message: `A dispute has been raised on claim ${claim.referenceNumber}. Campus custodians will review the evidence.`,
          resourceId: claim.id,
          linkUrl: `/claims/${claim.id}`,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: claim.item.collegeId,
          action: 'CLAIM_DISPUTED',
          resourceType: 'CLAIM',
          resourceId: claim.id,
          metadata: JSON.stringify({ reason: parsed.data.reason }),
        },
      });

      return updatedClaim;
    });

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
