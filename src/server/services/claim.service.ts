import crypto from 'crypto';
import { claimRepository, ClaimFilters } from '../repositories/claim.repository';
import { AuthenticatedUser } from '@/lib/auth/session';
import {
  requireCollegeMembership,
  isCollegeAdminFor,
  getAdminCollegeIds,
} from '@/lib/auth/tenant';
import {
  decryptEvidence,
  decryptHandoverCode,
  encryptEvidence,
  encryptHandoverCode,
} from '@/lib/crypto/evidenceEncryption';
import { generateOTP, generateQrToken, hashToken } from '@/lib/handover/crypto';
import { validateSafeUrl } from '@/lib/security/ssrf';
import {
  extractStorageObjectKeyFromUrl,
  verifyAndActivateStoredFile,
} from '@/lib/storage/objectStorage';
import { NotFoundError, AuthorizationError, ConflictError, ValidationError } from '@/lib/errors';
import { ClaimStatus, HandoverStatus, ItemStatus, Prisma, UserRole } from '@prisma/client';
import { prisma } from '@/lib/db';
import {
  recordInAppNotification,
  dispatchExternalAlerts,
  QueuedExternalAlert,
} from '@/server/services/notification.service';

export const ACTIVE_CLAIM_STATUSES: ClaimStatus[] = [
  ClaimStatus.PENDING,
  ClaimStatus.UNDER_REVIEW,
  ClaimStatus.APPROVED,
  ClaimStatus.HANDOVER_PENDING,
];

const OPEN_OR_DISPUTED_CLAIM_STATUSES: ClaimStatus[] = [
  ClaimStatus.PENDING,
  ClaimStatus.UNDER_REVIEW,
  ClaimStatus.APPROVED,
  ClaimStatus.HANDOVER_PENDING,
  ClaimStatus.DISPUTED,
];

const TERMINAL_CLAIM_STATUSES = new Set<ClaimStatus>([
  ClaimStatus.RETURNED,
  ClaimStatus.COMPLETED,
  ClaimStatus.REJECTED,
  ClaimStatus.CANCELLED,
]);

const APPROVAL_CONFLICT_STATUSES: ClaimStatus[] = [
  ClaimStatus.APPROVED,
  ClaimStatus.HANDOVER_PENDING,
  ClaimStatus.RETURNED,
  ClaimStatus.COMPLETED,
];

const CANCELLABLE_STATUSES = new Set<ClaimStatus>([
  ClaimStatus.PENDING,
  ClaimStatus.UNDER_REVIEW,
  ClaimStatus.APPROVED,
  ClaimStatus.HANDOVER_PENDING,
  ClaimStatus.DISPUTED,
]);

const DISPUTABLE_STATUSES = new Set<ClaimStatus>([
  ClaimStatus.PENDING,
  ClaimStatus.UNDER_REVIEW,
  ClaimStatus.APPROVED,
  ClaimStatus.HANDOVER_PENDING,
]);

const EVIDENCE_SUBMIT_STATUSES = new Set<ClaimStatus>([
  ClaimStatus.PENDING,
  ClaimStatus.UNDER_REVIEW,
  ClaimStatus.DISPUTED,
]);

const EVIDENCE_REQUEST_STATUSES = new Set<ClaimStatus>([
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

export interface ReviewClaimInput {
  decision?: 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'DISPUTED' | 'CANCELLED';
  /** Backward-compatible alias for decision */
  status?: 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'DISPUTED' | 'CANCELLED';
  reviewNotes?: string;
  reasonCode?: string;
  handoverLocation?: string;
}

export interface SupplementalEvidenceInput {
  notes: string;
  fileUrl?: string | null;
  serialSnippet?: string | null;
}

async function restoreItemStatusIfNoActiveClaims(
  tx: Prisma.TransactionClient,
  itemId: string,
  excludeClaimId: string,
  currentItemStatus: ItemStatus
) {
  if (
    currentItemStatus === ItemStatus.RETURNED ||
    currentItemStatus === ItemStatus.CLOSED ||
    currentItemStatus === ItemStatus.RESOLVED
  ) {
    return;
  }

  const remainingActive = await tx.claim.count({
    where: {
      itemId,
      id: { not: excludeClaimId },
      status: { in: OPEN_OR_DISPUTED_CLAIM_STATUSES },
    },
  });

  if (remainingActive > 0) return;

  const activeMatchCount = await tx.match.count({
    where: {
      OR: [{ foundItemId: itemId }, { lostItemId: itemId }],
      status: { in: ['ACTIVE', 'UNREVIEWED', 'CLAIMED'] },
    },
  });

  await tx.item.update({
    where: { id: itemId },
    data: {
      status: activeMatchCount > 0 ? ItemStatus.POTENTIAL_MATCH : ItemStatus.OPEN,
    },
  });
}

/**
 * Projects a Claim record safely for an authorized viewer, ensuring encrypted
 * privateEvidenceReference and Claim.handoverCode ciphertexts are NEVER leaked (M-11).
 */
export function serializeClaimForViewer(
  claim: any,
  viewer: AuthenticatedUser
) {
  const isClaimant = claim.claimantId === viewer.id;
  const isFinder = claim.item.reporterId === viewer.id;
  const isPlatformAdmin = viewer.role === UserRole.PLATFORM_ADMIN;
  const isCollegeAdmin = isCollegeAdminFor(viewer, claim.item.collegeId);
  const canViewPrivate = isClaimant || isFinder || isCollegeAdmin || isPlatformAdmin;

  const parsedEvidence =
    canViewPrivate && claim.privateEvidenceReference
      ? decryptEvidence(claim.privateEvidenceReference)
      : null;

  const challenge = claim.handoverChallenge || null;
  const challengePendingAndUnexpired = Boolean(
    challenge &&
      challenge.status === HandoverStatus.PENDING &&
      new Date(challenge.expiresAt).getTime() > Date.now() &&
      (typeof challenge.attempts !== 'number' ||
        typeof challenge.maxAttempts !== 'number' ||
        challenge.attempts < challenge.maxAttempts)
  );

  // Only the claimant (to present at pickup) or verified campus custodian sees decrypted handoverCode
  // while the claim is in HANDOVER_PENDING and the challenge is active & unexpired.
  const canSeeHandoverCode =
    (isClaimant || isCollegeAdmin || isPlatformAdmin) &&
    claim.status === ClaimStatus.HANDOVER_PENDING &&
    challengePendingAndUnexpired;

  const visibleHandoverCode = canSeeHandoverCode
    ? decryptHandoverCode(claim.handoverCode)
    : null;

  return {
    id: claim.id,
    referenceNumber: claim.referenceNumber,
    itemId: claim.itemId,
    linkedLostItemId: claim.linkedLostItemId || null,
    itemReportNumber: claim.item.reportNumber,
    itemTitle: claim.item.name,
    itemCategory: claim.item.category,
    itemColor: claim.item.color || null,
    itemStatus: claim.item.status,
    itemImageUrl: claim.item.images?.[0]?.url || null,
    collegeId: claim.item.collegeId,
    campusId: claim.item.campusId || null,
    collegeName: claim.item.college?.name || null,
    campusName: claim.item.campus?.name || null,
    locationBuilding: claim.item.locationBuilding || null,
    custodyDesk: claim.item.campus?.lostFoundDeskRoom || null,
    claimantId: claim.claimantId,
    claimantName: claim.claimant?.name || 'Student',
    claimantEmail: isClaimant || isCollegeAdmin || isPlatformAdmin ? claim.claimant?.email || null : null,
    reporterId: claim.item.reporterId,
    reporterName: claim.item.reporter?.name || 'Campus Finder',
    status: claim.status,
    additionalProofNotes: claim.additionalProofNotes || null,
    rejectionReason: claim.rejectionReason || null,
    evidenceDetails: parsedEvidence,
    statusHistory: Array.isArray(claim.statusHistory)
      ? claim.statusHistory.map((h: any) => ({
          id: h.id,
          fromStatus: h.fromStatus,
          toStatus: h.toStatus,
          actorId: h.actorId,
          actorName: h.actor?.name || 'Reviewer',
          notes: h.notes,
          reasonCode: h.reasonCode,
          createdAt:
            h.createdAt instanceof Date ? h.createdAt.toISOString() : String(h.createdAt),
        }))
      : [],
    handoverCode: visibleHandoverCode,
    handoverLocation: claim.handoverLocation || challenge?.handoverLocation || null,
    handoverChallenge: challenge
      ? {
          id: challenge.id,
          status: challenge.status,
          attempts: typeof challenge.attempts === 'number' ? challenge.attempts : 0,
          maxAttempts: typeof challenge.maxAttempts === 'number' ? challenge.maxAttempts : 5,
          expiresAt:
            challenge.expiresAt instanceof Date
              ? challenge.expiresAt.toISOString()
              : String(challenge.expiresAt),
          verificationMethod: challenge.verificationMethod || 'OTP',
          handoverLocation: challenge.handoverLocation || null,
          confirmedAt: challenge.confirmedAt
            ? challenge.confirmedAt instanceof Date
              ? challenge.confirmedAt.toISOString()
              : String(challenge.confirmedAt)
            : null,
        }
      : null,
    createdAt: claim.createdAt instanceof Date ? claim.createdAt.toISOString() : String(claim.createdAt),
    updatedAt: claim.updatedAt instanceof Date ? claim.updatedAt.toISOString() : String(claim.updatedAt),
  };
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
            attempts: true,
            maxAttempts: true,
            expiresAt: true,
            verificationMethod: true,
            handoverLocation: true,
            confirmedAt: true,
          },
        },
      },
    });

    if (!claim) {
      throw new NotFoundError('Claim not found');
    }

    const isClaimant = claim.claimantId === user.id;
    const isReporter = claim.item.reporterId === user.id;
    const isAdmin = isCollegeAdminFor(user, claim.item.collegeId);

    if (!isClaimant && !isReporter && !isAdmin) {
      throw new AuthorizationError('You are not authorized to view this ownership claim.');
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

    let resolvedLinkedLostItemId: string | null = input.linkedLostItemId || null;
    if (resolvedLinkedLostItemId) {
      const linked = await prisma.item.findUnique({
        where: { id: resolvedLinkedLostItemId },
        select: { id: true, reporterId: true, collegeId: true, type: true },
      });
      if (
        !linked ||
        linked.collegeId !== item.collegeId ||
        linked.reporterId !== user.id ||
        linked.type !== 'LOST'
      ) {
        throw new ValidationError('Linked lost report must belong to you and the same institution.');
      }
    } else {
      // Auto-link an active match between this claimant's lost item and this found item if one exists
      const matchedPair = await prisma.match.findFirst({
        where: {
          foundItemId: item.id,
          status: { in: ['ACTIVE', 'UNREVIEWED'] },
          lostItem: {
            reporterId: user.id,
            collegeId: item.collegeId,
            isArchived: false,
            status: { in: [ItemStatus.OPEN, ItemStatus.POTENTIAL_MATCH, ItemStatus.CLAIM_PENDING] },
          },
        },
        orderBy: { score: 'desc' },
        select: { lostItemId: true },
      });
      if (matchedPair) {
        resolvedLinkedLostItemId = matchedPair.lostItemId;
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

    const queuedAlerts: QueuedExternalAlert[] = [];

    try {
      const createdClaim = await prisma.$transaction(async (tx) => {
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
            status: { in: OPEN_OR_DISPUTED_CLAIM_STATUSES },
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
            linkedLostItemId: resolvedLinkedLostItemId,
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

        const r1 = await recordInAppNotification(tx, {
          userId: item.reporterId,
          collegeId: item.collegeId,
          type: 'claim_received',
          title: 'Ownership claim submitted',
          message: `A campus student submitted an ownership claim for "${item.name}". Review their private verification details in LostLink.`,
          resourceId: claim.id,
          linkUrl: `/claims/${claim.id}`,
          ctaLabel: 'Review claim',
        });
        if (r1.externalAlert) queuedAlerts.push(r1.externalAlert);

        const r2 = await recordInAppNotification(tx, {
          userId: user.id,
          collegeId: item.collegeId,
          type: 'claim_received',
          title: `Claim submitted (${referenceNumber})`,
          message: `Your ownership claim for "${item.name}" has been logged and is awaiting review.`,
          resourceId: claim.id,
          linkUrl: `/claims/${claim.id}`,
          ctaLabel: 'Track claim',
        });
        if (r2.externalAlert) queuedAlerts.push(r2.externalAlert);

        await tx.auditLog.create({
          data: {
            actorId: user.id,
            collegeId: item.collegeId,
            action: 'CREATE_CLAIM',
            resourceType: 'CLAIM',
            resourceId: claim.id,
            metadata: JSON.stringify({
              itemId: input.itemId,
              linkedLostItemId: resolvedLinkedLostItemId,
              referenceNumber,
            }),
          },
        });

        return claim;
      });

      if (queuedAlerts.length > 0) {
        await dispatchExternalAlerts(queuedAlerts).catch(() => {});
      }

      return createdClaim;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictError('You already have an active claim pending review for this item.');
      }
      throw err;
    }
  },

  async requestAdditionalEvidence(user: AuthenticatedUser, claimId: string, message: string) {
    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      include: { item: true },
    });

    if (!claim) {
      throw new NotFoundError('Claim not found');
    }

    const isFinder = claim.item.reporterId === user.id;
    const isAdmin = isCollegeAdminFor(user, claim.item.collegeId);
    if (!isFinder && !isAdmin) {
      throw new AuthorizationError(
        'Only the finder or a verified campus custodian may request additional proof.'
      );
    }

    if (claim.status === ClaimStatus.DISPUTED && !isAdmin) {
      throw new AuthorizationError(
        'Disputed claims can only be reviewed by an authorized campus administrator.'
      );
    }

    if (!EVIDENCE_REQUEST_STATUSES.has(claim.status)) {
      throw new ValidationError(`Cannot request evidence for a claim in ${claim.status} status.`);
    }

    const queuedAlerts: QueuedExternalAlert[] = [];

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Claim" WHERE "id" = ${claimId} FOR UPDATE`;

      const current = await tx.claim.findUnique({ where: { id: claimId } });
      if (!current || !EVIDENCE_REQUEST_STATUSES.has(current.status)) {
        throw new ConflictError('Claim status no longer permits requesting additional evidence.');
      }
      if (current.status === ClaimStatus.DISPUTED && !isAdmin) {
        throw new AuthorizationError(
          'Disputed claims can only be reviewed by an authorized campus administrator.'
        );
      }

      const nextStatus =
        current.status === ClaimStatus.DISPUTED ? ClaimStatus.UNDER_REVIEW : ClaimStatus.UNDER_REVIEW;

      const updatedClaim = await tx.claim.update({
        where: { id: claimId },
        data: {
          status: nextStatus,
          additionalProofNotes: `${current.additionalProofNotes || ''}\n[Custodian Request]: ${message.trim()}`.trim(),
        },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: claim.id,
          fromStatus: current.status,
          toStatus: nextStatus,
          actorId: user.id,
          reasonCode: 'EVIDENCE_REQUESTED',
          notes: `Requested additional proof: ${message.trim()}`,
        },
      });

      const recorded = await recordInAppNotification(tx, {
        userId: claim.claimantId,
        collegeId: claim.item.collegeId,
        type: 'evidence_requested',
        title: 'Additional ownership proof requested',
        message: `The reviewer requested additional verification details for "${claim.item.name}". Open your claim to respond securely.`,
        resourceId: claim.id,
        linkUrl: `/claims/${claim.id}`,
        ctaLabel: 'Add ownership proof',
      });
      if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: claim.item.collegeId,
          action: 'CLAIM_EVIDENCE_REQUESTED',
          resourceType: 'CLAIM',
          resourceId: claim.id,
          metadata: JSON.stringify({ fromStatus: current.status, toStatus: nextStatus }),
        },
      });

      return updatedClaim;
    });

    if (queuedAlerts.length > 0) {
      await dispatchExternalAlerts(queuedAlerts).catch(() => {});
    }

    return updated;
  },

  async submitSupplementalEvidence(
    user: AuthenticatedUser,
    claimId: string,
    input: SupplementalEvidenceInput
  ) {
    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      include: { item: true },
    });

    if (!claim) {
      throw new NotFoundError('Claim not found');
    }

    if (claim.claimantId !== user.id) {
      throw new AuthorizationError('Only the claimant can submit supplemental ownership proof.');
    }

    if (!EVIDENCE_SUBMIT_STATUSES.has(claim.status)) {
      throw new ValidationError(
        `Cannot submit supplemental evidence for a claim in ${claim.status} status.`
      );
    }

    let safeFileUrl: string | null = null;
    let verifiedEvidenceKey: string | null = null;
    if (input.fileUrl) {
      const check = validateSafeUrl(input.fileUrl, {
        allowedProtocols: ['https:', 'http:'],
        allowRelative: true,
      });
      if (!check.safe) {
        throw new ValidationError('Invalid evidence file URL.');
      }
      safeFileUrl = check.normalizedUrl || input.fileUrl;
      const extractedKey = extractStorageObjectKeyFromUrl(safeFileUrl, 'PRIVATE_EVIDENCE');
      if (extractedKey) {
        await verifyAndActivateStoredFile({
          objectKey: extractedKey,
          uploaderId: user.id,
          collegeId: claim.item.collegeId,
          expectedVisibility: 'PRIVATE_EVIDENCE',
        });
        verifiedEvidenceKey = extractedKey;
      }
    }

    const queuedAlerts: QueuedExternalAlert[] = [];

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Claim" WHERE "id" = ${claimId} FOR UPDATE`;

      const current = await tx.claim.findUnique({ where: { id: claimId } });
      if (!current || !EVIDENCE_SUBMIT_STATUSES.has(current.status)) {
        throw new ConflictError('Claim is no longer accepting supplemental evidence.');
      }

      const existingDecrypted = current.privateEvidenceReference
        ? decryptEvidence(current.privateEvidenceReference)
        : {};
      const existingObj =
        existingDecrypted && typeof existingDecrypted === 'object' ? existingDecrypted : {};
      const supplementalList = Array.isArray(existingObj.supplementalProofs)
        ? existingObj.supplementalProofs
        : [];

      supplementalList.push({
        notes: input.notes.trim(),
        serialSnippet: input.serialSnippet?.trim() || null,
        fileUrl: safeFileUrl,
        submittedAt: new Date().toISOString(),
      });

      const encrypted = encryptEvidence({
        ...existingObj,
        supplementalProofs: supplementalList,
      });

      const targetStatus =
        current.status === ClaimStatus.DISPUTED ? ClaimStatus.DISPUTED : ClaimStatus.UNDER_REVIEW;

      const updatedClaim = await tx.claim.update({
        where: { id: claimId },
        data: {
          privateEvidenceReference: encrypted,
          additionalProofNotes: `${current.additionalProofNotes || ''}\n[Supplemental Proof]: ${input.notes.trim()}`.trim(),
          status: targetStatus,
        },
      });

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
          fromStatus: current.status,
          toStatus: targetStatus,
          actorId: user.id,
          reasonCode: 'SUPPLEMENTAL_PROOF_SUBMITTED',
          notes: 'Claimant submitted supplemental encrypted ownership evidence.',
        },
      });

      const recorded = await recordInAppNotification(tx, {
        userId: claim.item.reporterId,
        collegeId: claim.item.collegeId,
        type: 'evidence_submitted',
        title: 'Supplemental ownership proof submitted',
        message: `The claimant added verification details for "${claim.item.name}". Review them securely in LostLink.`,
        resourceId: claim.id,
        linkUrl: `/claims/${claim.id}`,
        ctaLabel: 'Review proof',
      });
      if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: claim.item.collegeId,
          action: 'CLAIM_EVIDENCE_SUBMITTED',
          resourceType: 'CLAIM',
          resourceId: claim.id,
          metadata: JSON.stringify({ hasAttachment: Boolean(safeFileUrl), status: targetStatus }),
        },
      });

      return updatedClaim;
    });

    if (queuedAlerts.length > 0) {
      await dispatchExternalAlerts(queuedAlerts).catch(() => {});
    }

    return updated;
  },

  async disputeClaim(user: AuthenticatedUser, claimId: string, reason: string) {
    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      include: { item: true },
    });

    if (!claim) {
      throw new NotFoundError('Claim not found');
    }

    const isClaimant = claim.claimantId === user.id;
    const isFinder = claim.item.reporterId === user.id;
    const isAdmin = isCollegeAdminFor(user, claim.item.collegeId);

    if (!isClaimant && !isFinder && !isAdmin) {
      throw new AuthorizationError('You are not authorized to dispute this claim.');
    }

    if (!DISPUTABLE_STATUSES.has(claim.status)) {
      throw new ValidationError(`Cannot dispute a claim in ${claim.status} status.`);
    }

    const queuedAlerts: QueuedExternalAlert[] = [];

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Claim" WHERE "id" = ${claimId} FOR UPDATE`;

      const current = await tx.claim.findUnique({ where: { id: claimId } });
      if (!current || !DISPUTABLE_STATUSES.has(current.status)) {
        throw new ConflictError('Claim status no longer permits raising a dispute.');
      }

      const updatedClaim = await tx.claim.update({
        where: { id: claimId },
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
          fromStatus: current.status,
          toStatus: ClaimStatus.DISPUTED,
          actorId: user.id,
          reasonCode: 'DISPUTE_OPENED',
          notes: reason.trim(),
        },
      });

      const otherUserId = isClaimant ? claim.item.reporterId : claim.claimantId;
      if (otherUserId !== user.id) {
        const recorded = await recordInAppNotification(tx, {
          userId: otherUserId,
          collegeId: claim.item.collegeId,
          type: 'claim_disputed',
          title: 'Claim escalated for campus review',
          message: `Claim ${claim.referenceNumber} has been marked for campus custodian review. Active pickup codes are paused until resolved.`,
          resourceId: claim.id,
          linkUrl: `/claims/${claim.id}`,
          ctaLabel: 'View claim status',
        });
        if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: claim.item.collegeId,
          action: 'CLAIM_DISPUTED',
          resourceType: 'CLAIM',
          resourceId: claim.id,
          metadata: JSON.stringify({ fromStatus: current.status, reason: reason.trim() }),
        },
      });

      return updatedClaim;
    });

    if (queuedAlerts.length > 0) {
      await dispatchExternalAlerts(queuedAlerts).catch(() => {});
    }

    return updated;
  },

  async cancelClaim(user: AuthenticatedUser, claimId: string, notes?: string) {
    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      include: { item: true },
    });

    if (!claim) {
      throw new NotFoundError('Claim not found');
    }

    const isClaimant = claim.claimantId === user.id;
    const isAdmin = isCollegeAdminFor(user, claim.item.collegeId);

    if (!isClaimant && !isAdmin) {
      throw new AuthorizationError(
        'Only the claimant or a verified campus custodian can cancel this claim.'
      );
    }

    if (!CANCELLABLE_STATUSES.has(claim.status)) {
      throw new ValidationError(`Cannot cancel a claim in ${claim.status} status.`);
    }

    const queuedAlerts: QueuedExternalAlert[] = [];

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Item" WHERE "id" = ${claim.itemId} FOR UPDATE`;
      await tx.$queryRaw`SELECT "id" FROM "Claim" WHERE "id" = ${claimId} FOR UPDATE`;

      const current = await tx.claim.findUnique({ where: { id: claimId } });
      if (!current || !CANCELLABLE_STATUSES.has(current.status)) {
        throw new ConflictError('Claim state changed concurrently. Please refresh and try again.');
      }

      const updatedClaim = await tx.claim.update({
        where: { id: claimId },
        data: {
          status: ClaimStatus.CANCELLED,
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
          fromStatus: current.status,
          toStatus: ClaimStatus.CANCELLED,
          actorId: user.id,
          reasonCode: 'CLAIM_WITHDRAWN',
          notes: notes?.trim() || (isClaimant ? 'Claim withdrawn by claimant.' : 'Claim cancelled by campus administrator.'),
        },
      });

      const currentItem = await tx.item.findUnique({
        where: { id: claim.itemId },
        select: { status: true },
      });
      if (currentItem) {
        await restoreItemStatusIfNoActiveClaims(tx, claim.itemId, claim.id, currentItem.status);
      }

      if (claim.item.reporterId !== user.id) {
        const recorded = await recordInAppNotification(tx, {
          userId: claim.item.reporterId,
          collegeId: claim.item.collegeId,
          type: 'claim_cancelled',
          title: 'Ownership claim withdrawn',
          message: `Claim ${claim.referenceNumber} for "${claim.item.name}" was withdrawn.`,
          resourceId: claim.id,
          linkUrl: `/claims/${claim.id}`,
          ctaLabel: 'View claim',
        });
        if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: claim.item.collegeId,
          action: 'CLAIM_CANCELLED',
          resourceType: 'CLAIM',
          resourceId: claim.id,
          metadata: JSON.stringify({ fromStatus: current.status }),
        },
      });

      return updatedClaim;
    });

    if (queuedAlerts.length > 0) {
      await dispatchExternalAlerts(queuedAlerts).catch(() => {});
    }

    return updated;
  },

  async reviewClaim(user: AuthenticatedUser, claimId: string, input: ReviewClaimInput) {
    const decision = input.decision || input.status;
    if (!decision) {
      throw new ValidationError('Review decision status is required.');
    }
    if (decision === 'CANCELLED') {
      return this.cancelClaim(user, claimId, input.reviewNotes);
    }
    if (decision === 'DISPUTED') {
      return this.disputeClaim(
        user,
        claimId,
        input.reviewNotes?.trim() || 'Escalated for campus custody review.'
      );
    }

    const claim = await prisma.claim.findUnique({
      where: { id: claimId },
      include: {
        item: { include: { campus: true } },
        claimant: { select: { id: true, name: true } },
        handoverChallenge: true,
      },
    });

    if (!claim) {
      throw new NotFoundError('Claim not found');
    }

    const isFinder = claim.item.reporterId === user.id;
    const isAdmin = isCollegeAdminFor(user, claim.item.collegeId);

    if (!isFinder && !isAdmin) {
      throw new AuthorizationError(
        'Only the finder or a verified institutional custodian may review this claim.'
      );
    }

    if (claim.claimantId === user.id && decision === 'APPROVED') {
      throw new AuthorizationError('You cannot approve your own ownership claim.');
    }

    if (TERMINAL_CLAIM_STATUSES.has(claim.status)) {
      throw new ConflictError(
        `Terminal claims in ${claim.status} status cannot be modified.`
      );
    }

    // Disputed claims require college admin or platform admin resolution (finder cannot unilaterally decide)
    if (claim.status === ClaimStatus.DISPUTED && !isAdmin) {
      throw new AuthorizationError(
        'Disputed claims can only be resolved by an authorized campus administrator.'
      );
    }

    const targetStatus: ClaimStatus =
      decision === 'APPROVED'
        ? ClaimStatus.HANDOVER_PENDING
        : decision === 'UNDER_REVIEW'
        ? ClaimStatus.UNDER_REVIEW
        : ClaimStatus.REJECTED;

    // Validate transition legality before locking
    const allowedFrom: Record<ClaimStatus, ClaimStatus[]> = {
      [ClaimStatus.PENDING]: [
        ClaimStatus.UNDER_REVIEW,
        ClaimStatus.HANDOVER_PENDING,
        ClaimStatus.REJECTED,
      ],
      [ClaimStatus.UNDER_REVIEW]: [
        ClaimStatus.UNDER_REVIEW,
        ClaimStatus.HANDOVER_PENDING,
        ClaimStatus.REJECTED,
      ],
      [ClaimStatus.APPROVED]: [ClaimStatus.HANDOVER_PENDING, ClaimStatus.REJECTED],
      [ClaimStatus.HANDOVER_PENDING]: [ClaimStatus.REJECTED],
      [ClaimStatus.DISPUTED]: [
        ClaimStatus.UNDER_REVIEW,
        ClaimStatus.HANDOVER_PENDING,
        ClaimStatus.REJECTED,
      ],
      [ClaimStatus.REJECTED]: [],
      [ClaimStatus.RETURNED]: [],
      [ClaimStatus.CANCELLED]: [],
      [ClaimStatus.COMPLETED]: [],
    };

    if (!allowedFrom[claim.status]?.includes(targetStatus)) {
      throw new ValidationError(
        `Invalid transition: claim cannot move from ${claim.status} to ${targetStatus}.`
      );
    }

    const queuedAlerts: QueuedExternalAlert[] = [];

    try {
      const reviewedClaim = await prisma.$transaction(async (tx) => {
        // Lock parent Item row first to serialize concurrent claim approvals on the same item
        await tx.$queryRaw`SELECT "id" FROM "Item" WHERE "id" = ${claim.itemId} FOR UPDATE`;
        await tx.$queryRaw`SELECT "id" FROM "Claim" WHERE "id" = ${claimId} FOR UPDATE`;

        const current = await tx.claim.findUnique({ where: { id: claimId } });
        if (!current) {
          throw new NotFoundError('Claim not found');
        }
        if (TERMINAL_CLAIM_STATUSES.has(current.status)) {
          throw new ConflictError(`Claim is already in terminal ${current.status} status.`);
        }
        if (current.status === ClaimStatus.DISPUTED && !isAdmin) {
          throw new AuthorizationError(
            'Disputed claims can only be resolved by an authorized campus administrator.'
          );
        }
        if (!allowedFrom[current.status]?.includes(targetStatus)) {
          throw new ConflictError(
            'Claim state changed concurrently. Please refresh and try again.'
          );
        }

        const defaultLocation =
          input.handoverLocation?.trim() ||
          claim.item.campus?.lostFoundDeskRoom ||
          'Main Campus Security / Custody Desk';

        let encryptedOtp: string | null | undefined = current.handoverCode;

        if (decision === 'APPROVED') {
          const conflictingApproved = await tx.claim.findFirst({
            where: {
              itemId: claim.itemId,
              id: { not: claim.id },
              status: { in: APPROVAL_CONFLICT_STATUSES },
            },
            select: { id: true },
          });
          if (conflictingApproved) {
            throw new ConflictError(
              'Another claim for this item has already been approved for handover.'
            );
          }

          const generatedOtp = generateOTP();
          const rawQrToken = generateQrToken();
          const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
          encryptedOtp = encryptHandoverCode(generatedOtp);

          await tx.handoverChallenge.upsert({
            where: { claimId: claim.id },
            update: {
              codeHash: hashToken(generatedOtp),
              qrTokenHash: hashToken(rawQrToken),
              status: HandoverStatus.PENDING,
              attempts: 0,
              maxAttempts: 5,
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
              attempts: 0,
              maxAttempts: 5,
              expiresAt,
              handoverLocation: defaultLocation,
            },
          });
        } else if (decision === 'REJECTED') {
          encryptedOtp = null;
          await tx.handoverChallenge.updateMany({
            where: { claimId: claim.id, status: HandoverStatus.PENDING },
            data: { status: HandoverStatus.CANCELLED },
          });
        }

        const updatedClaim = await tx.claim.update({
          where: { id: claimId },
          data: {
            status: targetStatus,
            additionalProofNotes: input.reviewNotes?.trim()
              ? `${current.additionalProofNotes || ''}\n[Reviewer Note]: ${input.reviewNotes.trim()}`.trim()
              : current.additionalProofNotes,
            reviewedBy: user.id,
            reviewedAt: new Date(),
            handoverCode: encryptedOtp,
            handoverLocation:
              decision === 'APPROVED' ? defaultLocation : current.handoverLocation,
            rejectionReason:
              decision === 'REJECTED'
                ? input.reasonCode?.trim() || input.reviewNotes?.trim() || 'Insufficient ownership proof'
                : decision === 'APPROVED'
                ? null
                : current.rejectionReason,
          },
        });

        await tx.claimStatusHistory.create({
          data: {
            claimId: claim.id,
            fromStatus: current.status,
            toStatus: targetStatus,
            actorId: user.id,
            reasonCode: input.reasonCode?.trim() || null,
            notes:
              input.reviewNotes?.trim() ||
              (decision === 'APPROVED'
                ? `Claim approved for verified campus handover at ${defaultLocation}.`
                : `Claim status updated to ${targetStatus}.`),
          },
        });

        if (decision === 'APPROVED') {
          await tx.item.update({
            where: { id: claim.itemId },
            data: { status: ItemStatus.CLAIM_PENDING },
          });

          const recorded = await recordInAppNotification(tx, {
            userId: claim.claimantId,
            collegeId: claim.item.collegeId,
            type: 'claim_approved',
            title: 'Claim approved — handover ready',
            message: `Your ownership claim for "${claim.item.name}" was approved. Open LostLink to view your single-use pickup code for ${defaultLocation}.`,
            resourceId: claim.id,
            linkUrl: `/claims/${claim.id}`,
            ctaLabel: 'Open pickup details',
          });
          if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
        } else if (decision === 'REJECTED') {
          const currentItem = await tx.item.findUnique({
            where: { id: claim.itemId },
            select: { status: true },
          });
          if (currentItem) {
            await restoreItemStatusIfNoActiveClaims(tx, claim.itemId, claim.id, currentItem.status);
          }

          const recorded = await recordInAppNotification(tx, {
            userId: claim.claimantId,
            collegeId: claim.item.collegeId,
            type: 'claim_rejected',
            title: 'Claim verification declined',
            message: `Your claim for "${claim.item.name}" could not be confirmed. Open LostLink to review the claim decision.`,
            externalSummary: `Your ownership claim for "${claim.item.name}" could not be confirmed. Sign in to LostLink to view the outcome.`,
            resourceId: claim.id,
            linkUrl: `/claims/${claim.id}`,
            ctaLabel: 'View claim decision',
          });
          if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
        }

        await tx.auditLog.create({
          data: {
            actorId: user.id,
            collegeId: claim.item.collegeId,
            action: `CLAIM_${decision}`,
            resourceType: 'CLAIM',
            resourceId: claim.id,
            metadata: JSON.stringify({
              itemId: claim.itemId,
              fromStatus: current.status,
              toStatus: targetStatus,
              reasonCode: input.reasonCode || null,
            }),
          },
        });

        return updatedClaim;
      });

      if (queuedAlerts.length > 0) {
        await dispatchExternalAlerts(queuedAlerts).catch(() => {});
      }

      return reviewedClaim;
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
