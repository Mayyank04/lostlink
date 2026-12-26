import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { ItemReportType, ItemStatus, ClaimStatus, UserStatus, CollegeStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);

    const [
      totalColleges,
      activeColleges,
      pendingColleges,
      pendingApplications,
      registeredStudents,
      totalUsers,
      verifiedStudents,
      lostReports,
      foundReports,
      activeMatches,
      pendingClaims,
      disputedClaims,
      totalClaims,
      returnedItems,
      suspendedAccounts,
      totalWorkers,
      activeWorkers,
      pendingMessageReports,
      recentAuditLogs,
      collegesList,
      categoryRows,
    ] = await Promise.all([
      prisma.college.count({ where: { isArchived: false } }),
      prisma.college.count({ where: { status: CollegeStatus.ACTIVE, isArchived: false } }),
      prisma.college.count({ where: { status: CollegeStatus.PENDING, isArchived: false } }),
      prisma.collegeApplication.count({ where: { status: 'PENDING' } }),
      prisma.user.count({ where: { role: 'STUDENT' } }),
      prisma.user.count(),
      prisma.collegeMembership.count({ where: { status: 'VERIFIED' } }),
      prisma.item.count({ where: { type: ItemReportType.LOST, isArchived: false } }),
      prisma.item.count({ where: { type: ItemReportType.FOUND, isArchived: false } }),
      prisma.match.count(),
      prisma.claim.count({
        where: { status: { in: [ClaimStatus.PENDING, ClaimStatus.UNDER_REVIEW] } },
      }),
      prisma.claim.count({
        where: { status: ClaimStatus.DISPUTED },
      }),
      prisma.claim.count(),
      prisma.item.count({ where: { status: ItemStatus.RETURNED } }),
      prisma.user.count({ where: { status: UserStatus.SUSPENDED } }),
      prisma.campusWorkerKey.count(),
      prisma.campusWorkerKey.count({ where: { status: 'ACTIVE' } }),
      prisma.messageReport.count({ where: { status: 'PENDING' } }),
      prisma.auditLog.findMany({
        take: 10,
        orderBy: { timestamp: 'desc' },
        include: {
          actor: { select: { id: true, name: true, email: true, role: true } },
          college: { select: { id: true, name: true, slug: true } },
        },
      }),
      prisma.college.findMany({
        where: { isArchived: false },
        orderBy: { createdAt: 'asc' },
        take: 25,
        select: {
          id: true,
          name: true,
          slug: true,
          status: true,
          domainVerificationStatus: true,
          _count: {
            select: {
              memberships: true,
              items: true,
              campuses: true,
            },
          },
        },
      }),
      prisma.item.groupBy({
        by: ['category'],
        where: { isArchived: false },
        _count: { _all: true },
        orderBy: { _count: { category: 'desc' } },
        take: 8,
      }),
    ]);

    const [queueMetrics, returnedByCollege] = await Promise.all([
      prisma.matchingJob.groupBy({
        by: ['status'],
        _count: { _all: true },
      }),
      prisma.item.groupBy({
        by: ['collegeId'],
        where: { status: ItemStatus.RETURNED },
        _count: { _all: true },
      }),
    ]);

    const returnedMap = new Map(returnedByCollege.map((r) => [r.collegeId, r._count._all]));

    const queueCounts = {
      QUEUED: 0,
      LEASED: 0,
      COMPLETED: 0,
      FAILED: 0,
    };
    for (const q of queueMetrics) {
      if (q.status in queueCounts) {
        queueCounts[q.status as keyof typeof queueCounts] = q._count._all;
      }
    }

    const totalReports = lostReports + foundReports;
    const recoveryRate = totalReports > 0 ? Math.round((returnedItems / totalReports) * 100) : 0;

    const summary = {
      totalColleges,
      activeColleges,
      pendingColleges,
      pendingApplications,
      registeredStudents,
      totalUsers,
      verifiedStudents,
      lostReports,
      foundReports,
      totalReports,
      activeMatches,
      totalMatches: activeMatches,
      pendingClaims,
      disputedClaims,
      totalClaims,
      returnedItems,
      recoveryRate,
      suspendedAccounts,
      totalWorkers,
      activeWorkers,
      pendingMessageReports,
    };

    return NextResponse.json({
      success: true,
      summary,
      stats: summary,
      queue: queueCounts,
      recentActivity: recentAuditLogs,
      recentAuditLogs,
      collegesBreakdown: collegesList.map((c) => {
        const returned = returnedMap.get(c.id) || 0;
        const rate = c._count.items > 0 ? Math.round((returned / c._count.items) * 100) : 0;
        return {
          id: c.id,
          name: c.name,
          slug: c.slug,
          status: c.status,
          domainVerificationStatus: c.domainVerificationStatus,
          campuses: c._count.campuses,
          members: c._count.memberships,
          reports: c._count.items,
          returned,
          recoveryRate: rate,
        };
      }),
      categoryBreakdown: categoryRows.map((c) => ({
        category: c.category,
        count: c._count._all,
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
