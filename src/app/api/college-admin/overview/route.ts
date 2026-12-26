import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  resolveAuthorizedCustodyCollegeId,
  getHighestInstitutionalRoleFor,
  errorResponse,
  AuthError,
} from '@/lib/auth/tenant';
import { getFreeTierQuotas } from '@/lib/config/institution';
import {
  ItemReportType,
  ItemStatus,
  ClaimStatus,
  CustodyStatus,
  MembershipStatus,
  UserRole,
} from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const requestedCollegeId = searchParams.get('collegeId');

    // A-4 FIX: Allows CAMPUS_SECURITY alongside COLLEGE_MODERATOR, COLLEGE_ADMIN, and PLATFORM_ADMIN
    let collegeId = resolveAuthorizedCustodyCollegeId(user, requestedCollegeId);
    if (!collegeId) {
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

    const viewerRole =
      getHighestInstitutionalRoleFor(user, collegeId) || UserRole.CAMPUS_SECURITY;
    const isSecurityOnly = viewerRole === UserRole.CAMPUS_SECURITY;

    const college = await prisma.college.findUnique({
      where: { id: collegeId },
      include: {
        campuses: {
          orderBy: { name: 'asc' },
          include: {
            locations: { orderBy: { name: 'asc' } },
          },
        },
        domains: {
          orderBy: [{ isPrimary: 'desc' }, { domain: 'asc' }],
        },
      },
    });

    if (!college) {
      return NextResponse.json({ error: 'College not found' }, { status: 404 });
    }

    const now = new Date();
    const dayAgo = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [
      totalStudents,
      verifiedStudents,
      pendingStudents,
      lostItems,
      foundItems,
      returnedItems,
      depositedOfficeItems,
      pendingClaims,
      underReviewClaims,
      approvedClaims,
      handoverPendingClaims,
      disputedClaims,
      totalMatches,
      totalClaims,
      reportedMessagesCount,
      flaggedItemsCount,
      storageAgg,
      emailsLast24h,
      emailsLast30d,
      categoryRows,
      locationRows,
      custodyRows,
      recentItems,
      recentClaims,
    ] = await Promise.all([
      isSecurityOnly
        ? Promise.resolve(0)
        : prisma.collegeMembership.count({ where: { collegeId } }),
      isSecurityOnly
        ? Promise.resolve(0)
        : prisma.collegeMembership.count({
            where: { collegeId, status: MembershipStatus.VERIFIED },
          }),
      isSecurityOnly
        ? Promise.resolve(0)
        : prisma.collegeMembership.count({
            where: { collegeId, status: MembershipStatus.PENDING },
          }),
      prisma.item.count({
        where: { collegeId, type: ItemReportType.LOST, isArchived: false },
      }),
      prisma.item.count({
        where: { collegeId, type: ItemReportType.FOUND, isArchived: false },
      }),
      prisma.item.count({ where: { collegeId, status: ItemStatus.RETURNED } }),
      prisma.item.count({
        where: {
          collegeId,
          isArchived: false,
          status: { notIn: [ItemStatus.RETURNED, ItemStatus.CLOSED] },
          OR: [
            { depositedWithOffice: true },
            {
              custodyStatus: {
                in: [
                  CustodyStatus.DEPOSITED_SECURITY_DESK,
                  CustodyStatus.DEPOSITED_LOST_FOUND_OFFICE,
                ],
              },
            },
          ],
        },
      }),
      isSecurityOnly
        ? Promise.resolve(0)
        : prisma.claim.count({
            where: { status: ClaimStatus.PENDING, item: { collegeId } },
          }),
      isSecurityOnly
        ? Promise.resolve(0)
        : prisma.claim.count({
            where: { status: ClaimStatus.UNDER_REVIEW, item: { collegeId } },
          }),
      prisma.claim.count({
        where: { status: ClaimStatus.APPROVED, item: { collegeId } },
      }),
      prisma.claim.count({
        where: { status: ClaimStatus.HANDOVER_PENDING, item: { collegeId } },
      }),
      isSecurityOnly
        ? Promise.resolve(0)
        : prisma.claim.count({
            where: { status: ClaimStatus.DISPUTED, item: { collegeId } },
          }),
      isSecurityOnly
        ? Promise.resolve(0)
        : prisma.match.count({
            where: { collegeId, status: { not: 'DISMISSED' } },
          }),
      isSecurityOnly
        ? Promise.resolve(0)
        : prisma.claim.count({ where: { item: { collegeId } } }),
      isSecurityOnly
        ? Promise.resolve(0)
        : prisma.messageReport.count({
            where: {
              status: 'PENDING',
              OR: [
                { message: { conversation: { collegeId } } },
                { message: { conversation: { item: { collegeId } } } },
                { message: { conversation: { claim: { item: { collegeId } } } } },
              ],
            },
          }),
      isSecurityOnly
        ? Promise.resolve(0)
        : prisma.moderationAction.count({
            where: {
              collegeId,
              targetType: 'ITEM',
              action: 'FLAG',
              createdAt: { gte: monthAgo },
            },
          }),
      isSecurityOnly
        ? Promise.resolve({ _count: { _all: 0 }, _sum: { fileSize: 0 } })
        : prisma.storedFile.aggregate({
            where: { collegeId, status: { not: 'DELETED' } },
            _count: { _all: true },
            _sum: { fileSize: true },
          }),
      isSecurityOnly
        ? Promise.resolve(0)
        : prisma.verificationToken.count({
            where: { collegeId, createdAt: { gte: dayAgo } },
          }),
      isSecurityOnly
        ? Promise.resolve(0)
        : prisma.verificationToken.count({
            where: { collegeId, createdAt: { gte: monthAgo } },
          }),
      prisma.item.groupBy({
        by: ['category'],
        where: { collegeId, isArchived: false },
        _count: { _all: true },
        orderBy: { _count: { category: 'desc' } },
        take: 8,
      }),
      prisma.item.groupBy({
        by: ['locationBuilding'],
        where: { collegeId, isArchived: false },
        _count: { _all: true },
        orderBy: { _count: { locationBuilding: 'desc' } },
        take: 6,
      }),
      prisma.item.groupBy({
        by: ['custodyStatus'],
        where: { collegeId, type: ItemReportType.FOUND, isArchived: false },
        _count: { _all: true },
      }),
      prisma.item.findMany({
        where: { collegeId, isArchived: false },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          reportNumber: true,
          name: true,
          type: true,
          status: true,
          custodyStatus: true,
          locationBuilding: true,
          createdAt: true,
          campus: { select: { name: true } },
          location: { select: { name: true } },
        },
      }),
      prisma.claim.findMany({
        where: {
          item: { collegeId },
          ...(isSecurityOnly ? { status: ClaimStatus.HANDOVER_PENDING } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          id: true,
          referenceNumber: true,
          status: true,
          handoverLocation: true,
          createdAt: true,
          claimant: { select: { id: true, name: true } },
          item: { select: { id: true, name: true, reportNumber: true, type: true, status: true } },
        },
      }),
    ]);

    const totalReports = lostItems + foundItems;
    const recoveryRate = totalReports > 0 ? Math.round((returnedItems / totalReports) * 100) : 0;

    return NextResponse.json({
      success: true,
      viewerInstitutionalRole: viewerRole,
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
        domainVerificationStatus: college.domainVerificationStatus,
        verifiedDomainsCount: college.domains.filter((d) => d.verificationStatus === 'VERIFIED').length,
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
        depositedOfficeItems,
        pendingClaims,
        underReviewClaims,
        approvedClaims,
        handoverPendingClaims,
        disputedClaims,
        reportedMessagesCount,
        flaggedItemsCount,
        recoveryRate,
        storageFilesCount: storageAgg._count._all,
        storageUsedBytes: storageAgg._sum.fileSize || 0,
        emailEstimate24h: emailsLast24h,
        emailEstimate30d: emailsLast30d,
      },
      analytics: isSecurityOnly
        ? null
        : {
            funnel: [
              { stage: 'Active Reports', count: totalReports },
              { stage: 'Potential Matches', count: totalMatches },
              { stage: 'Claims Filed', count: totalClaims },
              { stage: 'Handover Ready', count: handoverPendingClaims },
              { stage: 'Returned to Owner', count: returnedItems },
            ],
            byCategory: categoryRows.map((c) => ({
              category: c.category,
              count: c._count._all,
            })),
            byCampusLocation: locationRows.map((l) => ({
              location: l.locationBuilding || 'Unspecified',
              count: l._count._all,
            })),
            custodyBreakdown: custodyRows.map((c) => ({
              custodyStatus: c.custodyStatus,
              count: c._count._all,
            })),
          },
      quotas: isSecurityOnly ? null : getFreeTierQuotas(),
      recentItems,
      recentClaims,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
