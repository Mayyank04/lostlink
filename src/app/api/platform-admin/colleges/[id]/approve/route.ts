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

    const college = await prisma.college.findUnique({ where: { id } });
    if (!college) {
      return NextResponse.json({ error: 'College not found' }, { status: 404 });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const col = await tx.college.update({
        where: { id },
        data: {
          status: CollegeStatus.ACTIVE,
          domainVerificationStatus: 'VERIFIED',
          isArchived: false,
        },
      });

      const now = new Date();
      for (let i = 0; i < college.emailDomains.length; i++) {
        const domain = college.emailDomains[i].trim().toLowerCase().replace(/^@/, '');
        if (!domain) continue;
        const existingDomain = await tx.collegeEmailDomain.findUnique({ where: { domain } });
        if (!existingDomain) {
          await tx.collegeEmailDomain.create({
            data: {
              collegeId: id,
              domain,
              verificationStatus: DomainStatus.VERIFIED,
              verifiedAt: now,
              verificationSource: `Approved by ${user.email}`,
              isPrimary: i === 0,
            },
          });
        } else if (existingDomain.collegeId === id) {
          await tx.collegeEmailDomain.update({
            where: { id: existingDomain.id },
            data: {
              verificationStatus: DomainStatus.VERIFIED,
              verifiedAt: now,
              verificationSource: `Approved by ${user.email}`,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: col.id,
          action: 'APPROVE_COLLEGE',
          resourceType: 'COLLEGE',
          resourceId: col.id,
          metadata: JSON.stringify({ approvedBy: user.email, timestamp: now.toISOString() }),
        },
      });

      return col;
    });

    return NextResponse.json({
      success: true,
      message: `College "${updated.name}" approved successfully`,
      college: updated,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
