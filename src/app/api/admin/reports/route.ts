import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  resolveAuthorizedAdminCollegeId,
  errorResponse,
} from '@/lib/auth/tenant';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const requestedCollegeId = searchParams.get('collegeId');
    const collegeId = resolveAuthorizedAdminCollegeId(user, requestedCollegeId);

    const items = await prisma.item.findMany({
      where: {
        ...(collegeId ? { collegeId } : {}),
      },
      include: {
        reporter: { select: { id: true, name: true, email: true } },
        college: { select: { id: true, name: true } },
        campus: { select: { id: true, name: true } },
        images: { where: { visibility: 'PUBLIC' }, take: 3 },
        _count: { select: { claims: true } },
        privateEvidence: { select: { id: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return NextResponse.json({
      reports: items.map((item) => ({
        id: item.id,
        reportNumber: item.reportNumber,
        title: item.name,
        type: item.type,
        category: item.category,
        brand: item.brand,
        color: item.color,
        description: item.description,
        dateIncident: item.occurredAt.toISOString(),
        locationDescription: item.locationBuilding,
        status: item.status,
        depositedWithOffice: item.depositedWithOffice,
        collegeId: item.collegeId,
        collegeName: item.college.name,
        campusName: item.campus?.name || null,
        reporterId: item.reporterId,
        reporterName: item.reporter.name,
        reporterEmail: item.reporter.email,
        images: item.images.map((img) => img.url),
        claimsCount: item._count.claims,
        hasEvidence: Boolean(item.privateEvidence),
        createdAt: item.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
