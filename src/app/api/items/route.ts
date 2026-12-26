import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  requireAuth,
  getVerifiedCollegeIds,
  errorResponse,
} from '@/lib/auth/tenant';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { assertNotInMaintenanceMode } from '@/lib/config/platformSettings';
import {
  itemService,
  extractTimeIncident,
  safeParseStringArray,
} from '@/server/services/item.service';
import { ItemSortOption } from '@/server/repositories/item.repository';
import { ItemReportType, UserRole } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_SORTS = new Set<ItemSortOption>(['newest', 'oldest', 'date_occurred', 'relevance']);

const createItemSchema = z.object({
  type: z.enum(['LOST', 'FOUND']),
  title: z.string().trim().min(2, 'Item title is required').max(160),
  category: z.string().trim().min(2, 'Category is required').max(64),
  brand: z.string().trim().max(80).optional().nullable(),
  color: z.string().trim().max(64).optional().nullable(),
  secondaryColor: z.string().trim().max(64).optional().nullable(),
  description: z.string().trim().min(5, 'Description must be at least 5 characters').max(2000),
  dateIncident: z.string().min(4, 'Incident date is required'),
  timeIncident: z.string().max(32).optional().nullable(),
  collegeId: z.string().min(1, 'College selection is required'),
  campusId: z.string().optional().nullable(),
  locationId: z.string().optional().nullable(),
  locationDescription: z.string().trim().min(2, 'Location details required').max(200),
  locationSpecifics: z.string().trim().max(200).optional().nullable(),
  isPublic: z.boolean().default(true),
  depositedWithOffice: z.boolean().default(false),
  custodyStatus: z
    .enum([
      'WITH_FINDER',
      'DEPOSITED_SECURITY_DESK',
      'DEPOSITED_LOST_FOUND_OFFICE',
      'RETURNED_TO_OWNER',
    ])
    .optional(),
  officeLocationNotes: z.string().trim().max(300).optional().nullable(),
  finderQuestions: z.array(z.string().trim().min(3).max(240)).max(3).optional(),
  idempotencyKey: z.string().trim().max(128).optional().nullable(),
  images: z
    .array(
      z.object({
        url: z.string().min(1).max(1024),
        objectKey: z.string().max(512).optional(),
        isPrimary: z.boolean().default(false),
      })
    )
    .max(6)
    .optional(),
  privateEvidence: z
    .array(
      z.object({
        evidenceType: z.string().trim().min(1).max(80),
        description: z.string().trim().max(1000).optional().nullable(),
        fileUrl: z.string().max(1024).optional().nullable(),
      })
    )
    .max(6)
    .optional(),
});

/**
 * GET /api/items - Authenticated, tenant-isolated search and browse of campus reports.
 * Never exposes student reports publicly, across institutions, or with private ownership evidence.
 */
export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);

    const type = searchParams.get('type') as ItemReportType | null;
    const requestedCollegeId = searchParams.get('collegeId');
    const campusId = searchParams.get('campusId');
    const locationId = searchParams.get('locationId');
    const category = searchParams.get('category');
    const color = searchParams.get('color');
    const custodyStatus = searchParams.get('custodyStatus');
    const depositedWithOffice =
      searchParams.get('depositedWithOffice') === 'true' ||
      searchParams.get('officeOnly') === 'true';
    const dateFrom = searchParams.get('dateFrom');
    const dateTo = searchParams.get('dateTo');
    const statusParam = searchParams.get('status');
    const search = searchParams.get('search') || searchParams.get('q');
    const rawSort = searchParams.get('sort') as ItemSortOption | null;
    const sortParam: ItemSortOption = rawSort && VALID_SORTS.has(rawSort) ? rawSort : 'newest';
    const cursor = searchParams.get('cursor') || undefined;

    const rawPage = parseInt(searchParams.get('page') || '1', 10);
    const rawLimit = parseInt(searchParams.get('limit') || '20', 10);
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
    const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, rawLimit)) : 20;
    const skip = (page - 1) * limit;

    let scopedCollegeId: string | undefined;
    let scopedCollegeIds: string[] | undefined;

    if (user.role === UserRole.PLATFORM_ADMIN) {
      if (requestedCollegeId && requestedCollegeId !== 'all') {
        scopedCollegeId = requestedCollegeId;
      }
    } else {
      const verifiedCollegeIds = getVerifiedCollegeIds(user);
      if (verifiedCollegeIds.length === 0) {
        return NextResponse.json(
          { error: 'Active verified college membership is required to browse campus reports.' },
          { status: 403 }
        );
      }

      if (requestedCollegeId && requestedCollegeId !== 'all') {
        if (!verifiedCollegeIds.includes(requestedCollegeId)) {
          return NextResponse.json(
            { error: 'Access denied: Cross-institution item browsing is prohibited.' },
            { status: 403 }
          );
        }
        scopedCollegeId = requestedCollegeId;
      } else {
        scopedCollegeIds = verifiedCollegeIds;
      }
    }

    const { items, total } = await itemService.getItems({
      type: type || undefined,
      collegeId: scopedCollegeId,
      collegeIds: scopedCollegeIds,
      campusId: campusId || undefined,
      locationId: locationId || undefined,
      category: category || undefined,
      color: color || undefined,
      custodyStatus: custodyStatus || undefined,
      depositedWithOffice: depositedWithOffice || undefined,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      status: statusParam || undefined,
      search: search || undefined,
      sort: sortParam,
      skip,
      limit,
      cursor,
    });

    const formatted = items.map((item) => ({
      id: item.id,
      reportNumber: item.reportNumber,
      type: item.type,
      title: item.name,
      category: item.category,
      brand: item.brand,
      color: item.color,
      secondaryColor: item.secondaryColor,
      description: item.description,
      dateIncident: item.occurredAt.toISOString(),
      timeIncident: extractTimeIncident(item.occurredAt),
      locationId: item.locationId,
      locationName: item.location?.name || null,
      locationDescription: item.locationBuilding,
      locationSpecifics: item.locationSpecifics,
      status: item.status,
      custodyStatus: item.custodyStatus,
      depositedWithOffice: item.depositedWithOffice,
      officeLocationNotes: item.officeLocationNotes,
      collegeId: item.collegeId,
      collegeName: item.college.name,
      campusId: item.campusId,
      campusName: item.campus?.name || null,
      reporterId: item.reporterId,
      reporterName: item.reporter.name,
      primaryImage: item.images[0]?.url || null,
      images: item.images.map((img) => img.url),
      claimsCount: item._count.claims,
      matchesCount: item._count.lostMatches + item._count.foundMatches,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString(),
    }));

    const nextCursor = items.length === limit ? items[items.length - 1]?.id : null;

    return NextResponse.json({
      items: formatted,
      nextCursor,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * POST /api/items - Create a new Lost or Found item report
 */
export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    await assertNotInMaintenanceMode(user);
    const ip = getClientIp(req);

    const rate = await checkDistributedRateLimit(`create-item:${user.id}:${ip}`, 15, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Report submission temporarily unavailable. Please try again shortly.'
            : 'Too many report submissions. Please wait a few minutes before submitting again.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = createItemSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Invalid item data' },
        { status: 400 }
      );
    }

    const createdItem = await itemService.createReport(user, result.data);

    return NextResponse.json(
      {
        message: 'Item report submitted successfully',
        item: {
          id: createdItem.id,
          reportNumber: createdItem.reportNumber,
          type: createdItem.type,
          title: createdItem.name,
          category: createdItem.category,
          brand: createdItem.brand,
          color: createdItem.color,
          secondaryColor: createdItem.secondaryColor,
          description: createdItem.description,
          dateIncident: createdItem.occurredAt.toISOString(),
          timeIncident: extractTimeIncident(createdItem.occurredAt),
          collegeId: createdItem.collegeId,
          campusId: createdItem.campusId,
          locationId: createdItem.locationId,
          locationDescription: createdItem.locationBuilding,
          locationSpecifics: createdItem.locationSpecifics,
          status: createdItem.status,
          custodyStatus: createdItem.custodyStatus,
          depositedWithOffice: createdItem.depositedWithOffice,
          officeLocationNotes: createdItem.officeLocationNotes,
          finderQuestions: safeParseStringArray(createdItem.finderQuestions),
          reporterId: createdItem.reporterId,
          createdAt: createdItem.createdAt.toISOString(),
          updatedAt: createdItem.updatedAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
