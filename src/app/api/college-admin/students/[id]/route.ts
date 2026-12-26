import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requireCollegeAdmin, errorResponse } from '@/lib/auth/tenant';
import {
  recordInAppNotification,
  dispatchExternalAlerts,
  QueuedExternalAlert,
} from '@/server/services/notification.service';
import { MembershipStatus, UserRole } from '@prisma/client';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updateMembershipSchema = z.object({
  status: z
    .enum([MembershipStatus.VERIFIED, MembershipStatus.REJECTED, MembershipStatus.SUSPENDED])
    .optional(),
  role: z
    .enum([UserRole.STUDENT, UserRole.CAMPUS_SECURITY, UserRole.COLLEGE_MODERATOR])
    .optional(),
  notes: z.string().max(500).optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id: membershipId } = await params;

    const membership = await prisma.collegeMembership.findUnique({
      where: { id: membershipId },
      include: {
        college: true,
        user: { select: { id: true, name: true, email: true, role: true } },
      },
    });

    if (!membership) {
      return NextResponse.json({ error: 'College membership record not found' }, { status: 404 });
    }

    requireCollegeAdmin(user, membership.collegeId);

    // Security fix (C-2 immediate guard): Non-platform administrators may never modify
    // a PLATFORM_ADMIN or peer COLLEGE_ADMIN account/membership.
    if (
      user.role !== UserRole.PLATFORM_ADMIN &&
      (membership.user.role === UserRole.PLATFORM_ADMIN ||
        membership.user.role === UserRole.COLLEGE_ADMIN)
    ) {
      return NextResponse.json(
        { error: 'Only a Platform Administrator may modify administrator memberships or roles.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = updateMembershipSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid membership update data', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { status, role, notes } = parsed.data;
    if (!status && !role) {
      return NextResponse.json(
        { error: 'Either membership status or role update is required.' },
        { status: 400 }
      );
    }

    // Strict least-privilege: only COLLEGE_ADMIN or PLATFORM_ADMIN may assign staff roles,
    // and never to themselves or to promote into COLLEGE_ADMIN/PLATFORM_ADMIN.
    if (role) {
      if (user.role !== UserRole.COLLEGE_ADMIN && user.role !== UserRole.PLATFORM_ADMIN) {
        return NextResponse.json(
          { error: 'Only a University Administrator may assign Campus Moderator or Security roles.' },
          { status: 403 }
        );
      }
      if (membership.userId === user.id) {
        return NextResponse.json(
          { error: 'You cannot modify your own role.' },
          { status: 400 }
        );
      }
    }

    const queuedAlerts: QueuedExternalAlert[] = [];

    const updated = await prisma.$transaction(async (tx) => {
      const result = status
        ? await tx.collegeMembership.update({
            where: { id: membershipId },
            data: {
              status,
              verifiedAt: status === MembershipStatus.VERIFIED ? new Date() : null,
              verifiedBy: status === MembershipStatus.VERIFIED ? user.email : membership.verifiedBy,
              verificationNotes: notes ?? membership.verificationNotes,
            },
          })
        : membership;

      if (role) {
        await tx.user.update({
          where: { id: membership.userId },
          data: { role },
        });
        // Force session refresh so updated permissions take effect immediately
        await tx.session.deleteMany({ where: { userId: membership.userId } });
      }

      // Immediately revoke active sessions when a student's campus membership is suspended or rejected
      if (status === MembershipStatus.SUSPENDED || status === MembershipStatus.REJECTED) {
        await tx.session.deleteMany({ where: { userId: membership.userId } });
      }

      if (status === MembershipStatus.VERIFIED) {
        const recorded = await recordInAppNotification(tx, {
          userId: membership.userId,
          collegeId: membership.collegeId,
          type: 'membership_verified',
          title: 'Campus membership verified',
          message: `Your membership for ${membership.college.name} is verified. You can now browse listings, submit claims, and coordinate handovers.`,
          resourceId: membershipId,
          linkUrl: '/dashboard',
          ctaLabel: 'Open LostLink',
        });
        if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
      } else if (status === MembershipStatus.REJECTED) {
        const recorded = await recordInAppNotification(tx, {
          userId: membership.userId,
          collegeId: membership.collegeId,
          type: 'membership_rejected',
          title: 'Campus membership request declined',
          message: `Your membership verification request for ${membership.college.name} could not be approved. Contact campus support if you believe this is an error.`,
          resourceId: membershipId,
          linkUrl: '/contact',
          ctaLabel: 'Contact support',
          allowWhenSuspended: true,
        });
        if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
      } else if (status === MembershipStatus.SUSPENDED) {
        const recorded = await recordInAppNotification(tx, {
          userId: membership.userId,
          collegeId: membership.collegeId,
          type: 'membership_suspended',
          title: 'Campus membership suspended',
          message: `Your campus membership for ${membership.college.name} has been temporarily suspended by campus administration. Contact support for review.`,
          resourceId: membershipId,
          linkUrl: '/contact',
          ctaLabel: 'Contact support',
          allowWhenSuspended: true,
        });
        if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
      }

      await tx.auditLog.create({
        data: {
          action: role ? 'CAMPUS_STAFF_ROLE_UPDATED' : 'MEMBERSHIP_STATUS_CHANGED',
          actorId: user.id,
          collegeId: membership.collegeId,
          resourceType: 'CollegeMembership',
          resourceId: membershipId,
          metadata: JSON.stringify({
            previousStatus: membership.status,
            newStatus: status || membership.status,
            assignedRole: role || null,
            targetUserId: membership.userId,
            targetUserName: membership.user.name,
            notes,
          }),
        },
      });

      return result;
    });

    if (queuedAlerts.length > 0) {
      await dispatchExternalAlerts(queuedAlerts).catch(() => {});
    }

    return NextResponse.json({
      success: true,
      message: role
        ? `Campus member role updated to ${role}`
        : `Membership status updated to ${status}`,
      membership: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
