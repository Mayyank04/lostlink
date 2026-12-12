import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, isCollegeAdminFor, errorResponse } from '@/lib/auth/tenant';
import { ClaimStatus, HandoverStatus, ItemStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CANCELLABLE_STATUSES = new Set<ClaimStatus>([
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
    const isAdmin = isCollegeAdminFor(user, claim.item.collegeId);
    if (!isClaimant && !isAdmin) {
      return NextResponse.json(
        { error: 'Only the claimant or a verified campus custodian can cancel this claim.' },
        { status: 403 }
      );
    }

    if (!CANCELLABLE_STATUSES.has(claim.status)) {
      return NextResponse.json(
        { error: `Cannot cancel a claim in ${claim.status} status.` },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const updatedClaim = await tx.claim.update({
        where: { id },
        data: {
          status: ClaimStatus.CANCELLED,
          handoverCode: null,
        },
      });

      // Cancel any active handover challenge so the old OTP can never be confirmed
      await tx.handoverChallenge.updateMany({
        where: { claimId: claim.id, status: HandoverStatus.PENDING },
        data: { status: HandoverStatus.CANCELLED },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: claim.id,
          fromStatus: claim.status,
          toStatus: ClaimStatus.CANCELLED,
          actorId: user.id,
          notes: 'Claim withdrawn by claimant.',
        },
      });

      const otherPending = await tx.claim.count({
        where: {
          itemId: claim.itemId,
          id: { not: claim.id },
          status: {
            in: [
              ClaimStatus.PENDING,
              ClaimStatus.UNDER_REVIEW,
              ClaimStatus.APPROVED,
              ClaimStatus.HANDOVER_PENDING,
            ],
          },
        },
      });

      if (
        otherPending === 0 &&
        claim.item.status !== ItemStatus.RETURNED &&
        claim.item.status !== ItemStatus.CLOSED
      ) {
        await tx.item.update({
          where: { id: claim.itemId },
          data: { status: ItemStatus.OPEN },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: claim.item.collegeId,
          action: 'CLAIM_CANCELLED',
          resourceType: 'CLAIM',
          resourceId: claim.id,
        },
      });

      return updatedClaim;
    });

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
