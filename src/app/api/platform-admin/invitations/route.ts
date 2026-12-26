import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { requireRecentAdminReauth } from '@/lib/auth/reauth';
import { UserRole } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/platform-admin/invitations
 * Returns all designated institutional staff accounts (across COLLEGE_ADMIN, COLLEGE_MODERATOR,
 * CAMPUS_SECURITY, and PLATFORM_ADMIN) plus recent administrator invitations (never exposing token hashes).
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);

    const { searchParams } = new URL(req.url);
    const search = searchParams.get('search')?.trim() || '';
    const collegeId = searchParams.get('collegeId');

    const staffWhere: Record<string, unknown> = {
      OR: [
        {
          role: {
            in: [
              UserRole.PLATFORM_ADMIN,
              UserRole.COLLEGE_ADMIN,
              UserRole.COLLEGE_MODERATOR,
              UserRole.CAMPUS_SECURITY,
            ],
          },
        },
        {
          memberships: {
            some: {
              role: {
                in: [
                  UserRole.COLLEGE_ADMIN,
                  UserRole.COLLEGE_MODERATOR,
                  UserRole.CAMPUS_SECURITY,
                ],
              },
            },
          },
        },
      ],
    };

    if (collegeId && collegeId !== 'ALL') {
      staffWhere.memberships = { some: { collegeId } };
    }

    if (search) {
      staffWhere.AND = [
        {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { email: { contains: search, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const [staffUsers, invitations] = await Promise.all([
      prisma.user.findMany({
        where: staffWhere,
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          status: true,
          mfaEnabled: true,
          lastLoginAt: true,
          createdAt: true,
          memberships: {
            select: {
              id: true,
              collegeId: true,
              role: true,
              status: true,
              college: { select: { id: true, name: true, slug: true } },
            },
          },
        },
      }),
      prisma.collegeAdminInvitation.findMany({
        where: {
          ...(collegeId && collegeId !== 'ALL' ? { collegeId } : {}),
          ...(search ? { email: { contains: search, mode: 'insensitive' } } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
        select: {
          id: true,
          collegeId: true,
          email: true,
          role: true,
          invitedBy: true,
          status: true,
          expiresAt: true,
          acceptedAt: true,
          createdAt: true,
          college: { select: { id: true, name: true, slug: true } },
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      staff: staffUsers,
      invitations,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * DELETE /api/platform-admin/invitations?id=<invitationId>
 * Revokes a pending CollegeAdminInvitation (requires step-up reauthentication).
 */
export async function DELETE(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;
    requireRecentAdminReauth(req, user);

    const { searchParams } = new URL(req.url);
    const id = searchParams.get('id')?.trim();
    if (!id) {
      return NextResponse.json({ error: 'Invitation ID is required.' }, { status: 400 });
    }

    const existing = await prisma.collegeAdminInvitation.findUnique({
      where: { id },
      include: { college: { select: { id: true, name: true } } },
    });
    if (!existing) {
      return NextResponse.json({ error: 'Invitation not found.' }, { status: 404 });
    }
    if (existing.status !== 'PENDING') {
      return NextResponse.json(
        { error: `Only PENDING invitations can be revoked (current: ${existing.status}).` },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.collegeAdminInvitation.update({
        where: { id },
        data: { status: 'REVOKED' },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: existing.collegeId,
          action: 'REVOKE_ADMIN_INVITATION',
          resourceType: 'COLLEGE_INVITATION',
          resourceId: id,
          metadata: JSON.stringify({
            targetEmail: existing.email,
            role: existing.role,
            collegeName: existing.college.name,
          }),
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: `Invitation for ${existing.email} revoked.`,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
