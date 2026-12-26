import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { syncUserHighestStaffRole } from '@/lib/auth/session';
import { requireRecentAdminReauth } from '@/lib/auth/reauth';
import { MembershipStatus, UserRole, UserStatus } from '@prisma/client';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updateUserSchema = z.object({
  status: z.nativeEnum(UserStatus).optional(),
  role: z.nativeEnum(UserRole).optional(),
  collegeId: z.string().trim().min(1).optional(),
  revokeSessions: z.boolean().optional(),
  reason: z.string().trim().max(500).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;
    const { id } = await params;

    const body = await req.json().catch(() => null);
    const validated = updateUserSchema.parse(body);

    if (
      validated.role !== undefined ||
      validated.status === UserStatus.SUSPENDED
    ) {
      requireRecentAdminReauth(req, user);
    }

    const targetUser = await prisma.user.findUnique({ where: { id } });
    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    if (targetUser.id === user.id) {
      if (validated.status === UserStatus.SUSPENDED) {
        return NextResponse.json(
          { error: 'Cannot suspend your own Platform Administrator account' },
          { status: 400 }
        );
      }
      if (validated.role && validated.role !== UserRole.PLATFORM_ADMIN) {
        return NextResponse.json(
          { error: 'Cannot demote your own Platform Administrator account' },
          { status: 400 }
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (validated.collegeId && validated.role && validated.role !== UserRole.PLATFORM_ADMIN) {
        // Institution-scoped role assignment via CollegeMembership (C-2)
        await tx.collegeMembership.upsert({
          where: {
            userId_collegeId: { userId: id, collegeId: validated.collegeId },
          },
          update: {
            role: validated.role,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
            verifiedBy: user.email,
          },
          create: {
            userId: id,
            collegeId: validated.collegeId,
            role: validated.role,
            status: MembershipStatus.VERIFIED,
            verifiedAt: new Date(),
            verifiedBy: user.email,
            verificationMethod: 'PLATFORM_ADMIN_ASSIGNMENT',
          },
        });
        await syncUserHighestStaffRole(tx, id);
      }

      const u = await tx.user.update({
        where: { id },
        data: {
          status: validated.status !== undefined ? validated.status : undefined,
          role:
            validated.role !== undefined && !validated.collegeId
              ? validated.role
              : undefined,
        },
      });

      const shouldRevokeSessions =
        Boolean(validated.revokeSessions) ||
        validated.status === UserStatus.SUSPENDED ||
        (validated.role !== undefined && validated.role !== targetUser.role);

      if (shouldRevokeSessions) {
        await tx.session.deleteMany({ where: { userId: id } });
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: validated.collegeId || null,
          action: 'UPDATE_USER_STATUS',
          resourceType: 'USER',
          resourceId: targetUser.id,
          metadata: JSON.stringify({
            targetEmail: targetUser.email,
            previousStatus: targetUser.status,
            newStatus: validated.status,
            previousRole: targetUser.role,
            newRole: validated.role,
            scopedCollegeId: validated.collegeId || null,
            sessionsRevoked: shouldRevokeSessions,
            reason: validated.reason || 'Platform Admin action',
            timestamp: new Date().toISOString(),
          }),
        },
      });

      return u;
    });

    return NextResponse.json({
      success: true,
      message: `User ${updated.name} (${updated.email}) updated successfully`,
      user: {
        id: updated.id,
        name: updated.name,
        email: updated.email,
        role: updated.role,
        status: updated.status,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
