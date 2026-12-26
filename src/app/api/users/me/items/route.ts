import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { extractTimeIncident } from '@/server/services/item.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const rawLimit = parseInt(searchParams.get('limit') || '50', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 50;

    const items = await prisma.item.findMany({
      where: {
        reporterId: user.id,
        isArchived: false,
      },
      include: {
        college: { select: { id: true, name: true, slug: true } },
        campus: { select: { id: true, name: true } },
        location: { select: { id: true, name: true, building: true, floorLabel: true } },
        images: { where: { visibility: 'PUBLIC' }, take: 3, select: { url: true } },
        _count: {
          select: { claims: true, lostMatches: true, foundMatches: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    return NextResponse.json({
      items: items.map((item) => ({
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
        reporterName: user.name,
        primaryImage: item.images[0]?.url || null,
        images: item.images.map((img) => img.url),
        claimsCount: item._count.claims,
        matchesCount: item._count.lostMatches + item._count.foundMatches,
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt.toISOString(),
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
