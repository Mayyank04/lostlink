import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, isCollegeAdminFor, errorResponse } from '@/lib/auth/tenant';
import { decryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { generateOTP, generateQrToken, hashToken } from '@/lib/handover/crypto';
import { ClaimStatus, HandoverStatus, ItemStatus, Prisma } from '@prisma/client';
import { ConflictError } from '@/lib/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reviewClaimSchema = z.object({
  status: z.enum(['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'DISPUTED']),
  reviewNotes: z.string().trim().max(1000).optional(),
  reasonCode: z.string().trim().max(80).optional(),
});

const ALLOWED_TRANSITIONS: Record<ClaimStatus, ClaimStatus[]> = {
  [ClaimStatus.PENDING]: [
    ClaimStatus.UNDER_REVIEW,
    ClaimStatus.APPROVED,
    ClaimStatus.HANDOVER_PENDING,
    ClaimStatus.REJECTED,
    ClaimStatus.DISPUTED,
  ],
  [ClaimStatus.UNDER_REVIEW]: [
    ClaimStatus.APPROVED,
    ClaimStatus.HANDOVER_PENDING,
    ClaimStatus.REJECTED,
    ClaimStatus.DISPUTED,
  ],
  [ClaimStatus.APPROVED]: [ClaimStatus.HANDOVER_PENDING, ClaimStatus.DISPUTED, ClaimStatus.REJECTED],
  [ClaimStatus.HANDOVER_PENDING]: [ClaimStatus.DISPUTED, ClaimStatus.REJECTED],
  [ClaimStatus.DISPUTED]: [ClaimStatus.UNDER_REVIEW, ClaimStatus.APPROVED, ClaimStatus.HANDOVER_PENDING, ClaimStatus.REJECTED],
  [ClaimStatus.REJECTED]: [],
  [ClaimStatus.RETURNED]: [],
  [ClaimStatus.CANCELLED]: [],
  [ClaimStatus.COMPLETED]: [],
};

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const claim = await prisma.claim.findUnique({
      where: { id },
      include: {
        item: {
          include: {
            college: { select: { id: true, name: true, slug: true } },
            campus: { select: { id: true, name: true, lostFoundDeskRoom: true } },
            images: { where: { visibility: 'PUBLIC' }, take: 3 },
            reporter: { select: { id: true, name: true } },
          },
        },
        claimant: { select: { id: true, name: true, email: true } },
        statusHistory: {
          include: {
            actor: { select: { id: true, name: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        handoverChallenge: {
          select: {
            id: true,
            status: true,
            expiresAt: true,
            verificationMethod: true,
            handoverLocation: true,
            confirmedAt: true,
          },
        },
      },
    });

    if (!claim) {
      return NextResponse.json({ error: 'Claim not found' }, { status: 404 });
    }

    const isClaimant = claim.claimantId === user.id;
    const isFinder = claim.item.reporterId === user.id;
    const isCollegeAdmin = isCollegeAdminFor(user, claim.item.collegeId);

    if (!isClaimant && !isFinder && !isCollegeAdmin) {
      return NextResponse.json(
        { error: 'You are not authorized to view this ownership claim.' },
        { status: 403 }
      );
    }

    const parsedEvidence = claim.privateEvidenceReference
      ? decryptEvidence(claim.privateEvidenceReference)
      : null;

    return NextResponse.json({
      claim: {
        id: claim.id,
        referenceNumber: claim.referenceNumber,
        itemId: claim.itemId,
        itemReportNumber: claim.item.reportNumber,
        itemTitle: claim.item.name,
        itemCategory: claim.item.category,
        itemImageUrl: claim.item.images[0]?.url || null,
        collegeId: claim.item.collegeId,
        collegeName: claim.item.college.name,
        campusName: claim.item.campus?.name || null,
        custodyDesk: claim.item.campus?.lostFoundDeskRoom || null,
        claimantId: claim.claimantId,
        claimantName: claim.claimant.name,
        claimantEmail: isClaimant || isCollegeAdmin ? claim.claimant.email : null,
        reporterId: claim.item.reporterId,
        reporterName: claim.item.reporter.name,
        status: claim.status,
        additionalProofNotes: claim.additionalProofNotes,
        evidenceDetails: parsedEvidence,
        statusHistory: claim.statusHistory.map((h) => ({
          id: h.id,
          fromStatus: h.fromStatus,
          toStatus: h.toStatus,
          actorName: h.actor.name,
          notes: h.notes,
          reasonCode: h.reasonCode,
          createdAt: h.createdAt.toISOString(),
        })),
        // Only the claimant (to present at pickup) or verified campus custodian sees handoverCode
        handoverCode:
          (isClaimant || isCollegeAdmin) &&
          claim.status === ClaimStatus.HANDOVER_PENDING
            ? claim.handoverCode
            : null,
        handoverChallenge: claim.handoverChallenge,
        createdAt: claim.createdAt.toISOString(),
        updatedAt: claim.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json(
        { error: 'Another claim for this item has already been approved for handover.' },
        { status: 409 }
      );
    }
    return errorResponse(error);
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const claim = await prisma.claim.findUnique({
      where: { id },
      include: {
        item: { include: { campus: true } },
        claimant: { select: { id: true, name: true } },
        handoverChallenge: true,
      },
    });

    if (!claim) {
      return NextResponse.json({ error: 'Claim not found' }, { status: 404 });
    }

    // STRICT TENANT CHECK: Verify collegeId membership for college admins/moderators!
    const isItemFinder = claim.item.reporterId === user.id;
    const isCollegeAdmin = isCollegeAdminFor(user, claim.item.collegeId);

    if (!isItemFinder && !isCollegeAdmin) {
      return NextResponse.json(
        { error: 'Only the finder or a verified institutional custodian may review this claim.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = reviewClaimSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: 'Invalid review status transition' }, { status: 400 });
    }

    const { status, reviewNotes, reasonCode } = result.data;
    const targetStatus =
      status === 'APPROVED' ? ClaimStatus.HANDOVER_PENDING : (status as ClaimStatus);

    if (!ALLOWED_TRANSITIONS[claim.status]?.includes(targetStatus)) {
      return NextResponse.json(
        { error: `Invalid transition: claim cannot move from ${claim.status} to ${targetStatus}.` },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      // Lock parent Item row to serialize concurrent claim reviews/approvals
      await tx.$queryRaw`SELECT "id" FROM "Item" WHERE "id" = ${claim.itemId} FOR UPDATE`;

      const current = await tx.claim.findUnique({ where: { id } });
      if (!current || !ALLOWED_TRANSITIONS[current.status]?.includes(targetStatus)) {
        throw new ConflictError('Claim state changed concurrently. Please refresh and try again.');
      }

      let generatedOtp: string | undefined;
      const defaultLocation =
        claim.item.campus?.lostFoundDeskRoom || 'Main Campus Security / Custody Desk';

      if (status === 'APPROVED') {
        // Ensure no other claim on the same item is already in APPROVED, HANDOVER_PENDING, RETURNED, or COMPLETED
        const conflictingApproved = await tx.claim.findFirst({
          where: {
            itemId: claim.itemId,
            id: { not: claim.id },
            status: {
              in: [
                ClaimStatus.APPROVED,
                ClaimStatus.HANDOVER_PENDING,
                ClaimStatus.RETURNED,
                ClaimStatus.COMPLETED,
              ],
            },
          },
          select: { id: true },
        });
        if (conflictingApproved) {
          throw new ConflictError(
            'Another claim for this item has already been approved for handover.'
          );
        }

        // Automatically create a single-use, 24h handover verification challenge upon approval
        generatedOtp = generateOTP();
        const rawQrToken = generateQrToken();
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

        await tx.handoverChallenge.upsert({
          where: { claimId: claim.id },
          update: {
            codeHash: hashToken(generatedOtp),
            qrTokenHash: hashToken(rawQrToken),
            status: HandoverStatus.PENDING,
            expiresAt,
            handoverLocation: defaultLocation,
            confirmedAt: null,
            confirmedByUserId: null,
          },
          create: {
            claimId: claim.id,
            itemId: claim.itemId,
            codeHash: hashToken(generatedOtp),
            qrTokenHash: hashToken(rawQrToken),
            status: HandoverStatus.PENDING,
            expiresAt,
            handoverLocation: defaultLocation,
          },
        });
      }

      if (status === 'REJECTED' || status === 'DISPUTED') {
        await tx.handoverChallenge.updateMany({
          where: { claimId: claim.id, status: HandoverStatus.PENDING },
          data: { status: HandoverStatus.CANCELLED },
        });
      }

      const updatedClaim = await tx.claim.update({
        where: { id },
        data: {
          status: targetStatus,
          additionalProofNotes: reviewNotes
            ? `${current.additionalProofNotes || ''}\n[Reviewer Note]: ${reviewNotes}`.trim()
            : current.additionalProofNotes,
          reviewedBy: user.id,
          reviewedAt: new Date(),
          handoverCode: status === 'APPROVED' ? generatedOtp : status === 'REJECTED' ? null : current.handoverCode,
          handoverLocation: status === 'APPROVED' ? defaultLocation : current.handoverLocation,
          rejectionReason: status === 'REJECTED' ? reasonCode || reviewNotes || null : undefined,
        },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: claim.id,
          fromStatus: current.status,
          toStatus: targetStatus,
          actorId: user.id,
          reasonCode: reasonCode || null,
          notes: reviewNotes || `Claim status updated to ${targetStatus}`,
        },
      });

      if (status === 'APPROVED') {
        await tx.item.update({
          where: { id: claim.itemId },
          data: { status: ItemStatus.CLAIM_PENDING },
        });

        await tx.notification.create({
          data: {
            userId: claim.claimantId,
            type: 'claim_approved',
            title: 'Claim Approved — Handover Ready',
            message: `Your ownership claim for "${claim.item.name}" has been approved. Present your 6-digit verification code at ${defaultLocation}.`,
            resourceId: claim.id,
            linkUrl: `/claims/${claim.id}`,
          },
        });
      } else if (status === 'REJECTED') {
        const otherPending = await tx.claim.count({
          where: {
            itemId: claim.itemId,
            status: {
              in: [ClaimStatus.PENDING, ClaimStatus.UNDER_REVIEW, ClaimStatus.HANDOVER_PENDING],
            },
            id: { not: claim.id },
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

        await tx.notification.create({
          data: {
            userId: claim.claimantId,
            type: 'claim_rejected',
            title: 'Claim Verification Declined',
            message: `Your claim for "${claim.item.name}" could not be confirmed. Reason: ${reasonCode || 'Insufficient ownership proof'}.`,
            resourceId: claim.id,
            linkUrl: `/claims/${claim.id}`,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: claim.item.collegeId,
          action: `CLAIM_${status}`,
          resourceType: 'CLAIM',
          resourceId: claim.id,
          metadata: JSON.stringify({ itemId: claim.itemId, status: targetStatus, reasonCode }),
        },
      });

      return updatedClaim;
    });

    return NextResponse.json({
      success: true,
      message: `Claim successfully updated to ${targetStatus}`,
      claim: {
        id: updated.id,
        referenceNumber: updated.referenceNumber,
        status: updated.status,
        handoverLocation: updated.handoverLocation,
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json(
        { error: 'Another claim for this item has already been approved for handover.' },
        { status: 409 }
      );
    }
    return errorResponse(error);
  }
}
