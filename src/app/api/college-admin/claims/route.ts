import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  resolveAuthorizedAdminCollegeId,
  errorResponse,
  AuthError,
} from '@/lib/auth/tenant';
import { decryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { ClaimStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);

    let collegeId = resolveAuthorizedAdminCollegeId(user, searchParams.get('collegeId'));
    if (!collegeId) {
      const firstCollege = await prisma.college.findFirst({
        where: { isArchived: false },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (!firstCollege) throw new AuthError('No college found', 404);
      collegeId = firstCollege.id;
    }

    const statusParam = searchParams.get('status') as ClaimStatus | null;
    const search = searchParams.get('search')?.trim();
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10));
    const limit = Math.min(50, Math.max(1, parseInt(searchParams.get('limit') || '20', 10)));
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {
      item: { collegeId },
    };

    if (statusParam && Object.values(ClaimStatus).includes(statusParam)) {
      where.status = statusParam;
    }

    if (search) {
      where.OR = [
        { referenceNumber: { contains: search, mode: 'insensitive' } },
        { claimant: { name: { contains: search, mode: 'insensitive' } } },
        { claimant: { email: { contains: search, mode: 'insensitive' } } },
        { item: { name: { contains: search, mode: 'insensitive' } } },
        { item: { reportNumber: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [total, claims] = await Promise.all([
      prisma.claim.count({ where }),
      prisma.claim.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          claimant: { select: { id: true, name: true, email: true, department: true } },
          item: {
            include: {
              campus: { select: { id: true, name: true } },
              reporter: { select: { id: true, name: true, email: true } },
              images: { where: { visibility: 'PUBLIC' }, select: { id: true, url: true }, take: 1 },
            },
          },
          statusHistory: {
            orderBy: { createdAt: 'desc' },
            take: 1,
            include: { actor: { select: { name: true } } },
          },
          handoverChallenge: { select: { id: true, status: true, expiresAt: true } },
        },
      }),
    ]);

    const formatted = claims.map((c) => {
      const evidence = c.privateEvidenceReference
        ? decryptEvidence(c.privateEvidenceReference)
        : null;

      return {
        id: c.id,
        referenceNumber: c.referenceNumber,
        status: c.status,
        itemId: c.itemId,
        itemReportNumber: c.item.reportNumber,
        itemTitle: c.item.name,
        itemCategory: c.item.category,
        itemImageUrl: c.item.images[0]?.url || null,
        campusName: c.item.campus?.name || null,
        claimant: c.claimant,
        finder: c.item.reporter,
        evidence,
        additionalProofNotes: c.additionalProofNotes,
        rejectionReason: c.rejectionReason,
        handoverStatus: c.handoverChallenge?.status || null,
        handoverChallengeId: c.handoverChallenge?.id || null,
        lastAction: c.statusHistory[0]
          ? {
              action: c.statusHistory[0].toStatus,
              actor: c.statusHistory[0].actor.name,
              notes: c.statusHistory[0].notes,
              timestamp: c.statusHistory[0].createdAt.toISOString(),
            }
          : null,
        createdAt: c.createdAt.toISOString(),
      };
    });

    return NextResponse.json({
      success: true,
      collegeId,
      claims: formatted,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
