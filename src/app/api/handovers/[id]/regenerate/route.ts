import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, isCollegeAdminFor, errorResponse } from '@/lib/auth/tenant';
import { ClaimStatus, HandoverStatus } from '@prisma/client';
import { generateOTP, generateQrToken, hashToken } from '@/lib/handover/crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const challenge = await prisma.handoverChallenge.findFirst({
      where: { OR: [{ id }, { claimId: id }] },
      include: {
        claim: {
          include: {
            item: { include: { college: true } },
          },
        },
      },
    });

    if (!challenge) {
      return NextResponse.json({ error: 'Handover challenge not found' }, { status: 404 });
    }

    if (challenge.status === HandoverStatus.CONFIRMED) {
      return NextResponse.json(
        { error: 'Cannot regenerate a challenge that has already been confirmed.' },
        { status: 400 }
      );
    }

    if (
      challenge.claim.status !== ClaimStatus.HANDOVER_PENDING &&
      challenge.claim.status !== ClaimStatus.APPROVED
    ) {
      return NextResponse.json(
        { error: `Cannot regenerate handover code for a claim in ${challenge.claim.status} status.` },
        { status: 400 }
      );
    }

    const isClaimant = challenge.claim.claimantId === user.id;
    const isCollegeAdmin = isCollegeAdminFor(user, challenge.claim.item.collegeId);

    // Only the claimant (code presenter) or verified campus admin can regenerate the code
    if (!isClaimant && !isCollegeAdmin) {
      return NextResponse.json(
        { error: 'Only the verified claimant or campus custodian can regenerate the pickup code.' },
        { status: 403 }
      );
    }

    const rawOtp = generateOTP();
    const rawQrToken = generateQrToken();
    const codeHash = hashToken(rawOtp);
    const qrTokenHash = hashToken(rawQrToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const updated = await prisma.$transaction(async (tx) => {
      const c = await tx.handoverChallenge.update({
        where: { id: challenge.id },
        data: {
          codeHash,
          qrTokenHash,
          status: HandoverStatus.PENDING,
          expiresAt,
          confirmedAt: null,
          confirmedByUserId: null,
        },
      });

      // Keep claim.handoverCode synced with the newly generated OTP
      await tx.claim.update({
        where: { id: challenge.claimId },
        data: { handoverCode: rawOtp },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: challenge.claimId,
          fromStatus: challenge.claim.status,
          toStatus: challenge.claim.status,
          actorId: user.id,
          notes: 'Handover verification code regenerated.',
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: challenge.claim.item.collegeId,
          action: 'HANDOVER_CHALLENGE_REGENERATED',
          resourceType: 'HANDOVER_CHALLENGE',
          resourceId: challenge.id,
        },
      });

      return c;
    });

    return NextResponse.json({
      success: true,
      message: 'New handover verification code generated.',
      handover: {
        id: updated.id,
        claimId: updated.claimId,
        status: updated.status,
        expiresAt: updated.expiresAt.toISOString(),
        exchangeOtp: rawOtp,
        qrToken: rawQrToken,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
