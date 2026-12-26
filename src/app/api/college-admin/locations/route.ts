import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requireStrictCollegeAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createLocationSchema = z.object({
  campusId: z.string().min(1, 'Campus ID is required'),
  name: z.string().trim().min(2, 'Location name is required').max(120),
  building: z.string().trim().min(1, 'Building name is required').max(120),
  floorLabel: z.string().trim().max(60).optional().nullable(),
  locationType: z.string().trim().max(50).default('academic_building'),
  hasDesk: z.boolean().default(false),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const body = await req.json().catch(() => null);
    const parsed = createLocationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Validation failed', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { campusId, name, building, floorLabel, locationType, hasDesk } = parsed.data;

    const campus = await prisma.campus.findUnique({ where: { id: campusId } });
    if (!campus) {
      return NextResponse.json({ error: 'Campus not found' }, { status: 404 });
    }

    // M-1 FIX: Strict COLLEGE_ADMIN / PLATFORM_ADMIN only
    requireStrictCollegeAdmin(user, campus.collegeId);

    const location = await prisma.$transaction(async (tx) => {
      const newLoc = await tx.campusLocation.create({
        data: {
          campusId,
          name,
          building,
          floorLabel: floorLabel || null,
          locationType,
          hasDesk,
          active: true,
        },
      });

      await tx.auditLog.create({
        data: {
          action: 'LOCATION_CREATED',
          actorId: user.id,
          collegeId: campus.collegeId,
          resourceType: 'CampusLocation',
          resourceId: newLoc.id,
          metadata: JSON.stringify({ name, building, locationType, hasDesk, campusName: campus.name }),
        },
      });

      return newLoc;
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Location created successfully',
        location,
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
