import crypto from 'crypto';
import { itemRepository, ItemFilters } from '../repositories/item.repository';
import { AuthenticatedUser } from '@/lib/auth/session';
import {
  requireCollegeMembership,
  isCollegeAdminFor,
  isCampusCustodyStaffFor,
} from '@/lib/auth/tenant';
import { encryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { triggerMatchingEngineForItem } from '@/lib/matching/matchEngine';
import { enqueueMatchingJob } from '@/lib/hybrid/queue';
import { validateSafeUrl } from '@/lib/security/ssrf';
import {
  extractStorageObjectKeyFromUrl,
  verifyAndActivateStoredFile,
} from '@/lib/storage/objectStorage';
import { NotFoundError, AuthorizationError, ValidationError } from '@/lib/errors';
import { getFreeTierQuotas } from '@/lib/config/institution';
import {
  ClaimStatus,
  CustodyStatus,
  ItemReportType,
  ItemStatus,
  JobStatus,
  Prisma,
  WorkerType,
} from '@prisma/client';
import { prisma } from '@/lib/db';

const DATE_ONLY_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

const ACTIVE_CLAIM_STATUSES: ClaimStatus[] = [
  ClaimStatus.PENDING,
  ClaimStatus.UNDER_REVIEW,
  ClaimStatus.APPROVED,
  ClaimStatus.HANDOVER_PENDING,
];

/**
 * Combines a YYYY-MM-DD incident date and optional HH:mm time into a single Date.
 * Uses a `.001Z` millisecond sentinel when explicit time is provided so "00:00"
 * round-trips distinctly from an unspecified time (".000Z").
 */
export function composeOccurredAt(dateIncident: string, timeIncident?: string | null): Date {
  const cleanDate = dateIncident.trim();
  const cleanTime = timeIncident?.trim() || '';

  if (DATE_ONLY_REGEX.test(cleanDate) && TIME_HHMM_REGEX.test(cleanTime)) {
    return new Date(`${cleanDate}T${cleanTime}:00.001Z`);
  }

  return new Date(cleanDate);
}

/**
 * Extracts HH:mm from a stored occurredAt timestamp if an explicit time was recorded.
 */
export function extractTimeIncident(occurredAt: Date): string | null {
  if (Number.isNaN(occurredAt.getTime())) return null;
  if (
    occurredAt.getUTCMilliseconds() === 1 ||
    occurredAt.getUTCHours() !== 0 ||
    occurredAt.getUTCMinutes() !== 0
  ) {
    return occurredAt.toISOString().slice(11, 16);
  }
  return null;
}

/**
 * Safely parses stored JSON string arrays (e.g. finderQuestions) without throwing on malformed rows.
 */
export function safeParseStringArray(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string')
      : [];
  } catch {
    return [];
  }
}

export interface ReportImageInput {
  url: string;
  objectKey?: string;
  isPrimary?: boolean;
}

export interface ReportPrivateEvidenceInput {
  evidenceType: string;
  description?: string | null;
  fileUrl?: string | null;
}

export interface CreateReportInput {
  type: 'LOST' | 'FOUND';
  title: string;
  category: string;
  brand?: string | null;
  color?: string | null;
  secondaryColor?: string | null;
  description: string;
  dateIncident: string;
  timeIncident?: string | null;
  collegeId: string;
  campusId?: string | null;
  locationId?: string | null;
  locationDescription: string;
  locationSpecifics?: string | null;
  isPublic?: boolean;
  depositedWithOffice?: boolean;
  custodyStatus?: CustodyStatus;
  officeLocationNotes?: string | null;
  finderQuestions?: string[];
  idempotencyKey?: string | null;
  images?: ReportImageInput[];
  privateEvidence?: ReportPrivateEvidenceInput[];
}

export interface UpdateReportInput {
  title?: string;
  category?: string;
  brand?: string | null;
  color?: string | null;
  secondaryColor?: string | null;
  description?: string;
  dateIncident?: string;
  timeIncident?: string | null;
  campusId?: string | null;
  locationId?: string | null;
  locationDescription?: string;
  locationSpecifics?: string | null;
  custodyStatus?: CustodyStatus;
  depositedWithOffice?: boolean;
  officeLocationNotes?: string | null;
  finderQuestions?: string[] | null;
  status?: 'OPEN' | 'CLAIM_PENDING' | 'RETURNED' | 'CLOSED';
  images?: ReportImageInput[];
  privateEvidence?: ReportPrivateEvidenceInput[];
}

async function validateAndPreparePublicImages(params: {
  images: ReportImageInput[];
  maxImages: number;
  user: AuthenticatedUser;
  collegeId: string;
  allowAlreadyAttachedItemId?: string;
  allowAdminOverride?: boolean;
}): Promise<{
  validatedImages: Array<{ url: string; objectKey?: string }>;
  verifiedObjectKeys: string[];
}> {
  const validatedImages: Array<{ url: string; objectKey?: string }> = [];
  const verifiedObjectKeys: string[] = [];

  for (const img of params.images.slice(0, params.maxImages)) {
    const trimmedUrl = img.url.trim();
    if (trimmedUrl.includes('/api/uploads/private')) {
      throw new ValidationError(
        'Private evidence files cannot be attached as public listing photos.'
      );
    }

    const check = validateSafeUrl(trimmedUrl, {
      allowedProtocols: ['https:', 'http:'],
      allowRelative: true,
    });
    if (!check.safe) {
      throw new ValidationError('One or more uploaded image URLs are invalid.');
    }

    const normalizedUrl = check.normalizedUrl || trimmedUrl;
    const explicitKey = img.objectKey?.trim() || null;
    const derivedKey = extractStorageObjectKeyFromUrl(normalizedUrl, 'PUBLIC');
    const resolvedKey = explicitKey || derivedKey;

    if (resolvedKey) {
      const verified = await verifyAndActivateStoredFile({
        objectKey: resolvedKey,
        uploaderId: params.user.id,
        collegeId: params.collegeId,
        expectedVisibility: 'PUBLIC',
        allowAlreadyAttachedItemId: params.allowAlreadyAttachedItemId,
        allowAdminOverride: params.allowAdminOverride,
      });
      validatedImages.push({ url: normalizedUrl, objectKey: verified.objectKey });
      verifiedObjectKeys.push(verified.objectKey);
    } else {
      validatedImages.push({ url: normalizedUrl });
    }
  }

  return { validatedImages, verifiedObjectKeys };
}

async function validateAndPreparePrivateEvidence(params: {
  evidence: ReportPrivateEvidenceInput[];
  user: AuthenticatedUser;
  collegeId: string;
  allowAlreadyAttachedItemId?: string;
  allowAdminOverride?: boolean;
}): Promise<{
  sanitizedEvidence: ReportPrivateEvidenceInput[];
  verifiedPrivateKeys: string[];
}> {
  const sanitizedEvidence: ReportPrivateEvidenceInput[] = [];
  const verifiedPrivateKeys: string[] = [];

  for (const ev of params.evidence.slice(0, 6)) {
    const cleanDesc = ev.description?.trim() || null;
    let cleanFileUrl: string | null = null;

    if (ev.fileUrl && ev.fileUrl.trim()) {
      const check = validateSafeUrl(ev.fileUrl.trim(), {
        allowedProtocols: ['https:', 'http:'],
        allowRelative: true,
      });
      if (!check.safe) {
        throw new ValidationError('Invalid private evidence file URL.');
      }
      cleanFileUrl = check.normalizedUrl || ev.fileUrl.trim();

      const privateKey = extractStorageObjectKeyFromUrl(cleanFileUrl, 'PRIVATE_EVIDENCE');
      if (privateKey) {
        const verified = await verifyAndActivateStoredFile({
          objectKey: privateKey,
          uploaderId: params.user.id,
          collegeId: params.collegeId,
          expectedVisibility: 'PRIVATE_EVIDENCE',
          allowAlreadyAttachedItemId: params.allowAlreadyAttachedItemId,
          allowAdminOverride: params.allowAdminOverride,
        });
        verifiedPrivateKeys.push(verified.objectKey);
      }
    }

    if (cleanDesc || cleanFileUrl) {
      sanitizedEvidence.push({
        evidenceType: ev.evidenceType.trim(),
        description: cleanDesc,
        fileUrl: cleanFileUrl,
      });
    }
  }

  return { sanitizedEvidence, verifiedPrivateKeys };
}

export const itemService = {
  async getItems(filters: ItemFilters) {
    const [items, total] = await Promise.all([
      itemRepository.findMany(filters),
      itemRepository.count(filters),
    ]);
    return { items, total };
  },

  async getItemById(id: string) {
    const item = await itemRepository.findById(id);
    if (!item || item.isArchived) {
      throw new NotFoundError('Item not found');
    }
    return item;
  },

  async createReport(user: AuthenticatedUser, input: CreateReportInput) {
    // 1. Strict server-side verified membership check for target college
    requireCollegeMembership(user, input.collegeId);

    const isAdmin = isCollegeAdminFor(user, input.collegeId);
    const isCustodyStaff = isCampusCustodyStaffFor(user, input.collegeId);

    // 1a. Enforce L-3: Students cannot create a report already marked RETURNED_TO_OWNER
    if (input.custodyStatus === CustodyStatus.RETURNED_TO_OWNER && !isAdmin && !isCustodyStaff) {
      throw new AuthorizationError(
        'Only verified handover completion or campus security staff can mark an item returned.'
      );
    }

    // 1b. User-scoped idempotency check (prevents duplicate reports on reconnect / accidental double submit
    // AND prevents cross-user global unique-key collisions or existence probing — S10-03 / L-4).
    const rawIdempotencyKey = input.idempotencyKey?.trim().slice(0, 128) || null;
    const scopedIdempotencyKey = rawIdempotencyKey
      ? `${user.id}:${rawIdempotencyKey}`
      : null;
    if (scopedIdempotencyKey && rawIdempotencyKey) {
      const duplicate = await prisma.item.findFirst({
        where: {
          reporterId: user.id,
          idempotencyKey: { in: [scopedIdempotencyKey, rawIdempotencyKey] },
        },
      });
      if (duplicate) {
        return duplicate;
      }
    }

    // 1c. Configurable free-tier anti-abuse active report quota for student accounts
    const quotas = getFreeTierQuotas();
    if (user.role === 'STUDENT') {
      const activeCount = await prisma.item.count({
        where: {
          reporterId: user.id,
          isArchived: false,
          status: { in: [ItemStatus.OPEN, ItemStatus.POTENTIAL_MATCH, ItemStatus.CLAIM_PENDING] },
        },
      });
      if (activeCount >= quotas.maxActiveReportsPerUser) {
        throw new ValidationError(
          `Active report quota reached (maximum ${quotas.maxActiveReportsPerUser} active reports per account). Please close or archive resolved reports before submitting another.`
        );
      }
    }

    // 2. Validate incident date & optional time
    const occurredAt = composeOccurredAt(input.dateIncident, input.timeIncident);
    if (Number.isNaN(occurredAt.getTime())) {
      throw new ValidationError('Invalid incident date provided.');
    }

    // 3. Validate campusId strictly belongs to input.collegeId (prevents cross-tenant campus injection)
    let campusId = input.campusId || null;
    if (campusId) {
      const validCampus = await prisma.campus.findFirst({
        where: { id: campusId, collegeId: input.collegeId },
        select: { id: true },
      });
      if (!validCampus) {
        throw new ValidationError('Selected campus does not belong to your institution.');
      }
    } else {
      const defaultCampus = await prisma.campus.findFirst({
        where: { collegeId: input.collegeId, status: 'ACTIVE' },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (!defaultCampus) {
        throw new ValidationError(
          'No active campus is configured for this institution yet. Please contact your campus administrator.'
        );
      }
      campusId = defaultCampus.id;
    }

    // 4. Validate optional locationId belongs to resolved campusId
    let verifiedLocationId: string | null = null;
    if (input.locationId) {
      const validLoc = await prisma.campusLocation.findFirst({
        where: { id: input.locationId, campusId },
        select: { id: true },
      });
      if (!validLoc) {
        throw new ValidationError('Selected campus location does not belong to the chosen campus.');
      }
      verifiedLocationId = validLoc.id;
    }

    // 5. Validate public images & private evidence (enforces C-1 & M-5)
    const { validatedImages, verifiedObjectKeys } = await validateAndPreparePublicImages({
      images: input.images || [],
      maxImages: quotas.maxImagesPerReport,
      user,
      collegeId: input.collegeId,
    });

    const { sanitizedEvidence, verifiedPrivateKeys } = await validateAndPreparePrivateEvidence({
      evidence: input.privateEvidence || [],
      user,
      collegeId: input.collegeId,
    });

    const prefix = input.type === 'LOST' ? 'LL' : 'FD';
    const randomSuffix = `${crypto.randomInt(100000, 1000000)}`;
    const reportNumber = `${prefix}-${new Date().getFullYear()}-${randomSuffix}`;

    const resolvedCustodyStatus: CustodyStatus =
      input.custodyStatus ||
      (input.depositedWithOffice
        ? CustodyStatus.DEPOSITED_LOST_FOUND_OFFICE
        : CustodyStatus.WITH_FINDER);

    const sanitizedFinderQuestions =
      input.finderQuestions && input.finderQuestions.length > 0
        ? JSON.stringify(
            input.finderQuestions
              .map((q) => q.trim().slice(0, 240))
              .filter(Boolean)
              .slice(0, 3)
          )
        : null;

    const expiresAt = new Date(Date.now() + quotas.reportExpiryDays * 24 * 60 * 60 * 1000);

    let createdItem;
    try {
      createdItem = await prisma.$transaction(async (tx) => {
      const item = await tx.item.create({
        data: {
          reportNumber,
          type: input.type === 'LOST' ? ItemReportType.LOST : ItemReportType.FOUND,
          name: input.title.trim(),
          category: input.category.trim(),
          brand: input.brand?.trim() || null,
          color: input.color?.trim() || 'Unspecified',
          secondaryColor: input.secondaryColor?.trim() || null,
          description: input.description.trim(),
          occurredAt,
          collegeId: input.collegeId,
          campusId,
          locationId: verifiedLocationId,
          locationBuilding: input.locationDescription.trim(),
          locationSpecifics: input.locationSpecifics?.trim() || null,
          custodyStatus: resolvedCustodyStatus,
          depositedWithOffice:
            Boolean(input.depositedWithOffice) ||
            resolvedCustodyStatus === CustodyStatus.DEPOSITED_SECURITY_DESK ||
            resolvedCustodyStatus === CustodyStatus.DEPOSITED_LOST_FOUND_OFFICE,
          officeLocationNotes: input.officeLocationNotes?.trim() || null,
          finderQuestions: sanitizedFinderQuestions,
          idempotencyKey: scopedIdempotencyKey,
          expiresAt,
          reporterId: user.id,
          status: ItemStatus.OPEN,
        },
      });

      if (validatedImages.length > 0) {
        await tx.itemImage.createMany({
          data: validatedImages.map((img, idx) => ({
            itemId: item.id,
            collegeId: input.collegeId,
            uploaderId: user.id,
            objectKey: img.objectKey || `items/${item.id}-${idx}`,
            url: img.url,
            visibility: 'PUBLIC',
          })),
        });

        if (verifiedObjectKeys.length > 0) {
          await tx.storedFile.updateMany({
            where: {
              objectKey: { in: verifiedObjectKeys },
              uploaderId: user.id,
              visibility: 'PUBLIC',
            },
            data: { itemId: item.id, status: 'ATTACHED' },
          });
        }
      }

      if (sanitizedEvidence.length > 0) {
        await tx.privateItemEvidence.create({
          data: {
            itemId: item.id,
            encryptedEvidence: encryptEvidence(sanitizedEvidence),
          },
        });

        if (verifiedPrivateKeys.length > 0) {
          await tx.storedFile.updateMany({
            where: {
              objectKey: { in: verifiedPrivateKeys },
              uploaderId: user.id,
              visibility: 'PRIVATE_EVIDENCE',
            },
            data: { itemId: item.id, status: 'ATTACHED' },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: input.collegeId,
          action: 'CREATE_REPORT',
          resourceType: 'ITEM',
          resourceId: item.id,
          metadata: JSON.stringify({
            reportNumber,
            type: input.type,
            hasEvidence: sanitizedEvidence.length > 0,
          }),
        },
      });

      return item;
    });
    } catch (err) {
      if (
        scopedIdempotencyKey &&
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        const existing = await prisma.item.findFirst({
          where: { reporterId: user.id, idempotencyKey: scopedIdempotencyKey },
        });
        if (existing) {
          return existing;
        }
      }
      throw err;
    }

    // SERVERLESS-SAFE BOUNDED MATCHING: Await synchronous bounded deterministic matching directly
    // so serverless containers never drop work upon response return.
    const matchStart = Date.now();
    try {
      const matchesFound = await triggerMatchingEngineForItem(createdItem.id);
      await prisma.matchingJob
        .create({
          data: {
            collegeId: createdItem.collegeId,
            reportId: createdItem.id,
            itemType: createdItem.type,
            ruleVersion: 'v2.0-deterministic',
            status: JobStatus.COMPLETED,
            attempts: 1,
            assignedWorkerId: 'vercel-serverless-inline',
            workerType: WorkerType.CLOUD_FALLBACK,
            leasedAt: new Date(matchStart),
            completedAt: new Date(),
            payload: JSON.stringify({ reportId: createdItem.id, mode: 'serverless-inline' }),
            result: JSON.stringify({ matchesFound, executionTimeMs: Date.now() - matchStart }),
          },
        })
        .catch(() => {});
    } catch (err) {
      console.error('[Matching] Inline serverless matching failed; enqueueing durable retry job:', err);
      await enqueueMatchingJob(createdItem.id).catch((queueErr) =>
        console.error('[Matching] Failed to enqueue retry job:', queueErr)
      );
    }

    return createdItem;
  },

  async updateReport(user: AuthenticatedUser, itemId: string, input: UpdateReportInput) {
    const existing = await prisma.item.findUnique({ where: { id: itemId } });
    if (!existing || existing.isArchived) {
      throw new NotFoundError('Item not found');
    }

    const isOwner = user.id === existing.reporterId;
    const isAdmin = isCollegeAdminFor(user, existing.collegeId);
    const isCustodyStaff = isCampusCustodyStaffFor(user, existing.collegeId);

    if (!isOwner && !isAdmin && !isCustodyStaff) {
      throw new AuthorizationError('You are not authorized to update this item report');
    }

    const canEditReportFields = isOwner || isAdmin;
    const quotas = getFreeTierQuotas();
    const updateData: Record<string, unknown> = {};
    let shouldRematch = false;

    if (canEditReportFields) {
      if (input.title !== undefined) {
        updateData.name = input.title.trim();
        shouldRematch = true;
      }
      if (input.category !== undefined) {
        updateData.category = input.category.trim();
        shouldRematch = true;
      }
      if (input.brand !== undefined) {
        updateData.brand = input.brand?.trim() || null;
        shouldRematch = true;
      }
      if (input.color !== undefined) {
        updateData.color = input.color?.trim() || 'Unspecified';
        shouldRematch = true;
      }
      if (input.secondaryColor !== undefined) {
        updateData.secondaryColor = input.secondaryColor?.trim() || null;
        shouldRematch = true;
      }
      if (input.description !== undefined) {
        updateData.description = input.description.trim();
        shouldRematch = true;
      }
      if (input.locationDescription !== undefined) {
        updateData.locationBuilding = input.locationDescription.trim();
        shouldRematch = true;
      }
      if (input.locationSpecifics !== undefined) {
        updateData.locationSpecifics = input.locationSpecifics?.trim() || null;
      }
      if (input.officeLocationNotes !== undefined) {
        updateData.officeLocationNotes = input.officeLocationNotes?.trim() || null;
      }
      if (input.finderQuestions !== undefined) {
        const cleaned = (input.finderQuestions || [])
          .map((q) => q.trim().slice(0, 240))
          .filter(Boolean)
          .slice(0, 3);
        updateData.finderQuestions = cleaned.length > 0 ? JSON.stringify(cleaned) : null;
      }

      if (input.dateIncident !== undefined || input.timeIncident !== undefined) {
        const baseDate =
          input.dateIncident !== undefined
            ? input.dateIncident
            : existing.occurredAt.toISOString().slice(0, 10);
        const baseTime =
          input.timeIncident !== undefined
            ? input.timeIncident
            : extractTimeIncident(existing.occurredAt);
        const nextOccurredAt = composeOccurredAt(baseDate, baseTime);
        if (Number.isNaN(nextOccurredAt.getTime())) {
          throw new ValidationError('Invalid incident date provided.');
        }
        updateData.occurredAt = nextOccurredAt;
        shouldRematch = true;
      }

      let resolvedCampusId = existing.campusId;
      if (input.campusId !== undefined && input.campusId !== null && input.campusId !== existing.campusId) {
        const validCampus = await prisma.campus.findFirst({
          where: { id: input.campusId, collegeId: existing.collegeId },
          select: { id: true },
        });
        if (!validCampus) {
          throw new ValidationError('Selected campus does not belong to your institution.');
        }
        resolvedCampusId = validCampus.id;
        updateData.campusId = validCampus.id;
        shouldRematch = true;
      }

      if (input.locationId !== undefined) {
        if (input.locationId === null || input.locationId === '') {
          updateData.locationId = null;
        } else {
          const validLoc = await prisma.campusLocation.findFirst({
            where: { id: input.locationId, campusId: resolvedCampusId },
            select: { id: true },
          });
          if (!validLoc) {
            throw new ValidationError('Selected campus location does not belong to the chosen campus.');
          }
          updateData.locationId = validLoc.id;
          shouldRematch = true;
        }
      }
    }

    if (input.custodyStatus !== undefined) {
      if (input.custodyStatus === CustodyStatus.RETURNED_TO_OWNER && !isAdmin && !isCustodyStaff) {
        throw new AuthorizationError(
          'Only verified handover completion or campus security staff can mark an item returned.'
        );
      }
      updateData.custodyStatus = input.custodyStatus;
      updateData.depositedWithOffice =
        input.custodyStatus === CustodyStatus.DEPOSITED_SECURITY_DESK ||
        input.custodyStatus === CustodyStatus.DEPOSITED_LOST_FOUND_OFFICE;
    } else if (input.depositedWithOffice !== undefined && canEditReportFields) {
      updateData.depositedWithOffice = input.depositedWithOffice;
    }

    if (input.status !== undefined) {
      if (!isAdmin) {
        if (existing.status === ItemStatus.RETURNED || existing.status === ItemStatus.CLAIM_PENDING) {
          throw new AuthorizationError(
            'Cannot change status while an active claim is pending or after the item has been returned.'
          );
        }
        if (input.status === ItemStatus.RETURNED || input.status === ItemStatus.CLAIM_PENDING) {
          throw new AuthorizationError(
            'Directly setting RETURNED or CLAIM_PENDING is not permitted. Use the verified claim and handover workflow.'
          );
        }
        if (input.status === ItemStatus.CLOSED) {
          const activeClaimCount = await prisma.claim.count({
            where: { itemId: existing.id, status: { in: ACTIVE_CLAIM_STATUSES } },
          });
          if (activeClaimCount > 0) {
            throw new AuthorizationError(
              'Cannot close this report while an ownership claim is active.'
            );
          }
        }
      }
      updateData.status = input.status;
    }

    let preparedImages: {
      validatedImages: Array<{ url: string; objectKey?: string }>;
      verifiedObjectKeys: string[];
    } | null = null;
    if (canEditReportFields && input.images !== undefined) {
      preparedImages = await validateAndPreparePublicImages({
        images: input.images,
        maxImages: quotas.maxImagesPerReport,
        user,
        collegeId: existing.collegeId,
        allowAlreadyAttachedItemId: existing.id,
        allowAdminOverride: isAdmin,
      });
    }

    let preparedEvidence: {
      sanitizedEvidence: ReportPrivateEvidenceInput[];
      verifiedPrivateKeys: string[];
    } | null = null;
    if (canEditReportFields && input.privateEvidence !== undefined) {
      preparedEvidence = await validateAndPreparePrivateEvidence({
        evidence: input.privateEvidence,
        user,
        collegeId: existing.collegeId,
        allowAlreadyAttachedItemId: existing.id,
        allowAdminOverride: isAdmin,
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const item =
        Object.keys(updateData).length > 0
          ? await tx.item.update({
              where: { id: existing.id },
              data: updateData,
            })
          : existing;

      if (preparedImages !== null) {
        await tx.itemImage.deleteMany({
          where: { itemId: existing.id, visibility: 'PUBLIC' },
        });
        if (preparedImages.validatedImages.length > 0) {
          await tx.itemImage.createMany({
            data: preparedImages.validatedImages.map((img, idx) => ({
              itemId: existing.id,
              collegeId: existing.collegeId,
              uploaderId: existing.reporterId,
              objectKey: img.objectKey || `items/${existing.id}-${idx}`,
              url: img.url,
              visibility: 'PUBLIC',
            })),
          });
        }
        if (preparedImages.verifiedObjectKeys.length > 0) {
          await tx.storedFile.updateMany({
            where: {
              objectKey: { in: preparedImages.verifiedObjectKeys },
              visibility: 'PUBLIC',
            },
            data: { itemId: existing.id, status: 'ATTACHED' },
          });
        }
      }

      if (preparedEvidence !== null) {
        if (preparedEvidence.sanitizedEvidence.length > 0) {
          await tx.privateItemEvidence.upsert({
            where: { itemId: existing.id },
            create: {
              itemId: existing.id,
              encryptedEvidence: encryptEvidence(preparedEvidence.sanitizedEvidence),
            },
            update: {
              encryptedEvidence: encryptEvidence(preparedEvidence.sanitizedEvidence),
            },
          });
          if (preparedEvidence.verifiedPrivateKeys.length > 0) {
            await tx.storedFile.updateMany({
              where: {
                objectKey: { in: preparedEvidence.verifiedPrivateKeys },
                visibility: 'PRIVATE_EVIDENCE',
              },
              data: { itemId: existing.id, status: 'ATTACHED' },
            });
          }
        } else {
          await tx.privateItemEvidence.deleteMany({ where: { itemId: existing.id } });
        }
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: existing.collegeId,
          action: 'ITEM_UPDATED',
          resourceType: 'ITEM',
          resourceId: existing.id,
          metadata: JSON.stringify({
            updatedFields: [
              ...Object.keys(updateData),
              ...(preparedImages !== null ? ['images'] : []),
              ...(preparedEvidence !== null ? ['privateEvidence'] : []),
            ],
            updatedByRole: user.role,
          }),
        },
      });

      return item;
    });

    if (shouldRematch && (updated.status === ItemStatus.OPEN || updated.status === ItemStatus.POTENTIAL_MATCH)) {
      await triggerMatchingEngineForItem(updated.id).catch(() => {});
    }

    return updated;
  },

  async archiveItem(user: AuthenticatedUser, itemId: string) {
    const item = await prisma.item.findUnique({ where: { id: itemId } });
    if (!item || item.isArchived) {
      throw new NotFoundError('Item not found');
    }

    // STRICT INSTITUTION-SCOPED AUTHORIZATION (fixes cross-tenant archive IDOR!)
    const isOwner = item.reporterId === user.id;
    const isAuthorizedAdmin = isCollegeAdminFor(user, item.collegeId);

    if (!isOwner && !isAuthorizedAdmin) {
      throw new AuthorizationError('You are not authorized to archive this report.');
    }

    if (!isAuthorizedAdmin) {
      if (item.status === ItemStatus.RETURNED) {
        throw new ValidationError('Returned reports cannot be archived by students.');
      }
      if (item.status === ItemStatus.CLAIM_PENDING) {
        throw new ValidationError(
          'Reports with a pending ownership claim cannot be archived until the claim is resolved.'
        );
      }
      const activeClaims = await prisma.claim.count({
        where: { itemId: item.id, status: { in: ACTIVE_CLAIM_STATUSES } },
      });
      if (activeClaims > 0) {
        throw new ValidationError(
          'Reports with an active ownership claim cannot be archived until the claim is resolved.'
        );
      }
    }

    return prisma.$transaction(async (tx) => {
      const archived = await tx.item.update({
        where: { id: itemId },
        data: { isArchived: true, status: ItemStatus.CLOSED },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: item.collegeId,
          action: 'ARCHIVE_REPORT',
          resourceType: 'ITEM',
          resourceId: itemId,
          metadata: JSON.stringify({ previousStatus: item.status }),
        },
      });

      return archived;
    });
  },
};
