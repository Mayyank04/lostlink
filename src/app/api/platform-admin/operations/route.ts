import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { getStorageStatus } from '@/lib/storage/objectStorage';
import { getEmailProviderStatus } from '@/lib/email/provider';
import { validateProductionEnv } from '@/lib/config/env';
import { JobStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);

    const startTime = Date.now();
    const versionRows = await prisma.$queryRaw<Array<{ version: string }>>`SELECT version()`;
    const dbLatencyMs = Date.now() - startTime;
    const pgVersionShort =
      versionRows?.[0]?.version?.split(',')[0]?.trim() || 'PostgreSQL via Prisma ORM';

    const mem = process.memoryUsage();
    const memory = {
      rssMb: Math.round(mem.rss / 1024 / 1024),
      heapTotalMb: Math.round(mem.heapTotal / 1024 / 1024),
      heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
      externalMb: Math.round(mem.external / 1024 / 1024),
    };

    const [
      activeWorkers,
      totalWorkers,
      completedJobs,
      pendingJobs,
      failedJobs,
      totalJobs,
      totalItems,
      totalUsers,
      totalColleges,
      storedFilesCount,
    ] = await Promise.all([
      prisma.campusWorkerKey.count({ where: { status: 'ACTIVE' } }),
      prisma.campusWorkerKey.count(),
      prisma.matchingJob.count({ where: { status: JobStatus.COMPLETED } }),
      prisma.matchingJob.count({ where: { status: JobStatus.QUEUED } }),
      prisma.matchingJob.count({ where: { status: JobStatus.FAILED } }),
      prisma.matchingJob.count(),
      prisma.item.count(),
      prisma.user.count(),
      prisma.college.count({ where: { isArchived: false } }),
      prisma.storedFile.count({ where: { status: { not: 'DELETED' } } }),
    ]);

    const isVercel = process.env.VERCEL === '1';
    const isK8sConfigured = Boolean(process.env.KUBERNETES_SERVICE_HOST);
    const storage = getStorageStatus();
    const email = getEmailProviderStatus();
    const envCheck = validateProductionEnv();

    return NextResponse.json({
      success: true,
      status: 'HEALTHY',
      timestamp: new Date().toISOString(),
      deployment: {
        mode: isVercel ? 'vercel-serverless' : isK8sConfigured ? 'kubernetes' : 'node-server',
        region: process.env.VERCEL_REGION || 'local',
        vercelEnv: process.env.VERCEL_ENV || null,
        matchingExecution: 'inline-serverless-bounded',
      },
      process: {
        uptimeSeconds: Math.round(process.uptime()),
        nodeVersion: process.version,
        arch: process.arch,
        platform: process.platform,
        memory,
      },
      database: {
        status: 'CONNECTED',
        latencyMs: dbLatencyMs,
        engine: pgVersionShort,
        totalItems,
        totalUsers,
        totalColleges,
        pooled: Boolean(process.env.DATABASE_URL?.includes('pooler') || process.env.DATABASE_URL?.includes('pgbouncer')),
      },
      storage: {
        provider: storage.provider,
        configured: storage.configured,
        publicBucket: storage.publicBucket,
        privateBucket: storage.privateBucket,
        trackedFiles: storedFilesCount,
      },
      email: {
        provider: email.provider,
        configured: email.configured,
        fromAddress: email.fromAddress,
      },
      configuration: {
        productionReady: envCheck.valid,
        warningCount: envCheck.warnings.length,
        errorCount: envCheck.errors.length,
      },
      workers: {
        active: activeWorkers,
        total: totalWorkers,
        optional: true,
      },
      queue: {
        pendingJobs,
        failedJobs,
        completedJobs,
        totalJobs,
        totalProcessed: completedJobs,
      },
      kubernetes: {
        configured: isK8sConfigured,
        status: isK8sConfigured ? 'CONNECTED' : 'OPTIONAL_DISABLED',
        note: isVercel
          ? 'Running on Vercel Serverless Functions. No external worker, Docker, or Kubernetes cluster is required.'
          : isK8sConfigured
          ? 'Optional hybrid Kubernetes mode detected.'
          : 'Standalone serverless-compatible Node.js runtime (Kubernetes optional and not required).',
      },
      environment: process.env.NODE_ENV || 'production',
    });
  } catch (error) {
    return errorResponse(error);
  }
}
