import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  getVerifiedCollegeIds,
  errorResponse,
} from '@/lib/auth/tenant';
import { ItemReportType, ItemStatus, ClaimStatus, UserRole } from '@prisma/client';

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
            { error: 'Access denied: Cross-institution statistics are prohibited.' },
            { status: 403 }
          );
        }
        scopedCollegeId = requestedCollegeId;
      } else {
        scopedCollegeId = verifiedColleges[0];
      }
    }

    const baseWhere = {
      isArchived: false,
      ...(scopedCollegeId ? { collegeId: scopedCollegeId } : {}),
    };

    const [
      lostCount,
      foundCount,
      returnedCount,
      matchesCount,
      myReportsCount,
      myPendingClaimsCount,
    ] = await Promise.all([
      prisma.item.count({
        where: {
          ...baseWhere,
          type: ItemReportType.LOST,
          status: { in: [ItemStatus.OPEN, ItemStatus.POTENTIAL_MATCH] },
        },
      }),
      prisma.item.count({
        where: {
          ...baseWhere,
          type: ItemReportType.FOUND,
          status: { in: [ItemStatus.OPEN, ItemStatus.POTENTIAL_MATCH] },
        },
      }),
      prisma.item.count({
        where: {
          ...baseWhere,
          status: ItemStatus.RETURNED,
        },
      }),
      prisma.match.count({
        where: {
          status: { not: 'DISMISSED' },
          ...(scopedCollegeId ? { lostItem: { collegeId: scopedCollegeId, isArchived: false } } : {}),
        },
      }),
      prisma.item.count({
        where: { reporterId: user.id, isArchived: false },
      }),
      prisma.claim.count({
        where: {
          claimantId: user.id,
          status: { in: [ClaimStatus.PENDING, ClaimStatus.UNDER_REVIEW, ClaimStatus.HANDOVER_PENDING] },
        },
      }),
    ]);

    return NextResponse.json({
      stats: {
        lostCount,
        foundCount,
        returnedCount,
        matchesCount,
        myReportsCount,
        myPendingClaimsCount,
      },
      collegeId: scopedCollegeId || null,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
