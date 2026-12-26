import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { ItemStatus, ItemReportType } from '@prisma/client';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updateReportSchema = z
  .object({
    id: z.string().optional(),
    reportId: z.string().optional(),
    isArchived: z.boolean().optional(),
    status: z.nativeEnum(ItemStatus).optional(),
    actionReason: z.string().optional(),
  })
  .refine((data) => Boolean(data.id || data.reportId), {
    message: 'Report id is required',
  });

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search') || '';
    const collegeId = searchParams.get('collegeId');
    const type = searchParams.get('type');
    const status = searchParams.get('status');
    const rawPage = parseInt(searchParams.get('page') || '1', 10);
    const rawLimit = parseInt(searchParams.get('limit') || '20', 10);
    const page = Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1;
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 20;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
        { reportNumber: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (collegeId && collegeId !== 'ALL') {
      where.collegeId = collegeId;
    }
    if (type && type !== 'ALL') {
      if (!Object.values(ItemReportType).includes(type as ItemReportType)) {
        return NextResponse.json({ error: `Invalid report type filter: ${type}` }, { status: 400 });
      }
      where.type = type as ItemReportType;
    }
    if (status && status !== 'ALL') {
      if (!Object.values(ItemStatus).includes(status as ItemStatus)) {
        return NextResponse.json({ error: `Invalid report status filter: ${status}` }, { status: 400 });
      }
      where.status = status as ItemStatus;
    }

    const [total, items] = await Promise.all([
      prisma.item.count({ where }),
      prisma.item.findMany({
        where,
        skip,
        take: limit,
        orderBy: { reportedAt: 'desc' },
        include: {
          college: { select: { id: true, name: true, slug: true } },
          campus: { select: { id: true, name: true } },
          reporter: { select: { id: true, name: true, email: true } },
          images: { take: 1, select: { id: true, url: true } },
          _count: { select: { claims: true, lostMatches: true, foundMatches: true } },
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      items,
      reports: items,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const body = await req.json();
    const validated = updateReportSchema.parse(body);
    const targetId = (validated.id || validated.reportId)!;

    const item = await prisma.item.findUnique({
      where: { id: targetId },
      include: { college: true },
    });
    if (!item) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const it = await tx.item.update({
        where: { id: targetId },
        data: {
          isArchived: validated.isArchived !== undefined ? validated.isArchived : undefined,
          status: validated.status !== undefined ? validated.status : undefined,
        },
      });

      await tx.moderationAction.create({
        data: {
          actorId: user.id,
          collegeId: item.collegeId,
          targetType: 'ITEM',
          targetId: item.id,
          action: validated.isArchived
            ? 'HIDE_REPORT'
            : validated.status
            ? 'UPDATE_STATUS'
            : 'MODERATE_REPORT',
          reason: validated.actionReason || 'Platform Admin moderation review',
          metadata: JSON.stringify({
            previousStatus: item.status,
            newStatus: validated.status,
            isArchived: validated.isArchived,
            reportNumber: item.reportNumber,
          }),
        },
      });

      return it;
    });

    return NextResponse.json({
      success: true,
      message: 'Report updated successfully',
      item: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
