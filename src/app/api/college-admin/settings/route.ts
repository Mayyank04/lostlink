import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  resolveAuthorizedAdminCollegeId,
  resolveAuthorizedStrictCollegeId,
  errorResponse,
  AuthError,
} from '@/lib/auth/tenant';
import { safeOptionalHttpUrlSchema } from '@/lib/validation/url';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updateCollegeSettingsSchema = z.object({
  collegeId: z.string().optional(),
  contactEmail: z.string().trim().email('Valid contact email required').optional().or(z.literal('')),
  contactPhone: z.string().trim().max(40).optional().nullable(),
  address: z.string().trim().max(250).optional().nullable(),
  website: safeOptionalHttpUrlSchema,
  primaryCampusId: z.string().optional(),
  lostFoundDeskRoom: z.string().trim().max(160).optional(),
  operatingHours: z.string().trim().max(160).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);

    let collegeId = resolveAuthorizedAdminCollegeId(user, searchParams.get('collegeId'));
    if (!collegeId) {
      const firstCollege = await prisma.college.findFirst({
        where: { isArchived: false },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (!firstCollege) throw new AuthError('No college found', 404);
      collegeId = firstCollege.id;
    }

    const college = await prisma.college.findUnique({
      where: { id: collegeId },
      select: {
        id: true,
        name: true,
        slug: true,
        contactEmail: true,
        contactPhone: true,
        address: true,
        website: true,
        emailDomains: true,
        domainVerificationStatus: true,
        campuses: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            name: true,
            code: true,
            lostFoundDeskRoom: true,
            operatingHours: true,
            contactEmail: true,
          },
        },
      },
    });

    if (!college) {
      return NextResponse.json({ error: 'College not found' }, { status: 404 });
    }

    return NextResponse.json({ success: true, settings: college });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const body = await req.json().catch(() => null);
    const parsed = updateCollegeSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Validation failed' },
        { status: 400 }
      );
    }

    const data = parsed.data;
    // M-1 FIX: Strict COLLEGE_ADMIN / PLATFORM_ADMIN only (rejects COLLEGE_MODERATOR & CAMPUS_SECURITY)
    const collegeId = resolveAuthorizedStrictCollegeId(user, data.collegeId);
    if (!collegeId) {
      throw new AuthError('collegeId is required.', 400);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const col = await tx.college.update({
        where: { id: collegeId },
        data: {
          contactEmail: data.contactEmail !== undefined ? data.contactEmail || null : undefined,
          contactPhone: data.contactPhone !== undefined ? data.contactPhone || null : undefined,
          address: data.address !== undefined ? data.address || null : undefined,
          website: data.website !== undefined ? data.website || null : undefined,
        },
        select: {
          id: true,
          name: true,
          slug: true,
          contactEmail: true,
          contactPhone: true,
          address: true,
          website: true,
        },
      });

      if (
        data.primaryCampusId &&
        (data.lostFoundDeskRoom !== undefined || data.operatingHours !== undefined)
      ) {
        await tx.campus.updateMany({
          where: { id: data.primaryCampusId, collegeId },
          data: {
            ...(data.lostFoundDeskRoom !== undefined
              ? { lostFoundDeskRoom: data.lostFoundDeskRoom }
              : {}),
            ...(data.operatingHours !== undefined ? { operatingHours: data.operatingHours } : {}),
          },
        });
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId,
          action: 'COLLEGE_SETTINGS_UPDATED',
          resourceType: 'College',
          resourceId: collegeId,
          metadata: JSON.stringify({
            updatedFields: Object.keys(data).filter((k) => k !== 'collegeId'),
          }),
        },
      });

      return col;
    });

    return NextResponse.json({
      success: true,
      message: 'Institution settings saved.',
      settings: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
