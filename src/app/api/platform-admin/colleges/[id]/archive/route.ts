import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { requireRecentAdminReauth } from '@/lib/auth/reauth';
import { CollegeStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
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
    requireRecentAdminReauth(req, user);
    const { id } = await params;

    const college = await prisma.college.findUnique({
      where: { id },
      include: {
        _count: {
          select: { items: true, memberships: true },
        },
      },
    });

    if (!college) {
      return NextResponse.json({ error: 'College not found' }, { status: 404 });
    }

    const preservedClaims = await prisma.claim.count({
      where: { item: { collegeId: id } },
    });

    // Safe soft-archive: preserve records, set isArchived = true and status = SUSPENDED
    const updated = await prisma.$transaction(async (tx) => {
      const col = await tx.college.update({
        where: { id },
        data: {
          isArchived: true,
          status: CollegeStatus.SUSPENDED,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: col.id,
          action: 'ARCHIVE_COLLEGE',
          resourceType: 'COLLEGE',
          resourceId: col.id,
          metadata: JSON.stringify({
            archivedBy: user.email,
            preservedItems: college._count.items,
            preservedMemberships: college._count.memberships,
            preservedClaims,
            timestamp: new Date().toISOString(),
          }),
        },
      });

      return col;
    });

    return NextResponse.json({
      success: true,
      message: `College "${updated.name}" safely archived. Historical reports and claims remain preserved.`,
      college: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
