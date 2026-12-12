import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/db';
import { cleanupExpiredRateLimitBuckets } from '@/lib/auth/rateLimit';
import { cleanupOrphanedUploads } from '@/lib/storage/objectStorage';
import { processQueuedMatchingJobsServerless, sweepStaleMatchingJobs } from '@/lib/hybrid/queue';
import { HandoverStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function isAuthorizedCron(req: Request): boolean {
  const configuredSecret = process.env.CRON_SECRET?.trim();
  if (!configuredSecret) {
    return false;
  }

  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return false;
  }

  const provided = authHeader.slice(7).trim();
  const a = Buffer.from(provided);
  const b = Buffer.from(configuredSecret);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * GET /api/cron/maintenance
 * Daily maintenance handler compatible with Vercel Hobby Plan (max once/day cron).
 * Cleans expired sessions/tokens/rate-limits/handovers/orphaned uploads and drains queued jobs.
 */
export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const now = new Date();
    const [
      expiredSessions,
      expiredOtps,
      expiredResets,
      expiredRateLimits,
      expiredHandovers,
      staleJobs,
      orphanedUploads,
      drainedJobs,
    ] = await Promise.all([
      prisma.session.deleteMany({ where: { expiresAt: { lt: now } } }),
      prisma.verificationToken.deleteMany({ where: { expiresAt: { lt: now } } }),
      prisma.passwordResetToken.deleteMany({ where: { expiresAt: { lt: now } } }),
      cleanupExpiredRateLimitBuckets(),
      prisma.handoverChallenge.updateMany({
        where: { status: HandoverStatus.PENDING, expiresAt: { lt: now } },
        data: { status: HandoverStatus.EXPIRED },
      }),
      sweepStaleMatchingJobs(),
      cleanupOrphanedUploads(24),
      processQueuedMatchingJobsServerless(10),
    ]);

    return NextResponse.json({
      success: true,
      timestamp: now.toISOString(),
      summary: {
        expiredSessionsDeleted: expiredSessions.count,
        expiredOtpsDeleted: expiredOtps.count,
        expiredPasswordResetsDeleted: expiredResets.count,
        expiredRateLimitBucketsDeleted: expiredRateLimits,
        expiredHandoversMarked: expiredHandovers.count,
        staleMatchingJobsFailed: staleJobs,
        orphanedUploadsDeleted: orphanedUploads,
        matchingJobsProcessed: drainedJobs.processed,
        matchesRecorded: drainedJobs.matchesRecorded,
      },
    });
  } catch (error) {
    console.error('[CronMaintenance] Failed:', error);
    return NextResponse.json({ error: 'Maintenance run failed' }, { status: 500 });
  }
}
