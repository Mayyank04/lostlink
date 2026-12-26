import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  resolveAuthorizedCustodyCollegeId,
  resolveAuthorizedStrictCollegeId,
  errorResponse,
  AuthError,
} from '@/lib/auth/tenant';
import { z } from 'zod';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const createCampusSchema = z.object({
  collegeId: z.string().optional(),
  name: z.string().trim().min(2, 'Campus name must be at least 2 characters').max(120),
  code: z
    .string()
    .trim()
    .min(2)
    .max(20)
    .transform((c) => c.toUpperCase().replace(/\s+/g, '-')),
  addressLabel: z.string().trim().min(3, 'Address label is required').max(250),
  lostFoundDeskRoom: z.string().trim().max(160).optional(),
  operatingHours: z.string().trim().max(160).optional(),
  contactEmail: z.string().email().optional().or(z.literal('')),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);

    // A-4 FIX: Campus custody staff can view campuses & desk locations
    let collegeId = resolveAuthorizedCustodyCollegeId(user, searchParams.get('collegeId'));
    if (!collegeId) {
      const firstCollege = await prisma.college.findFirst({
        where: { isArchived: false },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (!firstCollege) throw new AuthError('No college found', 404);
      collegeId = firstCollege.id;
    }

    const campuses = await prisma.campus.findMany({
      where: { collegeId },
      include: {
        locations: {
          orderBy: [{ active: 'desc' }, { name: 'asc' }],
          include: {
            _count: { select: { items: true } },
          },
        },
        _count: { select: { items: true } },
      },
      orderBy: { name: 'asc' },
    });

    return NextResponse.json({
      success: true,
      collegeId,
      campuses,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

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
    const parsed = createCampusSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Validation failed', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    // M-1 FIX: Strict COLLEGE_ADMIN / PLATFORM_ADMIN only
    const collegeId = resolveAuthorizedStrictCollegeId(user, parsed.data.collegeId);
    if (!collegeId) {
      throw new AuthError('collegeId is required for Platform Admin campus creation.', 400);
    }

    const existingCode = await prisma.campus.findUnique({
      where: {
        collegeId_code: {
          collegeId,
          code: parsed.data.code,
        },
      },
    });

    if (existingCode) {
      return NextResponse.json(
        { error: `Campus code "${parsed.data.code}" already exists for this college` },
        { status: 409 }
      );
    }

    const campus = await prisma.$transaction(async (tx) => {
      const newCampus = await tx.campus.create({
        data: {
          collegeId,
          name: parsed.data.name,
          code: parsed.data.code,
          addressLabel: parsed.data.addressLabel,
          lostFoundDeskRoom: parsed.data.lostFoundDeskRoom || 'Main Security / Desk',
          operatingHours: parsed.data.operatingHours || 'Mon - Fri: 8:00 AM - 6:00 PM',
          contactEmail: parsed.data.contactEmail || user.email,
        },
      });

      await tx.campusLocation.create({
        data: {
          campusId: newCampus.id,
          name: 'Main Desk / Office',
          building: 'Main Hall',
          locationType: 'security_desk',
          hasDesk: true,
        },
      });

      await tx.auditLog.create({
        data: {
          action: 'CAMPUS_CREATED',
          actorId: user.id,
          collegeId,
          resourceType: 'Campus',
          resourceId: newCampus.id,
          metadata: JSON.stringify({ name: newCampus.name, code: newCampus.code }),
        },
      });

      return newCampus;
    });

    return NextResponse.json(
      {
        success: true,
        message: 'Campus created successfully with default location',
        campus,
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
