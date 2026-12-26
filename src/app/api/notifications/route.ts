import { NextResponse } from 'next/server';
import { Prisma, UserRole } from '@prisma/client';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  getVerifiedCollegeIds,
  requireCollegeMembership,
  errorResponse,
} from '@/lib/auth/tenant';
import {
  getNotificationCategoryTypes,
  NotificationCategory,
} from '@/server/services/notification.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_CATEGORIES = new Set<NotificationCategory>([
  'matches',
  'messages',
  'claims',
  'handovers',
  'membership',
]);

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const rawLimit = parseInt(searchParams.get('limit') || '30', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, rawLimit)) : 30;
    const cursor = searchParams.get('cursor') || undefined;
    const unreadOnly = searchParams.get('unreadOnly') === 'true';
    const rawCategory = (searchParams.get('category') || '').trim().toLowerCase();
    const requestedCollegeId = searchParams.get('collegeId')?.trim() || undefined;

    if (requestedCollegeId) {
      requireCollegeMembership(user, requestedCollegeId);
    }

    const verifiedColleges = getVerifiedCollegeIds(user);

    // Tenant isolation: non-platform-admins only see notifications for their VERIFIED institutions,
    // legacy unscoped rows (collegeId: null), or membership status notices for their own account.
    const tenantScope: Prisma.NotificationWhereInput =
      user.role === UserRole.PLATFORM_ADMIN
        ? requestedCollegeId
          ? { OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] }
          : {}
        : requestedCollegeId
        ? {
            OR: [
              { collegeId: requestedCollegeId },
              {
                collegeId: null,
              },
            ],
          }
        : {
            OR: [
              { collegeId: null },
              ...(verifiedColleges.length > 0 ? [{ collegeId: { in: verifiedColleges } }] : []),
              {
                type: {
                  in: [
                    'membership_verified',
                    'membership_rejected',
                    'membership_suspended',
                    'SYSTEM',
                  ],
                },
              },
            ],
          };

    const baseWhere: Prisma.NotificationWhereInput = {
      userId: user.id,
      ...tenantScope,
    };

    const categoryFilter: Prisma.NotificationWhereInput =
      rawCategory && VALID_CATEGORIES.has(rawCategory as NotificationCategory)
        ? {
            type: {
              in: getNotificationCategoryTypes(rawCategory as NotificationCategory),
            },
          }
        : {};

    const listWhere: Prisma.NotificationWhereInput = {
      ...baseWhere,
      ...categoryFilter,
      ...(unreadOnly ? { isRead: false } : {}),
    };

    const [rows, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: listWhere,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        take: limit + 1,
      }),
      prisma.notification.count({
        where: { ...baseWhere, isRead: false },
      }),
    ]);

    const hasMore = rows.length > limit;
    const notifications = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? notifications[notifications.length - 1]?.id ?? null : null;

    return NextResponse.json({
      notifications: notifications.map((n) => ({
        id: n.id,
        collegeId: n.collegeId,
        type: n.type,
        title: n.title,
        message: n.message,
        resourceId: n.resourceId,
        linkUrl: n.linkUrl,
        isRead: n.isRead,
        createdAt: n.createdAt.toISOString(),
      })),
      unreadCount,
      nextCursor,
      hasMore,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
