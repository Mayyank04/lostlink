import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  requireCollegeAdmin,
  isStrictCollegeAdminFor,
  errorResponse,
} from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { revokeAllUserSessions, syncUserHighestStaffRole } from '@/lib/auth/session';
import {
  recordInAppNotification,
  dispatchExternalAlerts,
  QueuedExternalAlert,
} from '@/server/services/notification.service';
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
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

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

    requireCollegeAdmin(user, membership.collegeId);

    // Prevent self-modification and enforce M-1 / C-2 role hierarchy protection
    if (membership.userId === user.id && user.role !== UserRole.PLATFORM_ADMIN) {
      return NextResponse.json(
        { error: 'Administrators cannot modify their own membership status.' },
        { status: 403 }
      );
    }
    const targetEffectiveRole =
      membership.role ??
      (membership.user.role === UserRole.PLATFORM_ADMIN ? UserRole.PLATFORM_ADMIN : membership.user.role);
    if (
      user.role !== UserRole.PLATFORM_ADMIN &&
      (membership.user.role === UserRole.PLATFORM_ADMIN ||
        targetEffectiveRole === UserRole.COLLEGE_ADMIN)
    ) {
      return NextResponse.json(
        { error: 'Only a Platform Administrator may modify administrator memberships.' },
        { status: 403 }
      );
    }
    if (
      targetEffectiveRole !== UserRole.STUDENT &&
      !isStrictCollegeAdminFor(user, membership.collegeId)
    ) {
      return NextResponse.json(
        { error: 'Only a University Administrator may modify campus staff memberships.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = updateMembershipSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json({ error: 'Invalid membership status' }, { status: 400 });
    }

    const newStatus = result.data.status as MembershipStatus;

    const queuedAlerts: QueuedExternalAlert[] = [];

    const updated = await prisma.$transaction(async (tx) => {
      const m = await tx.collegeMembership.update({
        where: { id },
        data: {
          status: newStatus,
          verifiedAt: newStatus === MembershipStatus.VERIFIED ? new Date() : null,
          verifiedBy: user.email,
        },
      });

      await syncUserHighestStaffRole(tx, membership.userId);

      if (newStatus === MembershipStatus.VERIFIED) {
        const recorded = await recordInAppNotification(tx, {
          userId: membership.userId,
          collegeId: membership.collegeId,
          type: 'membership_verified',
          title: 'Campus membership verified',
          message: `Your membership for ${membership.college.name} is verified. You can now browse listings, submit claims, and coordinate handovers.`,
          resourceId: id,
          linkUrl: '/dashboard',
          ctaLabel: 'Open LostLink',
        });
        if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
      } else if (newStatus === MembershipStatus.REJECTED) {
        const recorded = await recordInAppNotification(tx, {
          userId: membership.userId,
          collegeId: membership.collegeId,
          type: 'membership_rejected',
          title: 'Campus membership request declined',
          message: `Your membership verification request for ${membership.college.name} could not be approved. Contact campus support if you believe this is an error.`,
          resourceId: id,
          linkUrl: '/contact',
          ctaLabel: 'Contact support',
          allowWhenSuspended: true,
        });
        if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
      } else if (newStatus === MembershipStatus.SUSPENDED) {
        const recorded = await recordInAppNotification(tx, {
          userId: membership.userId,
          collegeId: membership.collegeId,
          type: 'membership_suspended',
          title: 'Campus membership suspended',
          message: `Your campus membership for ${membership.college.name} has been temporarily suspended by campus administration. Contact support for review.`,
          resourceId: id,
          linkUrl: '/contact',
          ctaLabel: 'Contact support',
          allowWhenSuspended: true,
        });
        if (recorded.externalAlert) queuedAlerts.push(recorded.externalAlert);
      }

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

    if (queuedAlerts.length > 0) {
      await dispatchExternalAlerts(queuedAlerts).catch(() => {});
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
