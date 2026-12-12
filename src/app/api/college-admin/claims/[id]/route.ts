import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requireCollegeAdmin, errorResponse } from '@/lib/auth/tenant';
import { decryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { ClaimStatus, ItemStatus } from '@prisma/client';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reviewClaimSchema = z.object({
  status: z.enum([
    ClaimStatus.UNDER_REVIEW,
    ClaimStatus.APPROVED,
    ClaimStatus.REJECTED,
    ClaimStatus.CANCELLED,
  ]),
  notes: z.string().max(1000).optional(),
  rejectionReason: z.string().max(1000).optional(),
});

export async function GET(
  req: NextRequest,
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
            college: true,
            campus: true,
            location: true,
            images: true,
            reporter: { select: { id: true, name: true, email: true } },
          },
        },
        claimant: { select: { id: true, name: true, email: true, department: true } },
        statusHistory: {
          include: { actor: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
        },
        handoverChallenge: {
          select: {
            id: true,
            status: true,
            attempts: true,
            maxAttempts: true,
            expiresAt: true,
            completedAt: true,
          },
        },
      },
    });

    if (!claim) {
      return NextResponse.json({ error: 'Claim not found' }, { status: 404 });
    }

    requireCollegeAdmin(user, claim.item.collegeId);

    const parsedEvidence = claim.privateEvidenceReference
      ? decryptEvidence(claim.privateEvidenceReference)
      : null;

    return NextResponse.json({
      success: true,
      claim: {
        id: claim.id,
        referenceNumber: claim.referenceNumber,
        status: claim.status,
        item: claim.item,
        claimant: claim.claimant,
        evidence: parsedEvidence,
        additionalProofNotes: claim.additionalProofNotes,
        rejectionReason: claim.rejectionReason,
        handoverChallenge: claim.handoverChallenge,
        statusHistory: claim.statusHistory,
        createdAt: claim.createdAt.toISOString(),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const claim = await prisma.claim.findUnique({
      where: { id },
      include: { item: true, claimant: true },
    });

    if (!claim) {
      return NextResponse.json({ error: 'Claim not found' }, { status: 404 });
    }

    requireCollegeAdmin(user, claim.item.collegeId);

    if (claim.status === ClaimStatus.COMPLETED) {
      return NextResponse.json(
        { error: 'Completed claims cannot be modified after handover.' },
        { status: 409 }
      );
    }

    const body = await req.json();
    const parsed = reviewClaimSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Validation failed', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { status, notes, rejectionReason } = parsed.data;

    const updated = await prisma.$transaction(async (tx) => {
      const updatedClaim = await tx.claim.update({
        where: { id },
        data: {
          status,
          reviewedBy: user.email,
          reviewedAt: new Date(),
          rejectionReason:
            status === ClaimStatus.REJECTED ? rejectionReason || notes || 'Rejected by college administrator' : null,
        },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: id,
          fromStatus: claim.status,
          toStatus: status,
          actorId: user.id,
          notes: notes || `Status changed to ${status} by college administrator`,
        },
      });

      if (status === ClaimStatus.APPROVED) {
        await tx.item.update({
          where: { id: claim.itemId },
          data: { status: ItemStatus.CLAIM_PENDING },
        });
      } else if (status === ClaimStatus.REJECTED || status === ClaimStatus.CANCELLED) {
        const remainingActive = await tx.claim.count({
          where: {
            itemId: claim.itemId,
            id: { not: id },
            status: { in: [ClaimStatus.PENDING, ClaimStatus.UNDER_REVIEW, ClaimStatus.APPROVED] },
          },
        });
        if (remainingActive === 0 && claim.item.status === ItemStatus.CLAIM_PENDING) {
          await tx.item.update({
            where: { id: claim.itemId },
            data: { status: ItemStatus.OPEN },
          });
        }
      }

      if (status === ClaimStatus.APPROVED || status === ClaimStatus.REJECTED) {
        await tx.notification.create({
          data: {
            userId: claim.claimantId,
            type: status === ClaimStatus.APPROVED ? 'CLAIM_APPROVED' : 'CLAIM_REJECTED',
            title:
              status === ClaimStatus.APPROVED
                ? 'Ownership Claim Approved'
                : 'Ownership Claim Update',
            message:
              status === ClaimStatus.APPROVED
                ? `Your claim (${claim.referenceNumber}) for "${claim.item.name}" has been approved. Visit the campus Lost & Found desk to complete handover.`
                : `Your claim (${claim.referenceNumber}) for "${claim.item.name}" was not approved.${rejectionReason ? ` Reason: ${rejectionReason}` : ''}`,
            linkUrl: '/claims',
          },
        });
      }

      await tx.auditLog.create({
        data: {
          action: 'CLAIM_STATUS_CHANGED',
          actorId: user.id,
          collegeId: claim.item.collegeId,
          resourceType: 'Claim',
          resourceId: id,
          metadata: JSON.stringify({
            claimReference: claim.referenceNumber,
            fromStatus: claim.status,
            toStatus: status,
            notes,
          }),
        },
      });

      return updatedClaim;
    });

    return NextResponse.json({
      success: true,
      message: `Claim status updated to ${status}`,
      claim: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
