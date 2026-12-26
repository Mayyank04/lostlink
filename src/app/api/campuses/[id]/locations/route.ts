import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { CollegeStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const rateLimited = await enforceRateLimit(
      `campus-locations:${getClientIp(req)}`,
      60,
      60 * 1000,
      { failClosed: false }
    );
    if (rateLimited) return rateLimited;

    const { id } = await params;

    const campus = await prisma.campus.findFirst({
      where: {
        id,
        status: 'ACTIVE',
        college: { status: CollegeStatus.ACTIVE, isArchived: false },
      },
      select: { id: true },
    });

    if (!campus) {
      return NextResponse.json({ error: 'Campus not found' }, { status: 404 });
    }

    const locations = await prisma.campusLocation.findMany({
      where: {
        campusId: id,
        active: true,
      },
      select: {
        id: true,
        name: true,
        building: true,
        floorLabel: true,
        locationType: true,
        hasDesk: true,
      },
      orderBy: [{ building: 'asc' }, { name: 'asc' }],
    });

    return NextResponse.json({ locations });
  } catch (error) {
    console.error('Error fetching campus locations:', error);
    return NextResponse.json({ error: 'Failed to retrieve locations' }, { status: 500 });
  }
}
