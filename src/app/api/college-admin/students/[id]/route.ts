import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  requireCollegeAdmin,
  requireStrictCollegeAdmin,
  isStrictCollegeAdminFor,
  errorResponse,
} from '@/lib/auth/tenant';
import { syncUserHighestStaffRole } from '@/lib/auth/session';
import { requireRecentAdminReauth } from '@/lib/auth/reauth';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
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
    .enum([
      MembershipStatus.PENDING,
      MembershipStatus.VERIFIED,
      MembershipStatus.REJECTED,
      MembershipStatus.SUSPENDED,
    ])
    .optional(),
  role: z
    .enum([UserRole.STUDENT, UserRole.CAMPUS_SECURITY, UserRole.COLLEGE_MODERATOR])
    .optional(),
  notes: z.string().trim().max(500).optional(),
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

    const targetMembershipRole =
      membership.role ??
      (membership.user.role === UserRole.PLATFORM_ADMIN
        ? UserRole.PLATFORM_ADMIN
        : membership.user.role);

    // Security fix (C-2): Non-platform administrators may never modify a PLATFORM_ADMIN or COLLEGE_ADMIN
    if (
      user.role !== UserRole.PLATFORM_ADMIN &&
      (membership.user.role === UserRole.PLATFORM_ADMIN ||
        targetMembershipRole === UserRole.COLLEGE_ADMIN)
    ) {
      return NextResponse.json(
        { error: 'Only a Platform Administrator may modify administrator memberships or roles.' },
        { status: 403 }
      );
    }

    // Security fix (M-1): COLLEGE_MODERATOR may only verify/reject/suspend STUDENT memberships,
    // never peer moderators or campus security staff.
    if (
      targetMembershipRole !== UserRole.STUDENT &&
      !isStrictCollegeAdminFor(user, membership.collegeId)
    ) {
      return NextResponse.json(
        { error: 'Only a University Administrator may modify campus staff memberships.' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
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

    // Strict least-privilege (M-1) + step-up reauth for institutional staff role assignment
    if (role) {
      requireStrictCollegeAdmin(user, membership.collegeId);
      if (membership.userId === user.id) {
        return NextResponse.json(
          { error: 'You cannot modify your own role.' },
          { status: 400 }
        );
      }
      requireRecentAdminReauth(req, user);
    }

    if (
      (status === MembershipStatus.SUSPENDED || status === MembershipStatus.REJECTED) &&
      membership.userId === user.id
    ) {
      return NextResponse.json(
        { error: 'You cannot suspend or reject your own membership.' },
        { status: 400 }
      );
    }

    const queuedAlerts: QueuedExternalAlert[] = [];

    const updated = await prisma.$transaction(async (tx) => {
      const nextRole = role ?? membership.role ?? UserRole.STUDENT;
      const result = await tx.collegeMembership.update({
        where: { id: membershipId },
        data: {
          ...(status
            ? {
                status,
                verifiedAt: status === MembershipStatus.VERIFIED ? new Date() : null,
                verifiedBy:
                  status === MembershipStatus.VERIFIED ? user.email : membership.verifiedBy,
              }
            : {}),
          ...(role ? { role: nextRole } : membership.role == null ? { role: nextRole } : {}),
          ...(notes !== undefined ? { verificationNotes: notes } : {}),
        },
      });

      // C-2 FIX: Recompute User.role ONLY from highest active VERIFIED CollegeMembership.role.
      // Other colleges' memberships remain untouched with their own per-institution roles!
      await syncUserHighestStaffRole(tx, membership.userId);

      // Force session refresh immediately when staff role changes or membership is revoked
      if (
        role ||
        status === MembershipStatus.SUSPENDED ||
        status === MembershipStatus.REJECTED
      ) {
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
            previousMembershipRole: targetMembershipRole,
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
        ? `Campus member role updated to ${role} for ${membership.college.name}`
        : `Membership status updated to ${status}`,
      membership: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
