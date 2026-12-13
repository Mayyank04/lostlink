import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, isCampusCustodyStaffFor, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { ClaimStatus, CustodyStatus, ItemStatus, HandoverStatus } from '@prisma/client';
import { verifyTokenHash } from '@/lib/handover/crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const confirmHandoverSchema = z.object({
  code: z.string().trim().max(16).optional(),
  qrToken: z.string().trim().max(128).optional(),
  moderatorOverride: z.boolean().optional(),
  notes: z.string().trim().max(1000).optional(),
});

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);
    const { id } = await params;

    // Rate limit OTP verification attempts per challenge to block 6-digit brute force
    const rate = await checkDistributedRateLimit(`handover-confirm:${id}:${ip}`, 6, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Handover verification temporarily unavailable. Please try again shortly.'
            : 'Too many verification attempts for this handover. Please wait 15 minutes or regenerate the code.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const challenge = await prisma.handoverChallenge.findFirst({
      where: { OR: [{ id }, { claimId: id }] },
      include: {
        claim: {
          include: {
            claimant: { select: { id: true, name: true } },
            item: { include: { college: true, campus: true } },
          },
        },
      },
    });

    if (!challenge) {
      return NextResponse.json({ error: 'Handover challenge not found' }, { status: 404 });
    }

    const isFinder = challenge.claim.item.reporterId === user.id;
    const isCollegeAdmin = isCampusCustodyStaffFor(user, challenge.claim.item.collegeId);

    // STRICT SECURITY: Claimants MUST NOT confirm their own handover!
    // Only the item finder or a verified campus custodian may confirm physical pickup.
    if (!isFinder && !isCollegeAdmin) {
      return NextResponse.json(
        {
          error:
            'Only the item finder or a verified campus custodian can confirm physical handover.',
        },
        { status: 403 }
      );
    }

    if (challenge.status !== HandoverStatus.PENDING) {
      return NextResponse.json(
        { error: `This handover challenge is no longer active (status: ${challenge.status}).` },
        { status: 400 }
      );
    }

    if (
      challenge.claim.status !== ClaimStatus.HANDOVER_PENDING &&
      challenge.claim.status !== ClaimStatus.APPROVED
    ) {
      return NextResponse.json(
        { error: `Associated claim is not eligible for handover (status: ${challenge.claim.status}).` },
        { status: 400 }
      );
    }

    if (new Date() > challenge.expiresAt) {
      await prisma.handoverChallenge.update({
        where: { id: challenge.id },
        data: { status: HandoverStatus.EXPIRED },
      });
      return NextResponse.json(
        { error: 'Handover challenge has expired. Please generate a new verification code.' },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = confirmHandoverSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Invalid input' },
        { status: 400 }
      );
    }

    const { code, qrToken, moderatorOverride, notes } = result.data;

    let codeValid = false;
    if (code && verifyTokenHash(code, challenge.codeHash)) {
      codeValid = true;
    } else if (qrToken && challenge.qrTokenHash && verifyTokenHash(qrToken, challenge.qrTokenHash)) {
      codeValid = true;
    } else if (moderatorOverride && isCollegeAdmin) {
      codeValid = true;
    }

    if (!codeValid) {
      return NextResponse.json(
        { error: 'Invalid verification exchange code. Please verify the 6-digit OTP with the claimant.' },
        { status: 400 }
      );
    }

    const returnRecord = await prisma.$transaction(async (tx) => {
      // Atomic single-use confirmation guard prevents concurrent double-confirm
      const confirmed = await tx.handoverChallenge.updateMany({
        where: {
          id: challenge.id,
          status: HandoverStatus.PENDING,
          expiresAt: { gt: new Date() },
        },
        data: {
          status: HandoverStatus.CONFIRMED,
          confirmedByUserId: user.id,
          confirmedAt: new Date(),
        },
      });

      if (confirmed.count === 0) {
        throw new Error('Handover challenge was already confirmed or has expired.');
      }

      const updatedClaim = await tx.claim.update({
        where: { id: challenge.claimId },
        data: {
          status: ClaimStatus.RETURNED,
          claimantConfirmed: true,
          finderConfirmed: true,
          handoverCode: null,
        },
      });

      const updatedItem = await tx.item.update({
        where: { id: challenge.itemId },
        data: { status: ItemStatus.RETURNED, custodyStatus: CustodyStatus.RETURNED_TO_OWNER },
      });

      // Automatically close any competing pending claims on the returned item
      await tx.claim.updateMany({
        where: {
          itemId: challenge.itemId,
          id: { not: challenge.claimId },
          status: { in: [ClaimStatus.PENDING, ClaimStatus.UNDER_REVIEW] },
        },
        data: {
          status: ClaimStatus.REJECTED,
          rejectionReason: 'Item was returned to verified owner via confirmed custody handover.',
        },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: challenge.claimId,
          fromStatus: challenge.claim.status,
          toStatus: ClaimStatus.RETURNED,
          actorId: user.id,
          notes:
            notes ||
            `Handover verified via ${code ? '6-digit OTP' : qrToken ? 'QR token' : 'custodian verification'}.`,
        },
      });

      // Resolve all remaining active/unreviewed matches for this item
      await tx.match.updateMany({
        where: {
          OR: [{ lostItemId: challenge.itemId }, { foundItemId: challenge.itemId }],
          status: { in: ['ACTIVE', 'UNREVIEWED'] },
        },
        data: { status: 'RESOLVED' },
      });

      await tx.notification.create({
        data: {
          userId: challenge.claim.claimantId,
          type: 'handover_completed',
          title: 'Handover Confirmed — Item Returned',
          message: `Your item "${challenge.claim.item.name}" has been verified and marked as returned.`,
          resourceId: challenge.claimId,
          linkUrl: `/claims/${challenge.claimId}`,
        },
      });

      if (challenge.claim.item.reporterId !== user.id) {
        await tx.notification.create({
          data: {
            userId: challenge.claim.item.reporterId,
            type: 'handover_completed',
            title: 'Item Return Complete',
            message: `The return of "${challenge.claim.item.name}" has been completed.`,
            resourceId: challenge.claimId,
            linkUrl: `/claims/${challenge.claimId}`,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: challenge.claim.item.collegeId,
          action: 'HANDOVER_CONFIRMED',
          resourceType: 'HANDOVER_CHALLENGE',
          resourceId: challenge.id,
          metadata: JSON.stringify({
            claimId: challenge.claimId,
            itemId: challenge.itemId,
            method: code ? 'OTP' : qrToken ? 'QR' : 'ADMIN_OVERRIDE',
          }),
        },
      });

      return { updatedClaim, updatedItem };
    });

    // Safe response: NEVER expose codeHash, qrTokenHash, or privateEvidenceReference
    return NextResponse.json({
      success: true,
      message: 'Physical handover verified. Item status updated to RETURNED.',
      handover: {
        id: challenge.id,
        claimId: challenge.claimId,
        status: HandoverStatus.CONFIRMED,
        confirmedAt: new Date().toISOString(),
      },
      claim: {
        id: returnRecord.updatedClaim.id,
        referenceNumber: returnRecord.updatedClaim.referenceNumber,
        status: returnRecord.updatedClaim.status,
      },
      item: {
        id: returnRecord.updatedItem.id,
        reportNumber: returnRecord.updatedItem.reportNumber,
        status: returnRecord.updatedItem.status,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
