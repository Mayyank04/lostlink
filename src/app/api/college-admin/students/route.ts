import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  resolveAuthorizedAdminCollegeId,
  errorResponse,
  AuthError,
} from '@/lib/auth/tenant';
import { MembershipStatus, UserRole } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_MEMBERSHIP_STATUSES = new Set<string>(Object.values(MembershipStatus));
const VALID_MEMBER_ROLES = new Set<string>(Object.values(UserRole));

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

    const statusParam = searchParams.get('status');
    const roleParam = searchParams.get('role');
    const search = searchParams.get('search');
    const rawPage = parseInt(searchParams.get('page') || '1', 10);
    const rawLimit = parseInt(searchParams.get('limit') || '20', 10);
    const page = Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1;
    const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, rawLimit)) : 20;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = { collegeId };

    if (statusParam && statusParam !== 'ALL') {
      if (!VALID_MEMBERSHIP_STATUSES.has(statusParam)) {
        return NextResponse.json(
          { error: `Invalid membership status filter: ${statusParam}` },
          { status: 400 }
        );
      }
      where.status = statusParam as MembershipStatus;
    }

    const andFilters: Record<string, unknown>[] = [];

    if (roleParam && roleParam !== 'ALL') {
      if (roleParam === 'STAFF') {
        andFilters.push({
          OR: [
            { role: { in: [UserRole.CAMPUS_SECURITY, UserRole.COLLEGE_MODERATOR, UserRole.COLLEGE_ADMIN] } },
            {
              role: null,
              user: {
                role: {
                  in: [UserRole.CAMPUS_SECURITY, UserRole.COLLEGE_MODERATOR, UserRole.COLLEGE_ADMIN],
                },
              },
            },
          ],
        });
      } else if (!VALID_MEMBER_ROLES.has(roleParam)) {
        return NextResponse.json(
          { error: `Invalid member role filter: ${roleParam}` },
          { status: 400 }
        );
      } else {
        andFilters.push({
          OR: [
            { role: roleParam as UserRole },
            { role: null, user: { role: roleParam as UserRole } },
          ],
        });
      }
    }

    if (search && search.trim()) {
      const term = search.trim();
      andFilters.push({
        OR: [
          { studentIdentifier: { contains: term, mode: 'insensitive' } },
          { user: { name: { contains: term, mode: 'insensitive' } } },
          { user: { email: { contains: term, mode: 'insensitive' } } },
          { user: { studentProfile: { studentIdNumber: { contains: term, mode: 'insensitive' } } } },
        ],
      });
    }

    if (andFilters.length > 0) {
      where.AND = andFilters;
    }

    const [total, pendingCount, students] = await Promise.all([
      prisma.collegeMembership.count({ where }),
      prisma.collegeMembership.count({ where: { collegeId, status: MembershipStatus.PENDING } }),
      prisma.collegeMembership.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
              role: true,
              status: true,
              image: true,
              mfaEnabled: true,
              createdAt: true,
              studentProfile: {
                select: {
                  studentIdNumber: true,
                  course: true,
                  department: true,
                  batch: true,
                },
              },
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      collegeId,
      pendingCount,
      students: students.map((m) => {
        const effectiveRole =
          m.user.role === UserRole.PLATFORM_ADMIN
            ? UserRole.PLATFORM_ADMIN
            : m.role ?? m.user.role;
        return {
          membershipId: m.id,
          userId: m.userId,
          name: m.user.name,
          email: m.user.email,
          role: effectiveRole,
          membershipRole: m.role ?? (m.user.role === UserRole.PLATFORM_ADMIN ? UserRole.COLLEGE_ADMIN : m.user.role),
          globalRole: m.user.role,
          userStatus: m.user.status,
          mfaEnabled: Boolean(m.user.mfaEnabled),
          avatarUrl: m.user.image,
          membershipStatus: m.status,
          studentIdentifier: m.studentIdentifier || m.user.studentProfile?.studentIdNumber || null,
          course: m.user.studentProfile?.course || null,
          department: m.user.studentProfile?.department || null,
          batch: m.user.studentProfile?.batch || null,
          verificationMethod: m.verificationMethod,
          verificationNotes: m.verificationNotes,
          verifiedAt: m.verifiedAt,
          createdAt: m.createdAt,
        };
      }),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
