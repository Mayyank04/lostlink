import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  requireCollegeAdmin,
  requireCampusCustodyStaff,
  resolveAuthorizedCustodyCollegeId,
  isCollegeAdminFor,
  errorResponse,
  AuthError,
} from '@/lib/auth/tenant';
import { CustodyStatus, ItemReportType, ItemStatus } from '@prisma/client';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_ITEM_TYPES = new Set<string>(Object.values(ItemReportType));
const VALID_ITEM_STATUSES = new Set<string>(Object.values(ItemStatus));
const VALID_CUSTODY_STATUSES = new Set<string>(Object.values(CustodyStatus));

const updateReportSchema = z.object({
  reportId: z.string().min(1, 'Report ID is required'),
  status: z
    .enum([
      ItemStatus.OPEN,
      ItemStatus.POTENTIAL_MATCH,
      ItemStatus.CLAIM_PENDING,
      ItemStatus.RESOLVED,
      ItemStatus.RETURNED,
      ItemStatus.CLOSED,
    ])
    .optional(),
  custodyStatus: z
    .enum([
      CustodyStatus.WITH_FINDER,
      CustodyStatus.DEPOSITED_SECURITY_DESK,
      CustodyStatus.DEPOSITED_LOST_FOUND_OFFICE,
    ])
    .optional(),
  depositedWithOffice: z.boolean().optional(),
  officeLocationNotes: z.string().trim().max(500).optional().nullable(),
  isArchived: z.boolean().optional(),
  moderationReason: z.string().trim().max(500).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);

    // A-4 FIX: Allows CAMPUS_SECURITY alongside COLLEGE_MODERATOR, COLLEGE_ADMIN, PLATFORM_ADMIN
    let collegeId = resolveAuthorizedCustodyCollegeId(user, searchParams.get('collegeId'));
    if (!collegeId) {
      const firstCollege = await prisma.college.findFirst({
        where: { isArchived: false },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (!firstCollege) throw new AuthError('No college found', 404);
      collegeId = firstCollege.id;
    }

    const typeParam = searchParams.get('type');
    const statusParam = searchParams.get('status');
    const custodyParam = searchParams.get('custodyStatus');
    const campusId = searchParams.get('campusId');
    const archivedParam = searchParams.get('archived');
    const search = searchParams.get('search');
    const rawPage = parseInt(searchParams.get('page') || '1', 10);
    const rawLimit = parseInt(searchParams.get('limit') || '20', 10);
    const page = Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1;
    const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, rawLimit)) : 20;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = { collegeId };

    if (typeParam && typeParam !== 'ALL') {
      if (!VALID_ITEM_TYPES.has(typeParam)) {
        return NextResponse.json({ error: `Invalid report type filter: ${typeParam}` }, { status: 400 });
      }
      where.type = typeParam as ItemReportType;
    }
    if (statusParam && statusParam !== 'ALL') {
      if (!VALID_ITEM_STATUSES.has(statusParam)) {
        return NextResponse.json({ error: `Invalid report status filter: ${statusParam}` }, { status: 400 });
      }
      where.status = statusParam as ItemStatus;
    }
    if (custodyParam && custodyParam !== 'ALL') {
      if (!VALID_CUSTODY_STATUSES.has(custodyParam)) {
        return NextResponse.json({ error: `Invalid custody filter: ${custodyParam}` }, { status: 400 });
      }
      where.custodyStatus = custodyParam as CustodyStatus;
    }
    if (campusId && campusId !== 'ALL') {
      where.campusId = campusId;
    }
    if (archivedParam === 'true') {
      where.isArchived = true;
    } else if (archivedParam === 'false') {
      where.isArchived = false;
    }
    if (search && search.trim()) {
      const term = search.trim();
      where.OR = [
        { reportNumber: { contains: term, mode: 'insensitive' } },
        { name: { contains: term, mode: 'insensitive' } },
        { category: { contains: term, mode: 'insensitive' } },
        { brand: { contains: term, mode: 'insensitive' } },
        { locationBuilding: { contains: term, mode: 'insensitive' } },
        { reporter: { name: { contains: term, mode: 'insensitive' } } },
      ];
    }

    const [total, reports] = await Promise.all([
      prisma.item.count({ where }),
      prisma.item.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          reporter: { select: { id: true, name: true, email: true } },
          campus: { select: { id: true, name: true } },
          location: { select: { id: true, name: true } },
          images: { where: { visibility: 'PUBLIC' }, select: { id: true, url: true, visibility: true } },
          claims: { select: { id: true, status: true } },
          privateEvidence: { select: { id: true } },
        },
      }),
    ]);

    const itemIds = reports.map((r) => r.id);
    const flagCounts =
      itemIds.length > 0
        ? await prisma.moderationAction.groupBy({
            by: ['targetId'],
            where: {
              targetType: 'ITEM',
              action: 'FLAG',
              targetId: { in: itemIds },
            },
            _count: { _all: true },
          })
        : [];
    const flagMap = new Map(flagCounts.map((f) => [f.targetId, f._count._all]));

    return NextResponse.json({
      success: true,
      collegeId,
      reports: reports.map((r) => ({
        id: r.id,
        reportNumber: r.reportNumber,
        name: r.name,
        type: r.type,
        category: r.category,
        brand: r.brand,
        color: r.color,
        description: r.description,
        occurredAt: r.occurredAt.toISOString(),
        locationBuilding: r.locationBuilding,
        locationSpecifics: r.locationSpecifics,
        status: r.status,
        custodyStatus: r.custodyStatus,
        depositedWithOffice: r.depositedWithOffice,
        officeLocationNotes: r.officeLocationNotes,
        isArchived: r.isArchived,
        reporter: r.reporter,
        campus: r.campus,
        location: r.location,
        images: r.images,
        claimsCount: r.claims.length,
        flaggedCount: flagMap.get(r.id) || 0,
        hasEvidence: Boolean(r.privateEvidence),
        createdAt: r.createdAt.toISOString(),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const body = await req.json().catch(() => null);
    const parsed = updateReportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Validation failed', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const {
      reportId,
      status,
      custodyStatus,
      depositedWithOffice,
      officeLocationNotes,
      isArchived,
      moderationReason,
    } = parsed.data;

    const report = await prisma.item.findUnique({ where: { id: reportId } });
    if (!report) {
      return NextResponse.json({ error: 'Report not found' }, { status: 404 });
    }

    const isModerationMutation = status !== undefined || isArchived !== undefined;
    if (isModerationMutation) {
      // Only COLLEGE_MODERATOR, COLLEGE_ADMIN, or PLATFORM_ADMIN may moderate status/archive
      requireCollegeAdmin(user, report.collegeId);
    } else {
      // CAMPUS_SECURITY may update physical custody check-in and office desk storage notes
      requireCampusCustodyStaff(user, report.collegeId);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const dataToUpdate: Record<string, unknown> = {};
      if (status !== undefined) dataToUpdate.status = status;
      if (custodyStatus !== undefined) {
        dataToUpdate.custodyStatus = custodyStatus;
        dataToUpdate.depositedWithOffice =
          custodyStatus === CustodyStatus.DEPOSITED_SECURITY_DESK ||
          custodyStatus === CustodyStatus.DEPOSITED_LOST_FOUND_OFFICE;
      } else if (depositedWithOffice !== undefined) {
        dataToUpdate.depositedWithOffice = depositedWithOffice;
        if (depositedWithOffice && report.custodyStatus === CustodyStatus.WITH_FINDER) {
          dataToUpdate.custodyStatus = CustodyStatus.DEPOSITED_SECURITY_DESK;
        } else if (!depositedWithOffice && report.custodyStatus !== CustodyStatus.RETURNED_TO_OWNER) {
          dataToUpdate.custodyStatus = CustodyStatus.WITH_FINDER;
        }
      }
      if (officeLocationNotes !== undefined) {
        dataToUpdate.officeLocationNotes = officeLocationNotes || null;
      }
      if (isArchived !== undefined) dataToUpdate.isArchived = isArchived;

      const updatedItem = await tx.item.update({
        where: { id: reportId },
        data: dataToUpdate,
      });

      if (isArchived !== undefined && isCollegeAdminFor(user, report.collegeId)) {
        await tx.moderationAction.create({
          data: {
            actorId: user.id,
            collegeId: report.collegeId,
            targetType: 'ITEM',
            targetId: reportId,
            action: isArchived ? 'HIDE' : 'RESTORE',
            reason:
              moderationReason ||
              (isArchived ? 'Hidden by campus moderation' : 'Restored by campus moderation'),
            metadata: JSON.stringify({ reportNumber: report.reportNumber }),
          },
        });
      }

      await tx.auditLog.create({
        data: {
          action: isModerationMutation ? 'REPORT_STATUS_CHANGED' : 'ITEM_CUSTODY_UPDATED',
          actorId: user.id,
          collegeId: report.collegeId,
          resourceType: 'Item',
          resourceId: reportId,
          metadata: JSON.stringify({
            reportNumber: report.reportNumber,
            previousStatus: report.status,
            newStatus: status || report.status,
            previousCustody: report.custodyStatus,
            newCustody: dataToUpdate.custodyStatus || report.custodyStatus,
            isArchived,
          }),
        },
      });

      return updatedItem;
    });

    return NextResponse.json({
      success: true,
      message: isModerationMutation
        ? 'Report updated successfully.'
        : 'Physical custody details updated.',
      report: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
