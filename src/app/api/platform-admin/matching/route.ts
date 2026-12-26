import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { processQueuedMatchingJobsServerless } from '@/lib/hybrid/queue';
import { JobStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);

    const [workers, jobs, queueSummary, totalMatches, highConfidenceMatches] = await Promise.all([
      prisma.campusWorkerKey.findMany({
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          collegeId: true,
          name: true,
          keyPrefix: true,
          status: true,
          lastHeartbeatAt: true,
          createdAt: true,
          updatedAt: true,
          college: { select: { id: true, name: true, slug: true } },
        },
      }),
      prisma.matchingJob.findMany({
        take: 25,
        orderBy: { createdAt: 'desc' },
        include: {
          college: { select: { id: true, name: true, slug: true } },
          item: { select: { id: true, name: true, reportNumber: true } },
        },
      }),
      prisma.matchingJob.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      prisma.match.count(),
      prisma.match.count({ where: { score: { gte: 80 } } }),
    ]);

    const statusCounts: Record<string, number> = {
      QUEUED: 0,
      LEASED: 0,
      COMPLETED: 0,
      FAILED: 0,
    };
    for (const row of queueSummary) {
      statusCounts[row.status] = row._count._all;
    }

    return NextResponse.json({
      success: true,
      executionMode: 'SERVERLESS_INLINE_AND_QUEUE',
      totalMatches,
      highConfidenceMatches,
      workers: workers.map((w) => ({ ...w, lastSeenAt: w.lastHeartbeatAt })),
      workersSummary: {
        active: workers.filter((w) => w.status === 'ACTIVE').length,
        total: workers.length,
        optionalInServerless: true,
      },
      recentJobs: jobs,
      queueSummary,
      queueCounts: statusCounts,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * Authorized manual serverless queue drain for queued/retriable matching jobs.
 */
export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    let limit = 15;
    try {
      const body = await req.json();
      if (typeof body?.limit === 'number' && body.limit >= 1 && body.limit <= 50) {
        limit = Math.floor(body.limit);
      }
      if (body?.retryFailed === true) {
        await prisma.matchingJob.updateMany({
          where: { status: JobStatus.FAILED },
          data: {
            status: JobStatus.QUEUED,
            error: null,
            leaseExpiresAt: null,
            assignedWorkerId: null,
          },
        });
      }
    } catch {
      // Optional body
    }

    const stats = await processQueuedMatchingJobsServerless(limit);

    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'MANUAL_MATCHING_QUEUE_RUN',
        resourceType: 'MATCHING_JOB',
        metadata: JSON.stringify(stats),
      },
    });

    return NextResponse.json({
      success: true,
      message: `Processed ${stats.processed} queued matching job(s) and recorded ${stats.matchesRecorded} match candidate(s).`,
      stats,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
