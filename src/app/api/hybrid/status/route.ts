import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { JobStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/hybrid/status - Strictly Platform Administrator authorized matching queue status
 */
export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);

    const [workers, totalJobs, queuedJobs, leasedJobs, completedJobs, failedJobs] =
      await Promise.all([
        prisma.campusWorkerKey.findMany({
          select: {
            id: true,
            workerId: true,
            name: true,
            collegeId: true,
            status: true,
            lastHeartbeatAt: true,
            metrics: true,
            createdAt: true,
            college: { select: { name: true, slug: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        prisma.matchingJob.count(),
        prisma.matchingJob.count({ where: { status: JobStatus.QUEUED } }),
        prisma.matchingJob.count({ where: { status: JobStatus.LEASED } }),
        prisma.matchingJob.count({ where: { status: JobStatus.COMPLETED } }),
        prisma.matchingJob.count({ where: { status: JobStatus.FAILED } }),
      ]);

    const activeWorkers = workers.map((w) => {
      let parsedMetrics: Record<string, unknown> | null = null;
      try {
        if (w.metrics) parsedMetrics = JSON.parse(w.metrics);
      } catch {
        parsedMetrics = null;
      }

      const isOnline =
        w.lastHeartbeatAt !== null &&
        Date.now() - new Date(w.lastHeartbeatAt).getTime() < 60000;

      return {
        workerId: w.workerId,
        name: w.name,
        college: w.college?.name || 'All Colleges',
        status: w.status,
        isOnline,
        lastHeartbeat: w.lastHeartbeatAt,
        metrics: parsedMetrics,
      };
    });

    return NextResponse.json({
      status: 'healthy',
      executionMode: process.env.VERCEL === '1' ? 'vercel-serverless' : 'hybrid-compatible',
      timestamp: new Date().toISOString(),
      summary: {
        totalRegisteredWorkers: workers.length,
        activeOnlineWorkers: activeWorkers.filter((w) => w.isOnline).length,
        queueMetrics: {
          totalJobs,
          queued: queuedJobs,
          leased: leasedJobs,
          completed: completedJobs,
          failed: failedJobs,
        },
      },
      workers: activeWorkers,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
