import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { CollegeStatus, ItemStatus, MembershipStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const rateLimited = await enforceRateLimit(`colleges-list:${getClientIp(req)}`, 60, 60 * 1000, {
      failClosed: false,
    });
    if (rateLimited) return rateLimited;

    const searchParams = new URL(req.url).searchParams;
    const rawLimit = parseInt(searchParams.get('limit') || '50', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 50;

    const colleges = await prisma.college.findMany({
      where: {
        status: CollegeStatus.ACTIVE,
        isArchived: false,
      },
      select: {
        id: true,
        name: true,
        shortName: true,
        slug: true,
        emailDomains: true,
        logoUrl: true,
        city: true,
        state: true,
        country: true,
        primaryColor: true,
        domainVerificationStatus: true,
        institutionType: true,
        website: true,
        campuses: {
          where: { status: 'ACTIVE' },
          select: {
            id: true,
            name: true,
            code: true,
            addressLabel: true,
            lostFoundDeskRoom: true,
            operatingHours: true,
            locations: {
              where: { active: true },
              select: { id: true, name: true, building: true, floorLabel: true, locationType: true, hasDesk: true },
            },
          },
        },
        _count: {
          select: {
            items: { where: { isArchived: false } },
            memberships: { where: { status: MembershipStatus.VERIFIED } },
          },
        },
      },
      orderBy: { name: 'asc' },
      take: limit,
    });

    const returnedCounts = await prisma.item.groupBy({
      by: ['collegeId'],
      where: {
        collegeId: { in: colleges.map((c) => c.id) },
        status: ItemStatus.RETURNED,
        isArchived: false,
      },
      _count: { id: true },
    });
    const returnedMap = new Map(returnedCounts.map((r) => [r.collegeId, r._count.id]));

    return NextResponse.json({
      colleges: colleges.map((c) => ({
        id: c.id,
        name: c.name,
        shortName: c.shortName,
        slug: c.slug,
        domain: c.emailDomains[0] || '',
        emailDomains: c.emailDomains,
        logoUrl: c.logoUrl,
        city: c.city,
        state: c.state,
        country: c.country,
        primaryColor: c.primaryColor,
        institutionType: c.institutionType,
        website: c.website,
        isVerified: c.domainVerificationStatus === 'VERIFIED',
        totalRecoveries: returnedMap.get(c.id) || 0,
        activeItems: c._count.items,
        activeMembers: c._count.memberships,
        campuses: c.campuses,
      })),
    });
  } catch (error) {
    console.error('Error fetching colleges:', error);
    return NextResponse.json({ error: 'Failed to retrieve colleges' }, { status: 500 });
  }
}
