import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, isCollegeAdminFor, errorResponse } from '@/lib/auth/tenant';
import { ClaimStatus, ItemStatus, HandoverStatus } from '@prisma/client';
import { generateOTP, generateQrToken, hashToken } from '@/lib/handover/crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createHandoverSchema = z.object({
  claimId: z.string().min(1, 'Claim ID is required'),
  handoverLocation: z.string().trim().max(200).optional(),
  verificationMethod: z.enum(['OTP', 'QR', 'MANUAL_MODERATOR']).default('OTP'),
});

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = await req.json().catch(() => null);

    const result = createHandoverSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Invalid input' },
        { status: 400 }
      );
    }

    const { claimId, handoverLocation, verificationMethod } = result.data;

    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      include: {
        item: { include: { college: true, campus: true } },
        claimant: { select: { id: true, name: true } },
        handoverChallenge: true,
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
        { error: 'You are not authorized to initiate a handover challenge for this claim.' },
        { status: 403 }
      );
    }

    // STRICT WORKFLOW INVARIANT: Only APPROVED or HANDOVER_PENDING claims may enter handover
    if (claim.status !== ClaimStatus.APPROVED && claim.status !== ClaimStatus.HANDOVER_PENDING) {
      return NextResponse.json(
        {
          error: `Ownership claim must be approved before generating a handover code (current status: ${claim.status}).`,
        },
        { status: 400 }
      );
    }

    if (claim.item.status === ItemStatus.RETURNED || claim.item.status === ItemStatus.CLOSED) {
      return NextResponse.json(
        { error: 'This item has already been returned or closed.' },
        { status: 400 }
      );
    }

    if (claim.handoverChallenge?.status === HandoverStatus.CONFIRMED) {
      return NextResponse.json(
        { error: 'Handover for this claim has already been confirmed.' },
        { status: 400 }
      );
    }

    const rawOtp = generateOTP();
    const rawQrToken = generateQrToken();
    const codeHash = hashToken(rawOtp);
    const qrTokenHash = hashToken(rawQrToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const defaultLocation =
      handoverLocation ||
      claim.item.campus?.lostFoundDeskRoom ||
      'Main Campus Security / Custody Desk';

    const challenge = await prisma.$transaction(async (tx) => {
      const upserted = await tx.handoverChallenge.upsert({
        where: { claimId: claim.id },
        update: {
          codeHash,
          qrTokenHash,
          status: HandoverStatus.PENDING,
          verificationMethod,
          expiresAt,
          handoverLocation: defaultLocation,
          confirmedAt: null,
          confirmedByUserId: null,
        },
        create: {
          claimId: claim.id,
          itemId: claim.itemId,
          codeHash,
          qrTokenHash,
          status: HandoverStatus.PENDING,
          verificationMethod,
          expiresAt,
          handoverLocation: defaultLocation,
        },
      });

      await tx.claim.update({
        where: { id: claim.id },
        data: {
          status: ClaimStatus.HANDOVER_PENDING,
          handoverLocation: defaultLocation,
          handoverCode: rawOtp,
        },
      });

      await tx.item.update({
        where: { id: claim.itemId },
        data: { status: ItemStatus.CLAIM_PENDING },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: claim.id,
          fromStatus: claim.status,
          toStatus: ClaimStatus.HANDOVER_PENDING,
          actorId: user.id,
          notes: `Handover verification challenge scheduled at ${defaultLocation}.`,
        },
      });

      await tx.notification.create({
        data: {
          userId: claim.claimantId,
          type: 'handover_ready',
          title: 'Handover Verification Ready',
          message: `Your 6-digit pickup code for "${claim.item.name}" is ready. Meet at ${defaultLocation} to complete handover.`,
          resourceId: claim.id,
          linkUrl: `/claims/${claim.id}`,
        },
      });

      if (claim.item.reporterId !== user.id) {
        await tx.notification.create({
          data: {
            userId: claim.item.reporterId,
            type: 'handover_ready',
            title: 'Item Handover Scheduled',
            message: `Meet the verified claimant at ${defaultLocation} and verify their 6-digit pickup code for "${claim.item.name}".`,
            resourceId: claim.id,
            linkUrl: `/claims/${claim.id}`,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: claim.item.collegeId,
          action: 'HANDOVER_CHALLENGE_CREATED',
          resourceType: 'HANDOVER_CHALLENGE',
          resourceId: upserted.id,
          metadata: JSON.stringify({
            claimId: claim.id,
            expiresAt: expiresAt.toISOString(),
            location: defaultLocation,
          }),
        },
      });

      return upserted;
    });

    // Only claimant (presenter) and verified campus custodians receive the plaintext OTP
    const canSeePlainCode = isClaimant || isCollegeAdmin;

    return NextResponse.json({
      success: true,
      message: 'Handover challenge initialized.',
      handover: {
        id: challenge.id,
        claimId: claim.id,
        status: challenge.status,
        expiresAt: challenge.expiresAt.toISOString(),
        handoverLocation: defaultLocation,
        verificationMethod,
        ...(canSeePlainCode ? { exchangeOtp: rawOtp, qrToken: rawQrToken } : {}),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
