import crypto from 'crypto';
import { AuthenticatedUser } from '@/lib/auth/session';
import { isCampusCustodyStaffFor, isCollegeAdminFor } from '@/lib/auth/tenant';
import { generateOTP, generateQrToken, hashToken, verifyTokenHash } from '@/lib/handover/crypto';
import { decryptHandoverCode, encryptHandoverCode } from '@/lib/crypto/evidenceEncryption';
import { NotFoundError, ValidationError, AuthorizationError, ConflictError } from '@/lib/errors';
import { HandoverStatus, ClaimStatus, CustodyStatus, ItemStatus } from '@prisma/client';
import { prisma } from '@/lib/db';
import {
  recordInAppNotification,
  dispatchExternalAlerts,
  QueuedExternalAlert,
} from '@/server/services/notification.service';

const DEFAULT_MAX_ATTEMPTS = 5;

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export interface IssueHandoverInput {
  claimIdOrChallengeId: string;
  handoverLocation?: string;
  verificationMethod?: 'OTP' | 'QR' | 'MANUAL_MODERATOR';
  requireRegeneratePermission?: boolean;
}

export interface ConfirmHandoverInput {
  claimIdOrChallengeId?: string;
  referenceNumber?: string;
  code?: string;
  qrToken?: string;
  moderatorOverride?: boolean;
  notes?: string;
}

export const handoverService = {
  async issueOrRegenerateHandover(user: AuthenticatedUser, input: IssueHandoverInput) {
    const idOrRef = input.claimIdOrChallengeId.trim();

    let claim = await prisma.claim.findUnique({
      where: { id: idOrRef },
      include: {
        item: { include: { college: true, campus: true } },
        claimant: { select: { id: true, name: true } },
        handoverChallenge: true,
      },
    });

    if (!claim) {
      const challenge = await prisma.handoverChallenge.findFirst({
        where: { OR: [{ id: idOrRef }, { claimId: idOrRef }] },
        select: { claimId: true },
      });
      if (challenge) {
        claim = await prisma.claim.findUnique({
          where: { id: challenge.claimId },
          include: {
            item: { include: { college: true, campus: true } },
            claimant: { select: { id: true, name: true } },
            handoverChallenge: true,
          },
        });
      }
    }

    if (!claim) {
      throw new NotFoundError('Claim or handover challenge not found');
    }

    const isClaimant = claim.claimantId === user.id;
    const isFinder = claim.item.reporterId === user.id;
    const isCollegeAdmin = isCollegeAdminFor(user, claim.item.collegeId);

    if (input.requireRegeneratePermission) {
      // Strictly claimant (code presenter) or verified campus admin may regenerate pickup codes
      if (!isClaimant && !isCollegeAdmin) {
        throw new AuthorizationError(
          'Only the verified claimant or a campus custodian can regenerate the pickup code.'
        );
      }
    } else if (!isClaimant && !isFinder && !isCollegeAdmin) {
      throw new AuthorizationError(
        'You are not authorized to initiate a handover challenge for this claim.'
      );
    }

    if (claim.status !== ClaimStatus.APPROVED && claim.status !== ClaimStatus.HANDOVER_PENDING) {
      throw new ValidationError(
        `Ownership claim must be approved before generating a handover code (current status: ${claim.status}).`
      );
    }

    if (
      claim.item.status === ItemStatus.RETURNED ||
      claim.item.status === ItemStatus.CLOSED ||
      claim.item.status === ItemStatus.RESOLVED
    ) {
      throw new ValidationError('This item has already been returned or closed.');
    }

    if (claim.handoverChallenge?.status === HandoverStatus.CONFIRMED) {
      throw new ConflictError('Handover for this claim has already been confirmed.');
    }

    const rawOtp = generateOTP();
    const rawQrToken = generateQrToken();
    const codeHash = hashToken(rawOtp);
    const qrTokenHash = hashToken(rawQrToken);
    const encryptedOtp = encryptHandoverCode(rawOtp);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
    const verificationMethod = input.verificationMethod || 'OTP';
    const defaultLocation =
      input.handoverLocation?.trim() ||
      claim.handoverLocation ||
      claim.item.campus?.lostFoundDeskRoom ||
      'Main Campus Security / Custody Desk';

    const queuedAlerts: QueuedExternalAlert[] = [];

    const challenge = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Claim" WHERE "id" = ${claim!.id} FOR UPDATE`;

      const freshClaim = await tx.claim.findUnique({
        where: { id: claim!.id },
        include: { handoverChallenge: true },
      });

      if (
        !freshClaim ||
        (freshClaim.status !== ClaimStatus.APPROVED &&
          freshClaim.status !== ClaimStatus.HANDOVER_PENDING)
      ) {
        throw new ConflictError('Claim is no longer eligible for handover code issuance.');
      }

      if (freshClaim.handoverChallenge?.status === HandoverStatus.CONFIRMED) {
        throw new ConflictError('Handover for this claim has already been confirmed.');
      }

      const upserted = await tx.handoverChallenge.upsert({
        where: { claimId: freshClaim.id },
        update: {
          codeHash,
          qrTokenHash,
          status: HandoverStatus.PENDING,
          verificationMethod,
          attempts: 0,
          maxAttempts: DEFAULT_MAX_ATTEMPTS,
          expiresAt,
          handoverLocation: defaultLocation,
          confirmedAt: null,
          confirmedByUserId: null,
        },
        create: {
          claimId: freshClaim.id,
          itemId: freshClaim.itemId,
          codeHash,
          qrTokenHash,
          status: HandoverStatus.PENDING,
          verificationMethod,
          attempts: 0,
          maxAttempts: DEFAULT_MAX_ATTEMPTS,
          expiresAt,
          handoverLocation: defaultLocation,
        },
      });

      await tx.claim.update({
        where: { id: freshClaim.id },
        data: {
          status: ClaimStatus.HANDOVER_PENDING,
          handoverLocation: defaultLocation,
          handoverCode: encryptedOtp,
        },
      });

      await tx.item.update({
        where: { id: freshClaim.itemId },
        data: { status: ItemStatus.CLAIM_PENDING },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: freshClaim.id,
          fromStatus: freshClaim.status,
          toStatus: ClaimStatus.HANDOVER_PENDING,
          actorId: user.id,
          reasonCode: input.requireRegeneratePermission
            ? 'HANDOVER_CODE_REGENERATED'
            : 'HANDOVER_SCHEDULED',
          notes: input.requireRegeneratePermission
            ? 'Handover verification code regenerated.'
            : `Handover verification challenge scheduled at ${defaultLocation}.`,
        },
      });

      if (!input.requireRegeneratePermission) {
        const r1 = await recordInAppNotification(tx, {
          userId: freshClaim.claimantId,
          collegeId: claim!.item.collegeId,
          type: 'handover_ready',
          title: 'Handover verification ready',
          message: `Your single-use pickup code for "${claim!.item.name}" is ready in LostLink. Meet at ${defaultLocation} to complete handover.`,
          resourceId: freshClaim.id,
          linkUrl: `/claims/${freshClaim.id}`,
          ctaLabel: 'Open pickup details',
        });
        if (r1.externalAlert) queuedAlerts.push(r1.externalAlert);

        if (claim!.item.reporterId !== user.id) {
          const r2 = await recordInAppNotification(tx, {
            userId: claim!.item.reporterId,
            collegeId: claim!.item.collegeId,
            type: 'handover_ready',
            title: 'Item handover scheduled',
            message: `Meet the verified claimant at ${defaultLocation} and verify their 6-digit pickup code for "${claim!.item.name}".`,
            resourceId: freshClaim.id,
            linkUrl: `/claims/${freshClaim.id}`,
            ctaLabel: 'View handover',
          });
          if (r2.externalAlert) queuedAlerts.push(r2.externalAlert);
        }
      } else {
        // Notify counterparty when a fresh code is generated (never includes the 6-digit code)
        if (freshClaim.claimantId !== user.id) {
          const rClaimant = await recordInAppNotification(tx, {
            userId: freshClaim.claimantId,
            collegeId: claim!.item.collegeId,
            type: 'handover_ready',
            title: 'New handover code issued',
            message: `A fresh 6-digit pickup code for "${claim!.item.name}" was generated by campus staff. Open your claim to view it securely.`,
            resourceId: freshClaim.id,
            linkUrl: `/claims/${freshClaim.id}`,
            ctaLabel: 'Open pickup details',
          });
          if (rClaimant.externalAlert) queuedAlerts.push(rClaimant.externalAlert);
        } else if (claim!.item.reporterId !== user.id) {
          const rFinder = await recordInAppNotification(tx, {
            userId: claim!.item.reporterId,
            collegeId: claim!.item.collegeId,
            type: 'handover_ready',
            title: 'Pickup code refreshed',
            message: `The claimant generated a fresh pickup code for "${claim!.item.name}" at ${defaultLocation}.`,
            resourceId: freshClaim.id,
            linkUrl: `/claims/${freshClaim.id}`,
            ctaLabel: 'View handover',
          });
          if (rFinder.externalAlert) queuedAlerts.push(rFinder.externalAlert);
        }
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: claim!.item.collegeId,
          action: input.requireRegeneratePermission
            ? 'HANDOVER_CHALLENGE_REGENERATED'
            : 'HANDOVER_CHALLENGE_CREATED',
          resourceType: 'HANDOVER_CHALLENGE',
          resourceId: upserted.id,
          metadata: JSON.stringify({
            claimId: freshClaim.id,
            expiresAt: expiresAt.toISOString(),
            location: defaultLocation,
          }),
        },
      });

      return upserted;
    });

    if (queuedAlerts.length > 0) {
      await dispatchExternalAlerts(queuedAlerts).catch(() => {});
    }

    const canSeePlainCode = isClaimant || isCollegeAdmin;

    return {
      id: challenge.id,
      claimId: claim.id,
      status: challenge.status,
      attempts: challenge.attempts,
      maxAttempts: challenge.maxAttempts,
      expiresAt: challenge.expiresAt.toISOString(),
      handoverLocation: defaultLocation,
      verificationMethod,
      ...(canSeePlainCode ? { exchangeOtp: rawOtp, qrToken: rawQrToken } : {}),
    };
  },

  async confirmHandover(user: AuthenticatedUser, input: ConfirmHandoverInput) {
    const idParam = input.claimIdOrChallengeId?.trim();
    const refParam =
      input.referenceNumber?.trim() ||
      (idParam && idParam.startsWith('CLM-') ? idParam : undefined);
    const nonRefId = idParam && !idParam.startsWith('CLM-') ? idParam : undefined;

    let claim = null;

    if (nonRefId) {
      const byChallenge = await prisma.handoverChallenge.findFirst({
        where: { OR: [{ id: nonRefId }, { claimId: nonRefId }] },
        select: { claimId: true },
      });
      const resolvedClaimId = byChallenge?.claimId || nonRefId;
      claim = await prisma.claim.findUnique({
        where: { id: resolvedClaimId },
        include: {
          claimant: { select: { id: true, name: true, email: true } },
          item: { include: { college: true, campus: true } },
          handoverChallenge: true,
        },
      });
    }

    if (!claim && refParam) {
      claim = await prisma.claim.findUnique({
        where: { referenceNumber: refParam },
        include: {
          claimant: { select: { id: true, name: true, email: true } },
          item: { include: { college: true, campus: true } },
          handoverChallenge: true,
        },
      });
    }

    if (!claim) {
      throw new NotFoundError('Handover challenge or claim not found');
    }

    // STRICT SECURITY: Claimants MUST NEVER confirm their own physical handover!
    if (claim.claimantId === user.id) {
      throw new AuthorizationError(
        'Claimants cannot confirm their own physical item handover.'
      );
    }

    const isFinder = claim.item.reporterId === user.id;
    const isCustodyStaff = isCampusCustodyStaffFor(user, claim.item.collegeId);

    if (!isFinder && !isCustodyStaff) {
      throw new AuthorizationError(
        'Only the item finder or a verified campus custodian can confirm physical handover.'
      );
    }

    if (
      claim.status !== ClaimStatus.HANDOVER_PENDING &&
      claim.status !== ClaimStatus.APPROVED
    ) {
      throw new ValidationError(
        `Associated claim is not eligible for handover confirmation (current status: ${claim.status}).`
      );
    }

    if (
      claim.item.status === ItemStatus.RETURNED ||
      claim.item.status === ItemStatus.CLOSED
    ) {
      throw new ConflictError('This item has already been returned or closed.');
    }

    const candidateCode = input.code?.trim();
    const candidateQr = input.qrToken?.trim();
    const allowOverride = Boolean(
      input.moderatorOverride && !candidateCode && !candidateQr && isCustodyStaff
    );

    if (!candidateCode && !candidateQr && !allowOverride) {
      throw new ValidationError(
        'Enter the claimant’s 6-digit verification code to complete handover.'
      );
    }

    const now = new Date();

    // Execute inside a committed transaction so failed OTP attempt increments persist atomically!
    type TxOutcome =
      | { ok: false; kind: 'validation' | 'conflict'; message: string }
      | {
          ok: true;
          challengeId: string | null;
          confirmedAt: string;
          claimId: string;
          claimRef: string;
          claimStatus: ClaimStatus;
          itemId: string;
          itemReportNumber: string;
          itemTitle: string;
          itemStatus: ItemStatus;
          claimantName: string;
          linkedLostItemId: string | null;
        };

    const queuedAlerts: QueuedExternalAlert[] = [];

    const outcome: TxOutcome = await prisma.$transaction(async (tx) => {
      // Acquire row-level locks on Item and Claim to serialize concurrent confirmations
      await tx.$queryRaw`SELECT "id" FROM "Item" WHERE "id" = ${claim!.itemId} FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "Claim" WHERE "id" = ${claim!.id} FOR UPDATE`;

      const freshClaim = await tx.claim.findUnique({
        where: { id: claim!.id },
        include: { handoverChallenge: true },
      });

      if (
        !freshClaim ||
        (freshClaim.status !== ClaimStatus.HANDOVER_PENDING &&
          freshClaim.status !== ClaimStatus.APPROVED)
      ) {
        return {
          ok: false,
          kind: 'conflict',
          message: 'Handover was already confirmed or claim status changed.',
        };
      }

      let lockedChallenge: {
        id: string;
        status: string;
        attempts: number;
        maxAttempts: number;
        expiresAt: Date;
        codeHash: string;
        qrTokenHash: string | null;
      } | null = null;

      if (freshClaim.handoverChallenge) {
        const rows = await tx.$queryRaw<
          Array<{
            id: string;
            status: string;
            attempts: number;
            maxAttempts: number;
            expiresAt: Date;
            codeHash: string;
            qrTokenHash: string | null;
          }>
        >`
          SELECT "id", "status"::text, "attempts", "maxAttempts", "expiresAt", "codeHash", "qrTokenHash"
          FROM "HandoverChallenge"
          WHERE "id" = ${freshClaim.handoverChallenge.id}
          FOR UPDATE
        `;
        lockedChallenge = rows[0] || null;
      }

      if (lockedChallenge) {
        if (lockedChallenge.status !== HandoverStatus.PENDING) {
          return {
            ok: false,
            kind: 'validation',
            message: `This handover challenge is no longer active (status: ${lockedChallenge.status}).`,
          };
        }

        if (lockedChallenge.attempts >= lockedChallenge.maxAttempts) {
          await tx.handoverChallenge.update({
            where: { id: lockedChallenge.id },
            data: { status: HandoverStatus.EXPIRED },
          });
          await tx.claim.update({
            where: { id: freshClaim.id },
            data: { handoverCode: null },
          });
          return {
            ok: false,
            kind: 'validation',
            message:
              'Maximum verification attempts reached. Ask the claimant to generate a new 6-digit pickup code.',
          };
        }

        if (now > new Date(lockedChallenge.expiresAt)) {
          await tx.handoverChallenge.update({
            where: { id: lockedChallenge.id },
            data: { status: HandoverStatus.EXPIRED },
          });
          await tx.claim.update({
            where: { id: freshClaim.id },
            data: { handoverCode: null },
          });
          return {
            ok: false,
            kind: 'validation',
            message: 'Handover verification code has expired. Ask the claimant to generate a new code.',
          };
        }
      }

      let verified = false;
      if (allowOverride) {
        verified = true;
      } else if (lockedChallenge) {
        if (candidateCode && verifyTokenHash(candidateCode, lockedChallenge.codeHash)) {
          verified = true;
        } else if (
          candidateQr &&
          lockedChallenge.qrTokenHash &&
          verifyTokenHash(candidateQr, lockedChallenge.qrTokenHash)
        ) {
          verified = true;
        }
      } else if (candidateCode && freshClaim.handoverCode) {
        const storedOtp = decryptHandoverCode(freshClaim.handoverCode);
        if (storedOtp && timingSafeCompare(storedOtp, candidateCode)) {
          verified = true;
        }
      }

      if (!verified) {
        if (lockedChallenge) {
          const nextAttempts = lockedChallenge.attempts + 1;
          const exhausted = nextAttempts >= lockedChallenge.maxAttempts;

          await tx.handoverChallenge.update({
            where: { id: lockedChallenge.id },
            data: {
              attempts: nextAttempts,
              ...(exhausted ? { status: HandoverStatus.EXPIRED } : {}),
            },
          });

          if (exhausted) {
            await tx.claim.update({
              where: { id: freshClaim.id },
              data: { handoverCode: null },
            });

            await tx.auditLog.create({
              data: {
                actorId: user.id,
                collegeId: claim!.item.collegeId,
                action: 'HANDOVER_CHALLENGE_LOCKED',
                resourceType: 'HANDOVER_CHALLENGE',
                resourceId: lockedChallenge.id,
                metadata: JSON.stringify({
                  claimId: freshClaim.id,
                  attempts: nextAttempts,
                  maxAttempts: lockedChallenge.maxAttempts,
                }),
              },
            });

            const lockNotif = await recordInAppNotification(tx, {
              userId: freshClaim.claimantId,
              collegeId: claim!.item.collegeId,
              type: 'handover_locked',
              title: 'Pickup code locked — regenerate required',
              message: `Your handover code for "${claim!.item.name}" locked after ${lockedChallenge.maxAttempts} failed attempts. Open your claim to generate a new 6-digit code.`,
              resourceId: freshClaim.id,
              linkUrl: `/claims/${freshClaim.id}`,
              ctaLabel: 'Regenerate code',
            });
            if (lockNotif.externalAlert) queuedAlerts.push(lockNotif.externalAlert);

            return {
              ok: false,
              kind: 'validation',
              message:
                'Maximum verification attempts reached (5/5). This pickup code has been locked; ask the claimant to regenerate a new code.',
            };
          }

          const remaining = lockedChallenge.maxAttempts - nextAttempts;
          return {
            ok: false,
            kind: 'validation',
            message: `Invalid 6-digit verification code. ${remaining} attempt${
              remaining === 1 ? '' : 's'
            } remaining before this code locks.`,
          };
        }

        return {
          ok: false,
          kind: 'validation',
          message: 'Invalid 6-digit verification code. Please check the code with the claimant.',
        };
      }

      // Atomic confirmation path
      if (lockedChallenge) {
        const confirmed = await tx.handoverChallenge.updateMany({
          where: {
            id: lockedChallenge.id,
            status: HandoverStatus.PENDING,
          },
          data: {
            status: HandoverStatus.CONFIRMED,
            confirmedByUserId: user.id,
            confirmedAt: now,
          },
        });
        if (confirmed.count === 0) {
          return {
            ok: false,
            kind: 'conflict',
            message: 'Handover challenge was already confirmed or expired.',
          };
        }
      }

      const updatedClaim = await tx.claim.update({
        where: { id: freshClaim.id },
        data: {
          status: ClaimStatus.RETURNED,
          claimantConfirmed: true,
          finderConfirmed: true,
          handoverCode: null,
        },
      });

      const updatedItem = await tx.item.update({
        where: { id: freshClaim.itemId },
        data: {
          status: ItemStatus.RETURNED,
          custodyStatus: CustodyStatus.RETURNED_TO_OWNER,
        },
      });

      // Resolve linked lost report (explicitly linked or matched to this claimant)
      let resolvedLostItemId: string | null = freshClaim.linkedLostItemId || null;
      if (!resolvedLostItemId) {
        const linkedMatch = await tx.match.findFirst({
          where: {
            foundItemId: freshClaim.itemId,
            status: { in: ['ACTIVE', 'UNREVIEWED', 'CLAIMED'] },
            lostItem: {
              reporterId: freshClaim.claimantId,
              collegeId: claim!.item.collegeId,
              isArchived: false,
            },
          },
          orderBy: { score: 'desc' },
          select: { lostItemId: true },
        });
        resolvedLostItemId = linkedMatch?.lostItemId || null;
      }

      if (resolvedLostItemId) {
        await tx.item.updateMany({
          where: {
            id: resolvedLostItemId,
            reporterId: freshClaim.claimantId,
            collegeId: claim!.item.collegeId,
            status: {
              in: [ItemStatus.OPEN, ItemStatus.POTENTIAL_MATCH, ItemStatus.CLAIM_PENDING],
            },
          },
          data: { status: ItemStatus.RESOLVED },
        });
      }

      // Close competing pending/under-review/disputed claims on this returned item with audit trails & notifications
      const competingClaims = await tx.claim.findMany({
        where: {
          itemId: freshClaim.itemId,
          id: { not: freshClaim.id },
          status: {
            in: [ClaimStatus.PENDING, ClaimStatus.UNDER_REVIEW, ClaimStatus.DISPUTED],
          },
        },
        select: { id: true, claimantId: true, status: true },
      });

      for (const rival of competingClaims) {
        await tx.claim.update({
          where: { id: rival.id },
          data: {
            status: ClaimStatus.REJECTED,
            handoverCode: null,
            rejectionReason: 'Item was returned to verified owner via confirmed custody handover.',
          },
        });
        await tx.claimStatusHistory.create({
          data: {
            claimId: rival.id,
            fromStatus: rival.status,
            toStatus: ClaimStatus.REJECTED,
            actorId: user.id,
            reasonCode: 'ITEM_RETURNED_TO_OTHER_CLAIMANT',
            notes: 'Closed automatically after verified handover to confirmed owner.',
          },
        });
        const rivalNotif = await recordInAppNotification(tx, {
          userId: rival.claimantId,
          collegeId: claim!.item.collegeId,
          type: 'claim_rejected',
          title: 'Claim closed — item returned',
          message: `The item "${claim!.item.name}" was verified and returned to its confirmed owner.`,
          resourceId: rival.id,
          linkUrl: `/claims/${rival.id}`,
          ctaLabel: 'View claim',
        });
        if (rivalNotif.externalAlert) queuedAlerts.push(rivalNotif.externalAlert);
      }

      // Resolve matches tied to the returned found item and any resolved linked lost item
      const itemIdsToResolve = [freshClaim.itemId];
      if (resolvedLostItemId) itemIdsToResolve.push(resolvedLostItemId);

      await tx.match.updateMany({
        where: {
          OR: [
            { lostItemId: { in: itemIdsToResolve } },
            { foundItemId: { in: itemIdsToResolve } },
          ],
          status: { in: ['ACTIVE', 'UNREVIEWED', 'CLAIMED'] },
        },
        data: { status: 'RESOLVED' },
      });

      const methodLabel = candidateCode
        ? '6-digit OTP'
        : candidateQr
        ? 'QR token'
        : 'custodian verification';

      await tx.claimStatusHistory.create({
        data: {
          claimId: freshClaim.id,
          fromStatus: freshClaim.status,
          toStatus: ClaimStatus.RETURNED,
          actorId: user.id,
          reasonCode: 'HANDOVER_CONFIRMED',
          notes: input.notes?.trim() || `Physical handover verified via ${methodLabel}.`,
        },
      });

      const claimantComplete = await recordInAppNotification(tx, {
        userId: freshClaim.claimantId,
        collegeId: claim!.item.collegeId,
        type: 'handover_completed',
        title: 'Handover confirmed — item returned',
        message: `Your item "${claim!.item.name}" has been verified and marked as returned.`,
        resourceId: freshClaim.id,
        linkUrl: `/claims/${freshClaim.id}`,
        ctaLabel: 'View handover record',
      });
      if (claimantComplete.externalAlert) queuedAlerts.push(claimantComplete.externalAlert);

      if (claim!.item.reporterId !== user.id) {
        const finderComplete = await recordInAppNotification(tx, {
          userId: claim!.item.reporterId,
          collegeId: claim!.item.collegeId,
          type: 'handover_completed',
          title: 'Item return complete',
          message: `The return of "${claim!.item.name}" has been completed and logged.`,
          resourceId: freshClaim.id,
          linkUrl: `/claims/${freshClaim.id}`,
          ctaLabel: 'View handover record',
        });
        if (finderComplete.externalAlert) queuedAlerts.push(finderComplete.externalAlert);
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: claim!.item.collegeId,
          action: 'HANDOVER_CONFIRMED',
          resourceType: lockedChallenge ? 'HANDOVER_CHALLENGE' : 'CLAIM',
          resourceId: lockedChallenge ? lockedChallenge.id : freshClaim.id,
          metadata: JSON.stringify({
            claimId: freshClaim.id,
            itemId: freshClaim.itemId,
            linkedLostItemId: resolvedLostItemId,
            method: candidateCode ? 'OTP' : candidateQr ? 'QR' : 'ADMIN_OVERRIDE',
          }),
        },
      });

      return {
        ok: true,
        challengeId: lockedChallenge?.id || null,
        confirmedAt: now.toISOString(),
        claimId: updatedClaim.id,
        claimRef: updatedClaim.referenceNumber,
        claimStatus: updatedClaim.status,
        itemId: updatedItem.id,
        itemReportNumber: updatedItem.reportNumber,
        itemTitle: updatedItem.name,
        itemStatus: updatedItem.status,
        claimantName: claim!.claimant.name,
        linkedLostItemId: resolvedLostItemId,
      };
    });

    if (queuedAlerts.length > 0) {
      await dispatchExternalAlerts(queuedAlerts).catch(() => {});
    }

    if (!outcome.ok) {
      if (outcome.kind === 'conflict') {
        throw new ConflictError(outcome.message);
      }
      throw new ValidationError(outcome.message);
    }

    return outcome;
  },
};
