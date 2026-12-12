import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  getVerifiedCollegeIds,
  errorResponse,
} from '@/lib/auth/tenant';
import { UserRole } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const requestedCollegeId = searchParams.get('collegeId');

    let scopedCollegeId: string | undefined;

    if (user.role === UserRole.PLATFORM_ADMIN) {
      if (requestedCollegeId && requestedCollegeId !== 'all') {
        scopedCollegeId = requestedCollegeId;
      }
    } else {
      const verifiedColleges = getVerifiedCollegeIds(user);
      if (verifiedColleges.length === 0) {
        return NextResponse.json(
          { error: 'Active verified college membership is required.' },
          { status: 403 }
        );
      }

      if (requestedCollegeId && requestedCollegeId !== 'all') {
        if (!verifiedColleges.includes(requestedCollegeId)) {
          return NextResponse.json(
            { error: 'Access denied: Cross-institution activity access is prohibited.' },
            { status: 403 }
          );
        }
        scopedCollegeId = requestedCollegeId;
      } else {
        scopedCollegeId = verifiedColleges[0];
      }
    }

    const [recentItems, matches] = await Promise.all([
      prisma.item.findMany({
        where: {
          isArchived: false,
          ...(scopedCollegeId ? { collegeId: scopedCollegeId } : {}),
        },
        include: {
          college: { select: { id: true, name: true } },
          campus: { select: { id: true, name: true } },
          images: { where: { visibility: 'PUBLIC' }, take: 1, select: { url: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 6,
      }),
      prisma.match.findMany({
        where: {
          status: { not: 'DISMISSED' },
          OR: [
            { lostItem: { reporterId: user.id, isArchived: false } },
            { foundItem: { reporterId: user.id, isArchived: false } },
          ],
        },
        include: {
          lostItem: {
            select: {
              id: true,
              name: true,
              category: true,
              images: { where: { visibility: 'PUBLIC' }, take: 1, select: { url: true } },
            },
          },
          foundItem: {
            select: {
              id: true,
              name: true,
              category: true,
              images: { where: { visibility: 'PUBLIC' }, take: 1, select: { url: true } },
            },
          },
        },
        orderBy: { score: 'desc' },
        take: 4,
      }),
    ]);

    return NextResponse.json({
      recentItems: recentItems.map((item) => ({
        id: item.id,
        reportNumber: item.reportNumber,
        title: item.name,
        type: item.type,
        category: item.category,
        locationDescription: item.locationBuilding,
        status: item.status,
        dateIncident: item.occurredAt.toISOString(),
        collegeName: item.college.name,
        campusName: item.campus?.name || null,
        imageUrl: item.images[0]?.url || null,
        createdAt: item.createdAt.toISOString(),
      })),
      suggestedMatches: matches.map((m) => {
        let parsedBreakdown: Record<string, any> = {};
        try {
          parsedBreakdown = JSON.parse(m.explanation);
        } catch {
          parsedBreakdown = {};
        }

        return {
          id: m.id,
          score: m.score,
          confidence: parsedBreakdown?.confidenceTier || (m.score >= 80 ? 'strong' : 'possible'),
          lostItem: {
            id: m.lostItem.id,
            title: m.lostItem.name,
            category: m.lostItem.category,
            imageUrl: m.lostItem.images[0]?.url || null,
          },
          foundItem: {
            id: m.foundItem.id,
            title: m.foundItem.name,
            category: m.foundItem.category,
            imageUrl: m.foundItem.images[0]?.url || null,
          },
          breakdown: parsedBreakdown?.breakdown || {},
          matchingAttrs: parsedBreakdown?.matchingAttributes || [],
        };
      }),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
