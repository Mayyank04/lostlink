import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  resolveAuthorizedAdminCollegeId,
  errorResponse,
} from '@/lib/auth/tenant';
import { ClaimStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const collegeId = resolveAuthorizedAdminCollegeId(user, searchParams.get('collegeId'));
    const statusParam = searchParams.get('status');

    const where: Record<string, unknown> = {
      ...(collegeId ? { item: { collegeId } } : {}),
    };
    if (statusParam && Object.values(ClaimStatus).includes(statusParam as ClaimStatus)) {
      where.status = statusParam as ClaimStatus;
    }

    const claims = await prisma.claim.findMany({
      where,
      include: {
        claimant: { select: { id: true, name: true, email: true } },
        item: {
          include: {
            college: { select: { id: true, name: true } },
            campus: { select: { id: true, name: true } },
            reporter: { select: { id: true, name: true } },
          },
        },
        handoverChallenge: {
          select: { id: true, status: true, expiresAt: true, handoverLocation: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return NextResponse.json({
      claims: claims.map((c) => ({
        id: c.id,
        referenceNumber: c.referenceNumber,
        status: c.status,
        itemId: c.itemId,
        itemTitle: c.item.name,
        itemReportNumber: c.item.reportNumber,
        collegeName: c.item.college.name,
        campusName: c.item.campus?.name || null,
        claimantName: c.claimant.name,
        claimantEmail: c.claimant.email,
        reporterName: c.item.reporter.name,
        additionalProofNotes: c.additionalProofNotes,
        handoverStatus: c.handoverChallenge?.status || null,
        createdAt: c.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
