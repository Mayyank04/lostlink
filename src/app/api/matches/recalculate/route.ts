import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  isCollegeAdminFor,
  getAdminCollegeIds,
  errorResponse,
} from '@/lib/auth/tenant';
import {
  recalculateMatchesForCollege,
  triggerMatchingEngineForItem,
} from '@/lib/matching/matchEngine';
import { processQueuedMatchingJobsServerless } from '@/lib/hybrid/queue';
import { checkDistributedRateLimit } from '@/lib/auth/rateLimit';
import { UserRole } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);

    const rate = await checkDistributedRateLimit(`match-recalc:${user.id}`, 5, 120 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Matching service temporarily unavailable. Please try again shortly.'
            : 'Recalculation rate limit exceeded. Please wait before refreshing matches.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const { searchParams } = new URL(req.url);
    const body = await req.json().catch(() => ({}));
    const itemId = searchParams.get('itemId') || body?.itemId;
    const requestedCollegeId = searchParams.get('collegeId') || body?.collegeId;

    // 1. Single-item recalculation (permitted for item owner or verified college admin)
    if (itemId) {
      const item = await prisma.item.findUnique({ where: { id: itemId } });
      if (!item || item.isArchived) {
        return NextResponse.json({ error: 'Item not found' }, { status: 404 });
      }
      if (item.reporterId !== user.id && !isCollegeAdminFor(user, item.collegeId)) {
        return NextResponse.json(
          { error: 'You are not authorized to recalculate matches for this item.' },
          { status: 403 }
        );
      }

      const matchesFound = await triggerMatchingEngineForItem(item.id);
      return NextResponse.json({
        success: true,
        message: 'Item match recalculation complete.',
        processed: 1,
        matchesCreated: matchesFound,
      });
    }

    // 2. College-wide or platform-wide recalculation (strictly admin-authorized!)
    if (user.role === UserRole.PLATFORM_ADMIN) {
      if (requestedCollegeId && requestedCollegeId !== 'all') {
        const result = await recalculateMatchesForCollege(requestedCollegeId);
        return NextResponse.json({
          success: true,
          message: 'Institutional match recalculation complete.',
          ...result,
        });
      }

      // Drain queued jobs + recalculate active colleges (bounded for serverless execution)
      const [drained, activeColleges] = await Promise.all([
        processQueuedMatchingJobsServerless(10),
        prisma.college.findMany({
          where: { status: 'ACTIVE', isArchived: false },
          select: { id: true },
          take: 10,
        }),
      ]);

      let processed = drained.processed;
      let matchesCreated = drained.matchesRecorded;
      for (const col of activeColleges) {
        const r = await recalculateMatchesForCollege(col.id, 20);
        processed += r.processed;
        matchesCreated += r.matchesCreated;
      }

      return NextResponse.json({
        success: true,
        message: 'Platform match recalculation complete.',
        processed,
        matchesCreated,
      });
    }

    // College Admin / Moderator: scoped strictly to their verified institution
    const adminColleges = getAdminCollegeIds(user);
    if (adminColleges.length > 0) {
      const targetCollegeId = requestedCollegeId || adminColleges[0];
      if (!adminColleges.includes(targetCollegeId)) {
        return NextResponse.json(
          { error: 'Cross-institution match recalculation is prohibited.' },
          { status: 403 }
        );
      }
      const result = await recalculateMatchesForCollege(targetCollegeId);
      return NextResponse.json({
        success: true,
        message: 'Institutional match recalculation complete.',
        ...result,
      });
    }

    // Student without itemId: safely recalculate ONLY the student's own open reports
    const ownItems = await prisma.item.findMany({
      where: {
        reporterId: user.id,
        status: { in: ['OPEN', 'POTENTIAL_MATCH'] },
        isArchived: false,
      },
      select: { id: true },
      take: 10,
    });

    let matchesCreated = 0;
    for (const it of ownItems) {
      matchesCreated += await triggerMatchingEngineForItem(it.id);
    }

    return NextResponse.json({
      success: true,
      message: 'Your report matches have been refreshed.',
      processed: ownItems.length,
      matchesCreated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
