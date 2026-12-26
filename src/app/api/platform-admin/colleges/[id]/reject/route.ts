import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { CollegeStatus, DomainStatus } from '@prisma/client';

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
    const { id } = await params;

    let reason = 'Application rejected by platform administration';
    try {
      const body = await req.json();
      if (typeof body?.reason === 'string' && body.reason.trim()) {
        reason = body.reason.trim();
      }
    } catch {
      // Body optional
    }

    const college = await prisma.college.findUnique({ where: { id } });
    if (!college) {
      return NextResponse.json({ error: 'College not found' }, { status: 404 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const col = await tx.college.update({
        where: { id },
        data: {
          status: CollegeStatus.SUSPENDED,
          domainVerificationStatus: 'REJECTED',
          reviewNotes: reason,
        },
      });

      await tx.collegeEmailDomain.updateMany({
        where: { collegeId: id },
        data: {
          verificationStatus: DomainStatus.REJECTED,
          verifiedAt: null,
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: col.id,
          action: 'REJECT_COLLEGE',
          resourceType: 'COLLEGE',
          resourceId: col.id,
          metadata: JSON.stringify({
            reason,
            rejectedBy: user.email,
            timestamp: new Date().toISOString(),
          }),
        },
      });

      return col;
    });

    return NextResponse.json({
      success: true,
      message: `College "${updated.name}" rejected`,
      college: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
