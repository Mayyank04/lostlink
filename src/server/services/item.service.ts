import crypto from 'crypto';
import { itemRepository, ItemFilters } from '../repositories/item.repository';
import { AuthenticatedUser } from '@/lib/auth/session';
import { requireCollegeMembership, isCollegeAdminFor } from '@/lib/auth/tenant';
import { encryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { triggerMatchingEngineForItem } from '@/lib/matching/matchEngine';
import { enqueueMatchingJob } from '@/lib/hybrid/queue';
import { validateSafeUrl } from '@/lib/security/ssrf';
import { NotFoundError, AuthorizationError, ValidationError } from '@/lib/errors';
import { getFreeTierQuotas } from '@/lib/config/institution';
import { CustodyStatus, ItemReportType, ItemStatus, JobStatus, WorkerType } from '@prisma/client';
import { prisma } from '@/lib/db';

export interface CreateReportInput {
  type: 'LOST' | 'FOUND';
  title: string;
  category: string;
  brand?: string | null;
  color?: string | null;
  description: string;
  dateIncident: string;
  timeIncident?: string | null;
  collegeId: string;
  campusId?: string | null;
  locationId?: string | null;
  locationDescription: string;
  isPublic?: boolean;
  depositedWithOffice?: boolean;
  custodyStatus?: CustodyStatus;
  finderQuestions?: string[];
  idempotencyKey?: string | null;
  images?: Array<{ url: string; objectKey?: string; isPrimary?: boolean }>;
  privateEvidence?: Array<{
    evidenceType: string;
    description?: string | null;
    fileUrl?: string | null;
  }>;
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

    // 1b. Idempotency check (prevents duplicate reports on reconnect / accidental double submit)
    const cleanIdempotencyKey = input.idempotencyKey?.trim().slice(0, 128) || null;
    if (cleanIdempotencyKey) {
      const duplicate = await prisma.item.findFirst({
        where: { idempotencyKey: cleanIdempotencyKey, reporterId: user.id },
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

    // 2. Validate incident date
    const occurredAt = new Date(input.dateIncident);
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

    // 5. Validate image URLs (block javascript:, data:, blob:, SSRF URLs; enforce free-tier max images)
    const validatedImages: Array<{ url: string; objectKey?: string }> = [];
    for (const img of (input.images || []).slice(0, quotas.maxImagesPerReport)) {
      const check = validateSafeUrl(img.url, {
        allowedProtocols: ['https:', 'http:'],
        allowRelative: true,
      });
      if (!check.safe) {
        throw new ValidationError('One or more uploaded image URLs are invalid.');
      }
      validatedImages.push({
        url: check.normalizedUrl || img.url,
        objectKey: img.objectKey,
      });
    }

    // Validate optional private evidence file URLs
    const sanitizedEvidence = (input.privateEvidence || []).map((ev) => {
      if (ev.fileUrl) {
        const check = validateSafeUrl(ev.fileUrl, {
          allowedProtocols: ['https:', 'http:'],
          allowRelative: true,
        });
        if (!check.safe) {
          throw new ValidationError('Invalid private evidence file URL.');
        }
      }
      return ev;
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

    const createdItem = await prisma.$transaction(async (tx) => {
      const item = await tx.item.create({
        data: {
          reportNumber,
          type: input.type === 'LOST' ? ItemReportType.LOST : ItemReportType.FOUND,
          name: input.title.trim(),
          category: input.category.trim(),
          brand: input.brand?.trim() || null,
          color: input.color?.trim() || 'Unspecified',
          description: input.description.trim(),
          occurredAt,
          collegeId: input.collegeId,
          campusId,
          locationId: verifiedLocationId,
          locationBuilding: input.locationDescription.trim(),
          custodyStatus: resolvedCustodyStatus,
          depositedWithOffice:
            Boolean(input.depositedWithOffice) ||
            resolvedCustodyStatus === CustodyStatus.DEPOSITED_SECURITY_DESK ||
            resolvedCustodyStatus === CustodyStatus.DEPOSITED_LOST_FOUND_OFFICE,
          finderQuestions: sanitizedFinderQuestions,
          idempotencyKey: cleanIdempotencyKey,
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

        const objectKeys = validatedImages.map((img) => img.objectKey).filter((k): k is string => Boolean(k));
        if (objectKeys.length > 0) {
          await tx.storedFile.updateMany({
            where: { objectKey: { in: objectKeys }, uploaderId: user.id },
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
