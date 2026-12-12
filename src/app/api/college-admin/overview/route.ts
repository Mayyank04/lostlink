import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  resolveAuthorizedAdminCollegeId,
  errorResponse,
  AuthError,
} from '@/lib/auth/tenant';
import { ItemReportType, ItemStatus, ClaimStatus, MembershipStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const requestedCollegeId = searchParams.get('collegeId');

    let collegeId = resolveAuthorizedAdminCollegeId(user, requestedCollegeId);
    if (!collegeId) {
      // Platform admin without explicit collegeId -> default to first active college
      const firstCollege = await prisma.college.findFirst({
        where: { isArchived: false },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (!firstCollege) {
        throw new AuthError('No college institution found to display.', 404);
      }
      collegeId = firstCollege.id;
    }

    const college = await prisma.college.findUnique({
      where: { id: collegeId },
      include: {
        campuses: {
          include: {
            locations: true,
          },
        },
      },
    });

    if (!college) {
      return NextResponse.json({ error: 'College not found' }, { status: 404 });
    }

    const [
      totalStudents,
      verifiedStudents,
      pendingStudents,
      lostItems,
      foundItems,
      returnedItems,
      pendingClaims,
      underReviewClaims,
      approvedClaims,
      reportedMessagesCount,
      recentItems,
      recentClaims,
    ] = await Promise.all([
      prisma.collegeMembership.count({ where: { collegeId } }),
      prisma.collegeMembership.count({ where: { collegeId, status: MembershipStatus.VERIFIED } }),
      prisma.collegeMembership.count({ where: { collegeId, status: MembershipStatus.PENDING } }),
      prisma.item.count({ where: { collegeId, type: ItemReportType.LOST, isArchived: false } }),
      prisma.item.count({ where: { collegeId, type: ItemReportType.FOUND, isArchived: false } }),
      prisma.item.count({ where: { collegeId, status: ItemStatus.RETURNED } }),
      prisma.claim.count({
        where: { status: ClaimStatus.PENDING, item: { collegeId } },
      }),
      prisma.claim.count({
        where: { status: ClaimStatus.UNDER_REVIEW, item: { collegeId } },
      }),
      prisma.claim.count({
        where: { status: ClaimStatus.APPROVED, item: { collegeId } },
      }),
      prisma.messageReport.count({
        where: {
          status: 'OPEN',
          message: { conversation: { collegeId } },
        },
      }),
      prisma.item.findMany({
        where: { collegeId },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          reporter: { select: { id: true, name: true, email: true } },
          campus: { select: { name: true } },
          location: { select: { name: true } },
        },
      }),
      prisma.claim.findMany({
        where: { item: { collegeId } },
        orderBy: { createdAt: 'desc' },
        take: 5,
        include: {
          claimant: { select: { id: true, name: true, email: true } },
          item: { select: { id: true, name: true, type: true, status: true } },
        },
      }),
    ]);

    const totalReports = lostItems + foundItems;
    const recoveryRate = totalReports > 0 ? Math.round((returnedItems / totalReports) * 100) : 0;

    return NextResponse.json({
      success: true,
      college: {
        id: college.id,
        name: college.name,
        slug: college.slug,
        status: college.status,
        city: college.city,
        state: college.state,
        contactEmail: college.contactEmail,
        contactPhone: college.contactPhone,
        address: college.address,
        website: college.website,
        emailDomains: college.emailDomains,
        logoUrl: college.logoUrl,
        campuses: college.campuses,
      },
      stats: {
        totalStudents,
        verifiedStudents,
        pendingStudents,
        lostItems,
        foundItems,
        returnedItems,
        pendingClaims,
        underReviewClaims,
        approvedClaims,
        reportedMessagesCount,
        recoveryRate,
      },
      recentItems,
      recentClaims,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
