import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { CollegeStatus, MembershipStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const college = await prisma.college.findFirst({
      where: {
        OR: [{ id }, { slug: id }],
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
        institutionType: true,
        website: true,
        domainVerificationStatus: true,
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
    });

    if (!college) {
      return NextResponse.json({ error: 'College not found' }, { status: 404 });
    }

    return NextResponse.json({ college });
  } catch (error) {
    console.error('Error retrieving college:', error);
    return NextResponse.json({ error: 'Failed to retrieve college' }, { status: 500 });
  }
}
