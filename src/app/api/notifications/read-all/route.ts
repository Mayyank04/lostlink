import { NextResponse } from 'next/server';
import { UserRole } from '@prisma/client';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  getVerifiedCollegeIds,
  requireCollegeMembership,
  errorResponse,
} from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `notif-read-all:${user.id}:${getClientIp(req)}`,
      20,
      5 * 60 * 1000,
      { failClosed: false }
    );
    if (rateLimited) return rateLimited;

    const { searchParams } = new URL(req.url);
    const requestedCollegeId = searchParams.get('collegeId')?.trim() || undefined;
    if (requestedCollegeId) {
      requireCollegeMembership(user, requestedCollegeId);
    }

    const verifiedColleges = getVerifiedCollegeIds(user);

    const updated = await prisma.notification.updateMany({
      where: {
        userId: user.id,
        isRead: false,
        ...(user.role === UserRole.PLATFORM_ADMIN
          ? requestedCollegeId
            ? { OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] }
            : {}
          : requestedCollegeId
          ? { OR: [{ collegeId: requestedCollegeId }, { collegeId: null }] }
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
            }),
      },
      data: { isRead: true },
    });

    return NextResponse.json({
      success: true,
      updatedCount: updated.count,
      message: 'All notifications marked as read',
    });
  } catch (error) {
    return errorResponse(error);
  }
}

