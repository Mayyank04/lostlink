import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { UserRole, UserStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_ROLES = new Set<string>(Object.values(UserRole));
const VALID_STATUSES = new Set<string>(Object.values(UserStatus));

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search')?.trim() || '';
    const role = searchParams.get('role');
    const status = searchParams.get('status');
    const collegeId = searchParams.get('collegeId');
    const rawPage = parseInt(searchParams.get('page') || '1', 10);
    const rawLimit = parseInt(searchParams.get('limit') || '20', 10);
    const page = Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1;
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 20;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {};
    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }
    if (role && role !== 'ALL') {
      if (!VALID_ROLES.has(role)) {
        return NextResponse.json(
          { error: `Invalid user role filter: ${role}` },
          { status: 400 }
        );
      }
      where.role = role as UserRole;
    }
    if (status && status !== 'ALL') {
      if (!VALID_STATUSES.has(status)) {
        return NextResponse.json(
          { error: `Invalid user status filter: ${status}` },
          { status: 400 }
        );
      }
      where.status = status as UserStatus;
    }
    if (collegeId && collegeId !== 'ALL') {
      where.memberships = { some: { collegeId } };
    }

    const [total, users] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          status: true,
          mfaEnabled: true,
          emailVerified: true,
          department: true,
          gradYear: true,
          lastLoginAt: true,
          createdAt: true,
          memberships: {
            select: {
              id: true,
              collegeId: true,
              role: true,
              status: true,
              college: {
                select: { id: true, name: true, slug: true },
              },
            },
          },
          _count: {
            select: {
              reportedItems: true,
              claims: true,
              sessions: true,
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      users,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
