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
      totalClaims,
      returnedItems,
      suspendedAccounts,
      totalWorkers,
      activeWorkers,
      recentAuditLogs,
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
      prisma.claim.count(),
      prisma.item.count({ where: { status: ItemStatus.RETURNED } }),
      prisma.user.count({ where: { status: UserStatus.SUSPENDED } }),
      prisma.campusWorkerKey.count(),
      prisma.campusWorkerKey.count({ where: { status: 'ACTIVE' } }),
      prisma.auditLog.findMany({
        take: 10,
        orderBy: { timestamp: 'desc' },
        include: {
          actor: { select: { id: true, name: true, email: true, role: true } },
          college: { select: { id: true, name: true, slug: true } },
        },
      }),
    ]);

    const queueMetrics = await prisma.matchingJob.groupBy({
      by: ['status'],
      _count: { _all: true },
    });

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
      totalClaims,
      returnedItems,
      recoveryRate,
      suspendedAccounts,
      totalWorkers,
      activeWorkers,
    };

    return NextResponse.json({
      success: true,
      summary,
      stats: summary,
      queue: queueCounts,
      recentActivity: recentAuditLogs,
      recentAuditLogs,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
