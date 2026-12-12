import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, isCollegeAdminFor, errorResponse } from '@/lib/auth/tenant';
import { revokeAllUserSessions } from '@/lib/auth/session';
import { MembershipStatus, UserRole } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updateMembershipSchema = z.object({
  status: z.enum(['VERIFIED', 'SUSPENDED', 'PENDING', 'REJECTED']),
});

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const membership = await prisma.collegeMembership.findUnique({
      where: { id },
      include: {
        college: true,
        user: { select: { id: true, role: true } },
      },
    });

    if (!membership) {
      return NextResponse.json({ error: 'Membership not found' }, { status: 404 });
    }

    if (!isCollegeAdminFor(user, membership.collegeId)) {
      return NextResponse.json(
        { error: 'Verified administrative privileges required for this institution.' },
        { status: 403 }
      );
    }

    // Prevent self-modification and prevent college admin modifying platform admins
    if (membership.userId === user.id && user.role !== UserRole.PLATFORM_ADMIN) {
      return NextResponse.json(
        { error: 'Administrators cannot modify their own membership status.' },
        { status: 403 }
      );
    }
    if (membership.user.role === UserRole.PLATFORM_ADMIN && user.role !== UserRole.PLATFORM_ADMIN) {
      return NextResponse.json(
        { error: 'Insufficient privileges to modify a platform administrator.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = updateMembershipSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: 'Invalid membership status' }, { status: 400 });
    }

    const newStatus = result.data.status as MembershipStatus;

    const updated = await prisma.$transaction(async (tx) => {
      const m = await tx.collegeMembership.update({
        where: { id },
        data: {
          status: newStatus,
          verifiedAt: newStatus === MembershipStatus.VERIFIED ? new Date() : null,
          verifiedBy: user.email,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: membership.collegeId,
          action: 'UPDATE_MEMBERSHIP',
          resourceType: 'COLLEGE_MEMBERSHIP',
          resourceId: id,
          metadata: JSON.stringify({
            previousStatus: membership.status,
            newStatus,
            collegeId: membership.collegeId,
          }),
        },
      });

      return m;
    });

    if (newStatus === MembershipStatus.SUSPENDED || newStatus === MembershipStatus.REJECTED) {
      await revokeAllUserSessions(membership.userId).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      message: 'Membership status updated successfully',
      membership: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
