import { handoverRepository } from '../repositories/handover.repository';
import { claimRepository } from '../repositories/claim.repository';
import { AuthenticatedUser } from '@/lib/auth/session';
import { isCollegeAdminFor } from '@/lib/auth/tenant';
import { generateOTP, generateQrToken, hashToken, verifyTokenHash } from '@/lib/handover/crypto';
import { NotFoundError, ValidationError, AuthorizationError } from '@/lib/errors';
import { HandoverStatus, ClaimStatus, ItemStatus } from '@prisma/client';
import { prisma } from '@/lib/db';

export const handoverService = {
  async initiateHandover(user: AuthenticatedUser, claimId: string, location?: string) {
    const claim = await claimRepository.findById(claimId);
    if (!claim) {
      throw new NotFoundError('Claim not found');
    }

    const isFinder = claim.item.reporterId === user.id;
    const isAdmin = isCollegeAdminFor(user, claim.item.collegeId);
    if (!isFinder && !isAdmin) {
      throw new AuthorizationError(
        'Only the item finder or a verified campus custodian may initiate handover.'
      );
    }

    if (claim.status !== ClaimStatus.APPROVED && claim.status !== ClaimStatus.HANDOVER_PENDING) {
      throw new ValidationError('Claim must be approved before scheduling custody handover.');
    }

    const plainOtp = generateOTP();
    const qrToken = generateQrToken();
    const codeHash = hashToken(plainOtp);
    const qrTokenHash = hashToken(qrToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
    const safeLocation =
      location?.trim() ||
      claim.item.campus?.lostFoundDeskRoom ||
      'Main Campus Security / Custody Desk';

    const challenge = await prisma.$transaction(async (tx) => {
      const upserted = await tx.handoverChallenge.upsert({
        where: { claimId },
        update: {
          codeHash,
          qrTokenHash,
          expiresAt,
          status: HandoverStatus.PENDING,
          handoverLocation: safeLocation,
          confirmedAt: null,
          confirmedByUserId: null,
        },
        create: {
          claimId,
          itemId: claim.itemId,
          codeHash,
          qrTokenHash,
          expiresAt,
          status: HandoverStatus.PENDING,
          handoverLocation: safeLocation,
        },
      });

      await tx.claim.update({
        where: { id: claimId },
        data: {
          status: ClaimStatus.HANDOVER_PENDING,
          handoverLocation: safeLocation,
          handoverCode: plainOtp,
        },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId,
          fromStatus: claim.status,
          toStatus: ClaimStatus.HANDOVER_PENDING,
          actorId: user.id,
          notes: `Handover scheduled at ${safeLocation}.`,
        },
      });

      await tx.notification.create({
        data: {
          userId: claim.claimantId,
          type: 'handover_ready',
          title: 'Handover Code Ready',
          message: `Present your verification code at ${safeLocation} to collect "${claim.item.name}".`,
          resourceId: claimId,
          linkUrl: `/claims/${claimId}`,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: claim.item.collegeId,
          action: 'HANDOVER_INITIATED',
          resourceType: 'HANDOVER',
          resourceId: upserted.id,
          metadata: JSON.stringify({ claimId, location: safeLocation }),
        },
      });

      return upserted;
    });

    return {
      challengeId: challenge.id,
      plainOtp: isAdmin ? plainOtp : undefined,
      qrToken: isAdmin ? qrToken : undefined,
      expiresAt,
      location: challenge.handoverLocation,
    };
  },

  async confirmHandover(
    user: AuthenticatedUser,
    challengeId: string,
    plainOtp: string,
    notes?: string
  ) {
    const challenge = await handoverRepository.findById(challengeId);
    if (!challenge) {
      throw new NotFoundError('Handover challenge not found');
    }

    // STRICT SECURITY: Only the finder or a verified campus admin may confirm handover (NEVER claimant self-confirmation!)
    const isFinder = challenge.claim.item.reporterId === user.id;
    const isAdmin = isCollegeAdminFor(user, challenge.claim.item.collegeId);
    if (!isFinder && !isAdmin) {
      throw new AuthorizationError(
        'Only the item finder or a verified campus custodian may confirm physical handover.'
      );
    }

    if (challenge.status !== HandoverStatus.PENDING) {
      throw new ValidationError('Handover challenge is no longer pending.');
    }

    if (
      challenge.claim.status !== ClaimStatus.HANDOVER_PENDING &&
      challenge.claim.status !== ClaimStatus.APPROVED
    ) {
      throw new ValidationError('Associated claim is not in an approved handover state.');
    }

    if (new Date() > challenge.expiresAt) {
      await handoverRepository.update(challengeId, { status: HandoverStatus.EXPIRED });
      throw new ValidationError('Handover verification code has expired.');
    }

    const isValid = verifyTokenHash(plainOtp.trim(), challenge.codeHash);
    if (!isValid) {
      throw new ValidationError('Invalid 6-digit exchange verification code.');
    }

    return prisma.$transaction(async (tx) => {
      // Atomic single-use confirmation guard
      const claimed = await tx.handoverChallenge.updateMany({
        where: {
          id: challengeId,
          status: HandoverStatus.PENDING,
          expiresAt: { gt: new Date() },
        },
        data: {
          status: HandoverStatus.CONFIRMED,
          confirmedAt: new Date(),
          confirmedByUserId: user.id,
        },
      });

      if (claimed.count === 0) {
        throw new ValidationError('Handover challenge was already confirmed or has expired.');
      }

      await tx.claim.update({
        where: { id: challenge.claimId },
        data: {
          status: ClaimStatus.RETURNED,
          finderConfirmed: true,
          claimantConfirmed: true,
          handoverCode: null,
        },
      });

      await tx.item.update({
        where: { id: challenge.claim.itemId },
        data: { status: ItemStatus.RETURNED },
      });

      await tx.match.updateMany({
        where: {
          OR: [{ lostItemId: challenge.claim.itemId }, { foundItemId: challenge.claim.itemId }],
          status: { in: ['ACTIVE', 'UNREVIEWED'] },
        },
        data: { status: 'RESOLVED' },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: challenge.claimId,
          fromStatus: challenge.claim.status,
          toStatus: ClaimStatus.RETURNED,
          actorId: user.id,
          notes: notes || 'Physical handover verified via single-use OTP code.',
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: challenge.claim.item.collegeId,
          action: 'HANDOVER_CONFIRMED',
          resourceType: 'HANDOVER',
          resourceId: challengeId,
          metadata: JSON.stringify({ claimId: challenge.claimId, itemId: challenge.claim.itemId }),
        },
      });

      return tx.handoverChallenge.findUnique({ where: { id: challengeId } });
    });
  },
};
