import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requireStrictCollegeAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updateLocationSchema = z.object({
  name: z.string().trim().min(2, 'Location name is required').max(120).optional(),
  building: z.string().trim().min(1, 'Building name is required').max(120).optional(),
  floorLabel: z.string().trim().max(60).optional().nullable(),
  locationType: z.string().trim().max(50).optional(),
  hasDesk: z.boolean().optional(),
  active: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const { id } = await params;

    const existing = await prisma.campusLocation.findUnique({
      where: { id },
      include: { campus: { select: { id: true, collegeId: true, name: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Campus location not found' }, { status: 404 });
    }

    requireStrictCollegeAdmin(user, existing.campus.collegeId);

    const body = await req.json().catch(() => null);
    const parsed = updateLocationSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Validation failed' },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const loc = await tx.campusLocation.update({
        where: { id },
        data: {
          name: parsed.data.name,
          building: parsed.data.building,
          floorLabel: parsed.data.floorLabel !== undefined ? parsed.data.floorLabel || null : undefined,
          locationType: parsed.data.locationType,
          hasDesk: parsed.data.hasDesk,
          active: parsed.data.active,
        },
      });

      await tx.auditLog.create({
        data: {
          action: 'LOCATION_UPDATED',
          actorId: user.id,
          collegeId: existing.campus.collegeId,
          resourceType: 'CampusLocation',
          resourceId: loc.id,
          metadata: JSON.stringify({
            campusName: existing.campus.name,
            updatedFields: Object.keys(parsed.data),
          }),
        },
      });

      return loc;
    });

    return NextResponse.json({
      success: true,
      message: 'Campus location updated.',
      location: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const { id } = await params;

    const existing = await prisma.campusLocation.findUnique({
      where: { id },
      include: {
        campus: { select: { id: true, collegeId: true, name: true } },
        _count: { select: { items: true } },
      },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Campus location not found' }, { status: 404 });
    }

    requireStrictCollegeAdmin(user, existing.campus.collegeId);

    const outcome = await prisma.$transaction(async (tx) => {
      if (existing._count.items > 0) {
        const deactivated = await tx.campusLocation.update({
          where: { id },
          data: { active: false },
        });
        await tx.auditLog.create({
          data: {
            action: 'LOCATION_DEACTIVATED',
            actorId: user.id,
            collegeId: existing.campus.collegeId,
            resourceType: 'CampusLocation',
            resourceId: id,
            metadata: JSON.stringify({
              name: existing.name,
              referencedItems: existing._count.items,
            }),
          },
        });
        return { mode: 'deactivated' as const, location: deactivated };
      }

      await tx.campusLocation.delete({ where: { id } });
      await tx.auditLog.create({
        data: {
          action: 'LOCATION_DELETED',
          actorId: user.id,
          collegeId: existing.campus.collegeId,
          resourceType: 'CampusLocation',
          resourceId: id,
          metadata: JSON.stringify({ name: existing.name, building: existing.building }),
        },
      });
      return { mode: 'deleted' as const, location: null };
    });

    return NextResponse.json({
      success: true,
      mode: outcome.mode,
      message:
        outcome.mode === 'deleted'
          ? `Location "${existing.name}" removed.`
          : `Location "${existing.name}" deactivated (historical reports preserved).`,
      location: outcome.location,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
