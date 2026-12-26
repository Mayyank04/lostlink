import { prisma } from '@/lib/db';
import { ItemStatus, ItemReportType, JobStatus, WorkerType } from '@prisma/client';
import { evaluateItemMatch, MATCH_CONFIG } from '@/lib/matching/matchEngine';
import {
  recordInAppNotification,
  dispatchExternalAlerts,
  QueuedExternalAlert,
} from '@/server/services/notification.service';

const LEASE_DURATION_MS = 30 * 1000;

export interface SanitizedMatchItem {
  id: string;
  title: string;
  description: string;
  category: string;
  type: ItemReportType;
  primaryColor: string | null;
  secondaryColor: string | null;
  brand: string | null;
  model: string | null;
  occurredAt: string;
  campusId: string;
  collegeId: string;
  locationBuilding: string;
  locationId: string | null;
}

export interface MatchEvaluationResult {
  lostItemId: string;
  foundItemId: string;
  totalScore: number;
  confidenceTier: string;
  matchingAttributes: string[];
  differingAttributes?: string[];
  safeExplanation: string;
  breakdown: Record<string, any>;
}

/**
 * Enqueues a durable matching job into the PostgreSQL-backed queue.
 * Compatible with both serverless on-demand/cron execution and optional campus workers.
 */
export async function enqueueMatchingJob(itemId: string): Promise<string | null> {
  const item = await prisma.item.findUnique({
    where: { id: itemId },
  });

  if (
    !item ||
    item.isArchived ||
    (item.status !== ItemStatus.OPEN && item.status !== ItemStatus.POTENTIAL_MATCH)
  ) {
    return null;
  }

  // Deduplicate active queued/leased job for the same report
  const existingJob = await prisma.matchingJob.findFirst({
    where: {
      reportId: item.id,
      status: { in: [JobStatus.QUEUED, JobStatus.LEASED, JobStatus.RETRY_PENDING] },
    },
    select: { id: true },
  });
  if (existingJob) {
    return existingJob.id;
  }

  const oppositeType = item.type === ItemReportType.LOST ? ItemReportType.FOUND : ItemReportType.LOST;

  const candidates = await prisma.item.findMany({
    where: {
      collegeId: item.collegeId,
      type: oppositeType,
      status: { in: [ItemStatus.OPEN, ItemStatus.POTENTIAL_MATCH] },
      reporterId: { not: item.reporterId },
      isArchived: false,
    },
    orderBy: { createdAt: 'desc' },
    take: 80,
  });

  const sanitize = (record: typeof item): SanitizedMatchItem => ({
    id: record.id,
    title: record.name,
    description: record.description,
    category: record.category,
    type: record.type,
    primaryColor: record.color,
    secondaryColor: record.secondaryColor,
    brand: record.brand,
    model: null,
    occurredAt: record.occurredAt.toISOString(),
    campusId: record.campusId,
    collegeId: record.collegeId,
    locationBuilding: record.locationBuilding,
    locationId: record.locationId,
  });

  const payload = JSON.stringify({
    targetItem: sanitize(item),
    candidates: candidates.map(sanitize),
  });

  const job = await prisma.matchingJob.create({
    data: {
      collegeId: item.collegeId,
      reportId: item.id,
      itemType: item.type,
      ruleVersion: 'v2.0-deterministic',
      status: JobStatus.QUEUED,
      payload,
    },
  });

  return job.id;
}

/**
 * Transitions stale leased jobs that exhausted maxAttempts to FAILED.
 */
export async function sweepStaleMatchingJobs(): Promise<number> {
  const now = new Date();
  const exhausted = await prisma.matchingJob.updateMany({
    where: {
      status: JobStatus.LEASED,
      leaseExpiresAt: { lt: now },
      attempts: { gte: 3 },
    },
    data: {
      status: JobStatus.FAILED,
      error: 'Exceeded maximum lease retry attempts',
    },
  });
  return exhausted.count;
}

/**
 * Atomically leases a pending or expired job.
 */
export async function leaseMatchingJob(
  workerId: string,
  collegeId: string | null,
  workerType: WorkerType = WorkerType.CAMPUS
): Promise<{
  jobId: string;
  collegeId: string;
  reportId: string;
  itemType: ItemReportType;
  ruleVersion: string;
  targetItem: SanitizedMatchItem;
  candidates: SanitizedMatchItem[];
  leaseExpiresAt: string;
} | null> {
  const now = new Date();
  const leaseExpiration = new Date(Date.now() + LEASE_DURATION_MS);

  await sweepStaleMatchingJobs().catch(() => {});

  const candidateJobs = await prisma.matchingJob.findMany({
    where: {
      attempts: { lt: 3 },
      ...(collegeId ? { collegeId } : {}),
      OR: [
        { status: JobStatus.QUEUED },
        { status: JobStatus.RETRY_PENDING },
        {
          status: JobStatus.LEASED,
          leaseExpiresAt: { lt: now },
        },
      ],
    },
    orderBy: { createdAt: 'asc' },
    take: 1,
  });

  if (candidateJobs.length === 0) return null;

  const targetJob = candidateJobs[0];

  const updateResult = await prisma.matchingJob.updateMany({
    where: {
      id: targetJob.id,
      status: targetJob.status,
      ...(targetJob.status === JobStatus.LEASED ? { leaseExpiresAt: { lt: now } } : {}),
    },
    data: {
      status: JobStatus.LEASED,
      assignedWorkerId: workerId,
      workerType,
      leasedAt: now,
      leaseExpiresAt: leaseExpiration,
      attempts: { increment: 1 },
    },
  });

  if (updateResult.count === 0) {
    return null;
  }

  let parsedPayload: { targetItem: SanitizedMatchItem; candidates: SanitizedMatchItem[] };
  try {
    parsedPayload = JSON.parse(targetJob.payload);
  } catch {
    await prisma.matchingJob.update({
      where: { id: targetJob.id },
      data: { status: JobStatus.FAILED, error: 'Malformed JSON payload' },
    });
    return null;
  }

  return {
    jobId: targetJob.id,
    collegeId: targetJob.collegeId,
    reportId: targetJob.reportId,
    itemType: targetJob.itemType,
    ruleVersion: targetJob.ruleVersion,
    targetItem: parsedPayload.targetItem,
    candidates: parsedPayload.candidates,
    leaseExpiresAt: leaseExpiration.toISOString(),
  };
}

/**
 * Atomically validates and persists match results, enforcing strict tenant and report scoping.
 */
export async function completeMatchingJob(
  jobId: string,
  workerId: string,
  results: {
    matches: MatchEvaluationResult[];
    executionTimeMs: number;
    workerId: string;
  },
  workerCollegeId?: string | null
): Promise<{ success: boolean; error?: string; matchesRecorded: number }> {
  const job = await prisma.matchingJob.findUnique({
    where: { id: jobId },
  });

  if (!job) {
    return { success: false, error: 'Job not found', matchesRecorded: 0 };
  }

  // Explicit tenant-scoped worker defense-in-depth check (S10-04)
  if (workerCollegeId && job.collegeId !== workerCollegeId) {
    return {
      success: false,
      error: 'Cross-institution job completion is prohibited.',
      matchesRecorded: 0,
    };
  }

  if (job.status !== JobStatus.LEASED) {
    return {
      success: false,
      error: `Invalid job status: expected LEASED but found ${job.status}`,
      matchesRecorded: 0,
    };
  }

  if (job.assignedWorkerId !== workerId) {
    return {
      success: false,
      error: `Worker mismatch: assigned to ${job.assignedWorkerId}, submitted by ${workerId}`,
      matchesRecorded: 0,
    };
  }

  if (job.leaseExpiresAt && job.leaseExpiresAt < new Date()) {
    return {
      success: false,
      error: 'Job lease has expired.',
      matchesRecorded: 0,
    };
  }

  const boundedMatches = (results.matches || []).slice(0, 100);
  let matchesRecorded = 0;
  const queuedAlerts: QueuedExternalAlert[] = [];

  await prisma.$transaction(async (tx) => {
    const finalized = await tx.matchingJob.updateMany({
      where: {
        id: jobId,
        status: JobStatus.LEASED,
        assignedWorkerId: workerId,
      },
      data: {
        status: JobStatus.COMPLETED,
        completedAt: new Date(),
        result: JSON.stringify({
          matchCount: boundedMatches.length,
          executionTimeMs: results.executionTimeMs,
          workerId,
        }),
      },
    });

    if (finalized.count === 0) {
      throw new Error('Job lease lost before completion');
    }

    // Batch-fetch referenced items in one query instead of N+1
    const itemIds = new Set<string>();
    for (const m of boundedMatches) {
      if (m.totalScore >= MATCH_CONFIG.THRESHOLDS.MINIMUM_PERSISTENCE) {
        itemIds.add(m.lostItemId);
        itemIds.add(m.foundItemId);
      }
    }

    const items = itemIds.size
      ? await tx.item.findMany({
          where: {
            id: { in: Array.from(itemIds) },
            collegeId: job.collegeId, // STRICT TENANT ISOLATION
            isArchived: false,
          },
        })
      : [];

    const itemMap = new Map(items.map((it) => [it.id, it]));

    for (const match of boundedMatches) {
      if (match.totalScore < MATCH_CONFIG.THRESHOLDS.MINIMUM_PERSISTENCE) continue;

      const lostItem = itemMap.get(match.lostItemId);
      const foundItem = itemMap.get(match.foundItemId);

      // Strict tenant, type, and job report validation (prevents cross-tenant injection!)
      if (!lostItem || !foundItem) continue;
      if (lostItem.type !== ItemReportType.LOST || foundItem.type !== ItemReportType.FOUND) continue;
      if (lostItem.id !== job.reportId && foundItem.id !== job.reportId) continue;
      if (lostItem.reporterId === foundItem.reporterId) continue;

      // Server-authoritative deterministic verification prevents invalid category/date or inflated scores
      const verified = evaluateItemMatch(lostItem, foundItem);
      if (!verified.eligible || verified.totalScore < MATCH_CONFIG.THRESHOLDS.MINIMUM_PERSISTENCE) {
        continue;
      }

      const existing = await tx.match.findUnique({
        where: {
          lostItemId_foundItemId: {
            lostItemId: lostItem.id,
            foundItemId: foundItem.id,
          },
        },
        select: { id: true, status: true },
      });

      if (
        existing &&
        (existing.status === 'DISMISSED' ||
          existing.status === 'RESOLVED' ||
          existing.status === 'CLAIMED')
      ) {
        continue;
      }

      const explanation = JSON.stringify({
        confidenceTier: verified.confidenceTier,
        breakdown: verified.breakdown,
        matchingAttributes: verified.matchingAttributes,
        differingAttributes: verified.differingAttributes,
        safeExplanation: verified.safeExplanation,
        computedBy: workerId,
        computedAt: new Date().toISOString(),
      });

      const record = await tx.match.upsert({
        where: {
          lostItemId_foundItemId: {
            lostItemId: lostItem.id,
            foundItemId: foundItem.id,
          },
        },
        update: {
          score: verified.totalScore,
          ruleVersion: MATCH_CONFIG.RULE_VERSION,
          explanation,
        },
        create: {
          collegeId: job.collegeId,
          lostItemId: lostItem.id,
          foundItemId: foundItem.id,
          score: verified.totalScore,
          ruleVersion: MATCH_CONFIG.RULE_VERSION,
          status: 'ACTIVE',
          explanation,
        },
      });

      matchesRecorded++;

      if (lostItem.status === ItemStatus.OPEN) {
        await tx.item.updateMany({
          where: { id: lostItem.id, status: ItemStatus.OPEN },
          data: { status: ItemStatus.POTENTIAL_MATCH },
        });
      }
      if (foundItem.status === ItemStatus.OPEN) {
        await tx.item.updateMany({
          where: { id: foundItem.id, status: ItemStatus.OPEN },
          data: { status: ItemStatus.POTENTIAL_MATCH },
        });
      }

      const notifType =
        match.totalScore >= MATCH_CONFIG.THRESHOLDS.STRONG_MATCH ? 'strong_match' : 'match_found';

      const targets = [
        {
          userId: lostItem.reporterId,
          title:
            match.totalScore >= MATCH_CONFIG.THRESHOLDS.STRONG_MATCH
              ? 'Strong match found'
              : 'Potential match found',
          message: `Your lost "${lostItem.name}" matched a campus found report (${match.totalScore}% compatibility). Review the comparison in LostLink.`,
        },
        {
          userId: foundItem.reporterId,
          title: 'Potential owner match found',
          message: `Your found "${foundItem.name}" matched a student's lost report (${match.totalScore}% compatibility). Review the match details in LostLink.`,
        },
      ];

      for (const target of targets) {
        const existingNotif = await tx.notification.findFirst({
          where: { userId: target.userId, resourceId: record.id },
          select: { id: true },
        });
        if (!existingNotif) {
          const recorded = await recordInAppNotification(tx, {
            userId: target.userId,
            collegeId: lostItem.collegeId,
            type: notifType,
            title: target.title,
            message: target.message,
            linkUrl: `/matches`,
            resourceId: record.id,
            ctaLabel: 'Review match',
          });
          if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
        }
      }
    }
  });

  if (queuedAlerts.length > 0) {
    await dispatchExternalAlerts(queuedAlerts).catch(() => {});
  }

  return { success: true, matchesRecorded };
}

/**
 * Drains up to `maxJobs` queued matching jobs synchronously inside a serverless function.
 * Eliminates mandatory reliance on a continuously running background worker.
 */
export async function processQueuedMatchingJobsServerless(maxJobs = 5): Promise<{
  processed: number;
  matchesRecorded: number;
}> {
  const workerId = 'vercel-serverless-matcher';
  let processed = 0;
  let matchesRecorded = 0;

  for (let i = 0; i < maxJobs; i++) {
    const leased = await leaseMatchingJob(workerId, null, WorkerType.CLOUD_FALLBACK);
    if (!leased) break;

    const start = Date.now();
    const matches: MatchEvaluationResult[] = [];

    for (const candidate of leased.candidates) {
      const lost = leased.targetItem.type === ItemReportType.LOST ? leased.targetItem : candidate;
      const found = leased.targetItem.type === ItemReportType.FOUND ? leased.targetItem : candidate;

      const evalLost = {
        id: lost.id,
        type: ItemReportType.LOST,
        name: lost.title,
        description: lost.description,
        category: lost.category,
        color: lost.primaryColor || '',
        secondaryColor: lost.secondaryColor || null,
        brand: lost.brand || null,
        occurredAt: new Date(lost.occurredAt),
        collegeId: lost.collegeId || leased.collegeId,
        campusId: lost.campusId,
        locationBuilding: lost.locationBuilding || '',
        locationId: lost.locationId,
      };

      const evalFound = {
        id: found.id,
        type: ItemReportType.FOUND,
        name: found.title,
        description: found.description,
        category: found.category,
        color: found.primaryColor || '',
        secondaryColor: found.secondaryColor || null,
        brand: found.brand || null,
        occurredAt: new Date(found.occurredAt),
        collegeId: found.collegeId || leased.collegeId,
        campusId: found.campusId,
        locationBuilding: found.locationBuilding || '',
        locationId: found.locationId,
      };

      const evaluation = evaluateItemMatch(evalLost as any, evalFound as any);
      if (evaluation.eligible && evaluation.totalScore >= MATCH_CONFIG.THRESHOLDS.MINIMUM_PERSISTENCE) {
        matches.push({
          lostItemId: lost.id,
          foundItemId: found.id,
          totalScore: evaluation.totalScore,
          confidenceTier: evaluation.confidenceTier,
          matchingAttributes: evaluation.matchingAttributes,
          differingAttributes: evaluation.differingAttributes,
          safeExplanation: evaluation.safeExplanation,
          breakdown: evaluation.breakdown,
        });
      }
    }

    const res = await completeMatchingJob(leased.jobId, workerId, {
      matches,
      executionTimeMs: Date.now() - start,
      workerId,
    });
    if (res.success) {
      processed++;
      matchesRecorded += res.matchesRecorded;
    }
  }

  return { processed, matchesRecorded };
}
