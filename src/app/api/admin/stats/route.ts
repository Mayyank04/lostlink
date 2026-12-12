import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  resolveAuthorizedAdminCollegeId,
  errorResponse,
} from '@/lib/auth/tenant';
import { ItemReportType, ItemStatus, MembershipStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const requestedCollegeId = searchParams.get('collegeId');
    const collegeId = resolveAuthorizedAdminCollegeId(user, requestedCollegeId);

    const whereCollege = collegeId ? { collegeId } : {};

    const [
      lostCount,
      foundCount,
      returnedCount,
      pendingClaimsCount,
      membersCount,
      matchesCount,
    ] = await Promise.all([
      prisma.item.count({
        where: { ...whereCollege, type: ItemReportType.LOST, isArchived: false },
      }),
      prisma.item.count({
        where: { ...whereCollege, type: ItemReportType.FOUND, isArchived: false },
      }),
      prisma.item.count({
        where: { ...whereCollege, status: ItemStatus.RETURNED, isArchived: false },
      }),
      prisma.claim.count({
        where: {
          status: 'PENDING',
          ...(collegeId ? { item: { collegeId } } : {}),
        },
      }),
      prisma.collegeMembership.count({
        where: { ...whereCollege, status: MembershipStatus.VERIFIED },
      }),
      prisma.match.count({
        where: {
          status: { not: 'DISMISSED' },
          ...(collegeId ? { lostItem: { collegeId } } : {}),
        },
      }),
    ]);

    const recoveryRate = foundCount > 0 ? Math.round((returnedCount / foundCount) * 100) : 0;

    return NextResponse.json({
      analytics: {
        collegeId: collegeId || 'all',
        totalLostReports: lostCount,
        totalFoundReports: foundCount,
        activeMatchesCount: matchesCount,
        pendingClaimsCount,
        successfulReturnsCount: returnedCount,
        verifiedMembersCount: membersCount,
        recoveryRatePercent: recoveryRate,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
