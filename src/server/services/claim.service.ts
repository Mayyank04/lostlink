import crypto from 'crypto';
import { claimRepository, ClaimFilters } from '../repositories/claim.repository';
import { AuthenticatedUser } from '@/lib/auth/session';
import {
  requireCollegeMembership,
  isCollegeAdminFor,
  getAdminCollegeIds,
} from '@/lib/auth/tenant';
import { encryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { validateSafeUrl } from '@/lib/security/ssrf';
import {
  extractStorageObjectKeyFromUrl,
  verifyAndActivateStoredFile,
} from '@/lib/storage/objectStorage';
import { NotFoundError, AuthorizationError, ConflictError, ValidationError } from '@/lib/errors';
import { ClaimStatus, ItemStatus, Prisma, UserRole } from '@prisma/client';
import { prisma } from '@/lib/db';

const ACTIVE_CLAIM_STATUSES: ClaimStatus[] = [
  ClaimStatus.PENDING,
  ClaimStatus.UNDER_REVIEW,
  ClaimStatus.APPROVED,
  ClaimStatus.HANDOVER_PENDING,
];

const REVIEWABLE_CLAIM_STATUSES = new Set<ClaimStatus>([
  ClaimStatus.PENDING,
  ClaimStatus.UNDER_REVIEW,
  ClaimStatus.DISPUTED,
]);

export interface SubmitClaimInput {
  itemId: string;
  verificationNotes: string;
  linkedLostItemId?: string | null;
  evidenceDetails?: Record<string, any>;
  evidenceFileUrl?: string | null;
}

export const claimService = {
  async getClaims(user: AuthenticatedUser, filters: ClaimFilters) {
    const scopedFilters: ClaimFilters = { ...filters };

    if (user.role === UserRole.STUDENT) {
      scopedFilters.claimantId = user.id;
    } else if (user.role !== UserRole.PLATFORM_ADMIN) {
      const adminCollegeIds = getAdminCollegeIds(user);
      if (adminCollegeIds.length === 0) {
        throw new AuthorizationError('Active verified college administration membership required.');
      }
      if (scopedFilters.collegeId) {
        if (!adminCollegeIds.includes(scopedFilters.collegeId)) {
          throw new AuthorizationError('Cross-institution claim access is prohibited.');
        }
      } else {
        scopedFilters.collegeIds = adminCollegeIds;
      }
    }

    const [claims, total] = await Promise.all([
      claimRepository.findMany(scopedFilters),
      claimRepository.count(scopedFilters),
    ]);
    return { claims, total };
  },

  async getClaimById(user: AuthenticatedUser, id: string) {
    const claim = await claimRepository.findById(id);
    if (!claim) {
      throw new NotFoundError('Claim not found');
    }

    const isClaimant = claim.claimantId === user.id;
    const isReporter = claim.item.reporterId === user.id;
    const isAdmin = isCollegeAdminFor(user, claim.item.collegeId);

    if (!isClaimant && !isReporter && !isAdmin) {
      throw new AuthorizationError('Unauthorized to inspect this claim');
    }

    return claim;
  },

  async submitClaim(user: AuthenticatedUser, input: SubmitClaimInput) {
    const item = await prisma.item.findUnique({
      where: { id: input.itemId },
      include: { reporter: { select: { id: true, name: true } } },
    });

    if (!item || item.isArchived) {
      throw new NotFoundError('Item not found');
    }

    // STRICT TENANT ISOLATION: Claimant must be a verified member of item.collegeId
    requireCollegeMembership(user, item.collegeId);

    if (item.reporterId === user.id) {
      throw new ValidationError('Self-claim prohibited: You cannot claim an item you reported yourself.');
    }

    if (
      item.status === ItemStatus.RETURNED ||
      item.status === ItemStatus.CLOSED ||
      item.status === ItemStatus.RESOLVED
    ) {
      throw new ValidationError('This item has already been returned or closed.');
    }

    if (input.linkedLostItemId) {
      const linked = await prisma.item.findUnique({
        where: { id: input.linkedLostItemId },
        select: { id: true, reporterId: true, collegeId: true },
      });
      if (!linked || linked.collegeId !== item.collegeId || linked.reporterId !== user.id) {
        throw new ValidationError('Linked lost report must belong to you and the same institution.');
      }
    }

    let safeEvidenceFileUrl: string | null = null;
    let verifiedEvidenceKey: string | null = null;
    if (input.evidenceFileUrl) {
      const check = validateSafeUrl(input.evidenceFileUrl, {
        allowedProtocols: ['https:', 'http:'],
        allowRelative: true,
      });
      if (!check.safe) {
        throw new ValidationError('Invalid ownership evidence file URL.');
      }
      safeEvidenceFileUrl = check.normalizedUrl || input.evidenceFileUrl;
      const extractedKey = extractStorageObjectKeyFromUrl(safeEvidenceFileUrl, 'PRIVATE_EVIDENCE');
      if (extractedKey) {
        await verifyAndActivateStoredFile({
          objectKey: extractedKey,
          uploaderId: user.id,
          collegeId: item.collegeId,
          expectedVisibility: 'PRIVATE_EVIDENCE',
        });
        verifiedEvidenceKey = extractedKey;
      }
    }

    // Enforce maxClaimsPerStudent platform setting
    let maxActiveClaims = 5;
    try {
      const setting = await prisma.platformSetting.findUnique({
        where: { key: 'maxClaimsPerStudent' },
      });
      const parsed = Number(setting?.value);
      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 50) {
        maxActiveClaims = parsed;
      }
    } catch {
      // Fallback to default
    }

    const referenceNumber = `CLM-${new Date().getFullYear()}-${crypto.randomInt(100000, 1000000)}`;
    const encryptedProofPayload = encryptEvidence({
      ...(input.evidenceDetails || {}),
      ...(safeEvidenceFileUrl ? { evidenceFileUrl: safeEvidenceFileUrl } : {}),
    });

    try {
      return await prisma.$transaction(async (tx) => {
        // Acquire row-level lock on parent Item to serialize concurrent claim submissions
        const lockedRows = await tx.$queryRaw<Array<{ id: string; status: string; isArchived: boolean }>>`
          SELECT "id", "status"::text, "isArchived"
          FROM "Item"
          WHERE "id" = ${input.itemId}
          FOR UPDATE
        `;
        const lockedItem = lockedRows[0];
        if (!lockedItem || lockedItem.isArchived) {
          throw new NotFoundError('Item not found');
        }
        if (
          lockedItem.status === ItemStatus.RETURNED ||
          lockedItem.status === ItemStatus.CLOSED ||
          lockedItem.status === ItemStatus.RESOLVED
        ) {
          throw new ValidationError('This item has already been returned or closed.');
        }

        const existingActiveClaim = await tx.claim.findFirst({
          where: {
            itemId: input.itemId,
            claimantId: user.id,
            status: { in: ACTIVE_CLAIM_STATUSES },
          },
          select: { id: true },
        });

        if (existingActiveClaim) {
          throw new ConflictError('You already have an active claim pending review for this item.');
        }

        const studentActiveCount = await tx.claim.count({
          where: {
            claimantId: user.id,
            status: { in: ACTIVE_CLAIM_STATUSES },
          },
        });
        if (studentActiveCount >= maxActiveClaims) {
          throw new ValidationError(
            `You have reached the maximum of ${maxActiveClaims} concurrent active claims.`
          );
        }

        const claim = await tx.claim.create({
          data: {
            referenceNumber,
            itemId: input.itemId,
            claimantId: user.id,
            linkedLostItemId: input.linkedLostItemId || null,
            additionalProofNotes: input.verificationNotes.trim(),
            privateEvidenceReference: encryptedProofPayload,
            status: ClaimStatus.PENDING,
          },
        });

        // Attach verified private StoredFile reference to this claim for access-control enforcement
        if (verifiedEvidenceKey) {
          await tx.storedFile.updateMany({
            where: {
              objectKey: verifiedEvidenceKey,
              uploaderId: user.id,
              visibility: 'PRIVATE_EVIDENCE',
            },
            data: { claimId: claim.id, status: 'ATTACHED' },
          });
        }

        await tx.claimStatusHistory.create({
          data: {
            claimId: claim.id,
            fromStatus: ClaimStatus.PENDING,
            toStatus: ClaimStatus.PENDING,
            actorId: user.id,
            notes: 'Claim initiated by student with encrypted ownership evidence.',
          },
        });

        await tx.item.update({
          where: { id: input.itemId },
          data: { status: ItemStatus.CLAIM_PENDING },
        });

        await tx.notification.create({
          data: {
            userId: item.reporterId,
            type: 'claim_received',
            title: 'Ownership Claim Submitted',
            message: `A student submitted an ownership claim for "${item.name}". Please review verification details.`,
            resourceId: claim.id,
            linkUrl: `/claims/${claim.id}`,
          },
        });

        await tx.notification.create({
          data: {
            userId: user.id,
            type: 'claim_received',
            title: `Claim Submitted (${referenceNumber})`,
            message: `Your ownership claim for "${item.name}" has been logged and is awaiting review.`,
            resourceId: claim.id,
            linkUrl: `/claims/${claim.id}`,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: user.id,
            collegeId: item.collegeId,
            action: 'CREATE_CLAIM',
            resourceType: 'CLAIM',
            resourceId: claim.id,
            metadata: JSON.stringify({ itemId: input.itemId, referenceNumber }),
          },
        });

        return claim;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictError('You already have an active claim pending review for this item.');
      }
      throw err;
    }
  },

  async reviewClaim(
    user: AuthenticatedUser,
    claimId: string,
    decision: { status: 'APPROVED' | 'REJECTED'; reviewNotes?: string }
  ) {
    const claim = await claimRepository.findById(claimId);
    if (!claim) {
      throw new NotFoundError('Claim not found');
    }

    const isFinder = claim.item.reporterId === user.id;
    const isAdmin = isCollegeAdminFor(user, claim.item.collegeId);

    if (!isFinder && !isAdmin) {
      throw new AuthorizationError('Only the finder or a verified campus administrator can review claims.');
    }

    if (!REVIEWABLE_CLAIM_STATUSES.has(claim.status)) {
      throw new ValidationError(
        `Cannot transition claim from ${claim.status} to ${decision.status}.`
      );
    }

    const newClaimStatus =
      decision.status === 'APPROVED' ? ClaimStatus.APPROVED : ClaimStatus.REJECTED;

    try {
      return await prisma.$transaction(async (tx) => {
        // Lock parent Item row to serialize concurrent claim approvals on the same item
        await tx.$queryRaw`SELECT "id" FROM "Item" WHERE "id" = ${claim.itemId} FOR UPDATE`;

        const freshClaim = await tx.claim.findUnique({
          where: { id: claimId },
          select: { id: true, status: true },
        });
        if (!freshClaim || !REVIEWABLE_CLAIM_STATUSES.has(freshClaim.status)) {
          throw new ConflictError('Claim state changed concurrently. Please refresh and try again.');
        }

        if (decision.status === 'APPROVED') {
          const conflictingApproved = await tx.claim.findFirst({
            where: {
              itemId: claim.itemId,
              id: { not: claimId },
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
        }

        const updated = await tx.claim.update({
          where: { id: claimId },
          data: {
            status: newClaimStatus,
            reviewedBy: user.id,
            reviewedAt: new Date(),
            rejectionReason: decision.status === 'REJECTED' ? decision.reviewNotes || null : null,
            statusHistory: {
              create: {
                fromStatus: freshClaim.status,
                toStatus: newClaimStatus,
                actorId: user.id,
                notes: decision.reviewNotes || `Claim ${decision.status.toLowerCase()} by reviewer.`,
              },
            },
          },
        });

        if (decision.status === 'APPROVED') {
          await tx.item.update({
            where: { id: claim.itemId },
            data: { status: ItemStatus.CLAIM_PENDING },
          });
        } else {
          const remainingActive = await tx.claim.count({
            where: {
              itemId: claim.itemId,
              id: { not: claimId },
              status: { in: ACTIVE_CLAIM_STATUSES },
            },
          });

          if (
            remainingActive === 0 &&
            claim.item.status !== ItemStatus.RETURNED &&
            claim.item.status !== ItemStatus.CLOSED
          ) {
            await tx.item.update({
              where: { id: claim.itemId },
              data: { status: ItemStatus.OPEN },
            });
          }
        }

        await tx.notification.create({
          data: {
            userId: claim.claimantId,
            type: decision.status === 'APPROVED' ? 'claim_approved' : 'claim_rejected',
            title: `Claim ${decision.status === 'APPROVED' ? 'Approved' : 'Declined'}`,
            message:
              decision.reviewNotes ||
              `Your claim for "${claim.item.name}" was ${decision.status.toLowerCase()}.`,
            resourceId: claim.id,
            linkUrl: `/claims/${claim.id}`,
          },
        });

        await tx.auditLog.create({
          data: {
            actorId: user.id,
            collegeId: claim.item.collegeId,
            action: `CLAIM_${decision.status}`,
            resourceType: 'CLAIM',
            resourceId: claim.id,
            metadata: JSON.stringify({ fromStatus: freshClaim.status, toStatus: newClaimStatus }),
          },
        });

        return updated;
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictError(
          'Another claim for this item has already been approved for handover.'
        );
      }
      throw err;
    }
  },
};
