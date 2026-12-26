import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/db';
import {
  checkDistributedRateLimit,
  cleanupExpiredRateLimitBuckets,
  getClientIp,
} from '@/lib/auth/rateLimit';
import { cleanupOrphanedUploads } from '@/lib/storage/objectStorage';
import { processQueuedMatchingJobsServerless, sweepStaleMatchingJobs } from '@/lib/hybrid/queue';
import { HandoverStatus, ItemStatus } from '@prisma/client';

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
    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`cron-unauth:${ip}`, 10, 15 * 60 * 1000, {
      failClosed: false,
    });
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many unauthorized requests.' },
        { status: 429 }
      );
    }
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
      expiredInvitations,
      expiredItems,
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
      prisma.collegeAdminInvitation.updateMany({
        where: { status: 'PENDING', expiresAt: { lt: now } },
        data: { status: 'EXPIRED' },
      }),
      // Expire open unclaimed items past expiresAt while preserving active claims & evidence
      prisma.item.updateMany({
        where: {
          status: ItemStatus.OPEN,
          isArchived: false,
          expiresAt: { lt: now },
        },
        data: { status: ItemStatus.CLOSED },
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
        expiredInvitationsMarked: expiredInvitations.count,
        expiredItemsClosed: expiredItems.count,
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
