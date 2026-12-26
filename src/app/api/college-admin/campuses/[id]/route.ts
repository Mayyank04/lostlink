import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requireStrictCollegeAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updateCampusSchema = z.object({
  name: z.string().trim().min(2, 'Campus name must be at least 2 characters').max(120).optional(),
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .transform((c) => c.toUpperCase().replace(/\s+/g, '-'))
    .optional(),
  addressLabel: z.string().trim().min(3).max(250).optional(),
  lostFoundDeskRoom: z.string().trim().min(2).max(160).optional(),
  operatingHours: z.string().trim().min(2).max(160).optional(),
  contactEmail: z.string().email().optional().or(z.literal('')),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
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

    const existing = await prisma.campus.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Campus not found' }, { status: 404 });
    }

    // M-1 FIX: Strict COLLEGE_ADMIN / PLATFORM_ADMIN only
    requireStrictCollegeAdmin(user, existing.collegeId);

    const body = await req.json().catch(() => null);
    const parsed = updateCampusSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Validation failed' },
        { status: 400 }
      );
    }

    const data = parsed.data;
    if (data.code && data.code !== existing.code) {
      const conflict = await prisma.campus.findUnique({
        where: { collegeId_code: { collegeId: existing.collegeId, code: data.code } },
      });
      if (conflict) {
        return NextResponse.json(
          { error: `Campus code "${data.code}" is already in use.` },
          { status: 409 }
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const camp = await tx.campus.update({
        where: { id },
        data: {
          name: data.name,
          code: data.code,
          addressLabel: data.addressLabel,
          lostFoundDeskRoom: data.lostFoundDeskRoom,
          operatingHours: data.operatingHours,
          contactEmail: data.contactEmail !== undefined ? data.contactEmail || existing.contactEmail : undefined,
          status: data.status,
        },
      });

      await tx.auditLog.create({
        data: {
          action: 'CAMPUS_UPDATED',
          actorId: user.id,
          collegeId: existing.collegeId,
          resourceType: 'Campus',
          resourceId: camp.id,
          metadata: JSON.stringify({ updatedFields: Object.keys(data) }),
        },
      });

      return camp;
    });

    return NextResponse.json({
      success: true,
      message: 'Campus details updated.',
      campus: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
