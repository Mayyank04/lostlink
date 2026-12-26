import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, requireCollegeMembership, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const flagItemSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, 'Please provide at least 5 characters explaining why this listing should be reviewed.')
    .max(500),
  category: z
    .enum(['INACCURATE', 'DUPLICATE', 'SUSPICIOUS', 'SENSITIVE_DATA', 'OTHER'])
    .default('OTHER'),
});

/**
 * POST /api/items/[id]/flag
 * Records a tenant-scoped moderation flag on a campus listing for campus administrators.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;
    const ip = getClientIp(req);

    const rate = await checkDistributedRateLimit(`flag-item:${user.id}:${ip}`, 10, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Moderation service is temporarily unavailable. Please try again shortly.'
            : 'Too many moderation reports submitted recently. Please wait before submitting another.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const item = await prisma.item.findUnique({
      where: { id },
      select: {
        id: true,
        collegeId: true,
        reporterId: true,
        reportNumber: true,
        name: true,
        isArchived: true,
      },
    });

    if (!item || item.isArchived) {
      return NextResponse.json({ error: 'Listing not found.' }, { status: 404 });
    }

    // Enforce institutional boundary
    requireCollegeMembership(user, item.collegeId);

    if (item.reporterId === user.id) {
      return NextResponse.json(
        { error: 'You cannot flag your own report. Edit or close it directly instead.' },
        { status: 400 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = flagItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid flag details.' },
        { status: 400 }
      );
    }

    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const recentFlag = await prisma.moderationAction.findFirst({
      where: {
        actorId: user.id,
        targetType: 'ITEM',
        targetId: item.id,
        action: 'FLAG',
        createdAt: { gte: cutoff },
      },
      select: { id: true },
    });

    if (recentFlag) {
      return NextResponse.json(
        {
          success: true,
          alreadyFlagged: true,
          flagId: recentFlag.id,
          message: 'Your moderation report for this listing is already queued for campus review.',
        },
        { status: 200 }
      );
    }

    const flagRecord = await prisma.$transaction(async (tx) => {
      const moderation = await tx.moderationAction.create({
        data: {
          actorId: user.id,
          collegeId: item.collegeId,
          targetType: 'ITEM',
          targetId: item.id,
          action: 'FLAG',
          reason: parsed.data.reason,
          metadata: JSON.stringify({
            category: parsed.data.category,
            reportNumber: item.reportNumber,
            itemTitle: item.name,
          }),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: item.collegeId,
          action: 'ITEM_FLAGGED',
          resourceType: 'ITEM',
          resourceId: item.id,
          ipAddress: ip,
          metadata: JSON.stringify({
            flagId: moderation.id,
            category: parsed.data.category,
          }),
        },
      });

      return moderation;
    });

    return NextResponse.json(
      {
        success: true,
        flagId: flagRecord.id,
        message: 'Listing flagged for campus administrator review.',
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
