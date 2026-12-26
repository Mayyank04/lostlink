import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  resolveAuthorizedCustodyCollegeId,
  getHighestInstitutionalRoleFor,
  errorResponse,
  AuthError,
} from '@/lib/auth/tenant';
import { decryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { ClaimStatus, UserRole } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_CLAIM_STATUSES = new Set<string>(Object.values(ClaimStatus));

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);

    // A-4 FIX: Allows CAMPUS_SECURITY to inspect custody/handover queue with private proof redacted
    let collegeId = resolveAuthorizedCustodyCollegeId(user, searchParams.get('collegeId'));
    if (!collegeId) {
      const firstCollege = await prisma.college.findFirst({
        where: { isArchived: false },
        orderBy: { createdAt: 'asc' },
        select: { id: true },
      });
      if (!firstCollege) throw new AuthError('No college found', 404);
      collegeId = firstCollege.id;
    }

    const viewerRole = getHighestInstitutionalRoleFor(user, collegeId);
    const isSecurityOnly = viewerRole === UserRole.CAMPUS_SECURITY;

    const statusParam = searchParams.get('status');
    const search = searchParams.get('search')?.trim();
    const rawPage = parseInt(searchParams.get('page') || '1', 10);
    const rawLimit = parseInt(searchParams.get('limit') || '20', 10);
    const page = Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1;
    const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, rawLimit)) : 20;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {
      item: { collegeId },
    };

    if (statusParam && statusParam !== 'ALL') {
      if (!VALID_CLAIM_STATUSES.has(statusParam)) {
        return NextResponse.json(
          { error: `Invalid claim status filter: ${statusParam}` },
          { status: 400 }
        );
      }
      where.status = statusParam as ClaimStatus;
    } else if (isSecurityOnly) {
      where.status = {
        in: [ClaimStatus.APPROVED, ClaimStatus.HANDOVER_PENDING, ClaimStatus.RETURNED],
      };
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
          handoverChallenge: {
            select: {
              id: true,
              status: true,
              attempts: true,
              maxAttempts: true,
              expiresAt: true,
              handoverLocation: true,
            },
          },
        },
      }),
    ]);

    const formatted = claims.map((c) => {
      const evidence =
        !isSecurityOnly && c.privateEvidenceReference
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
        itemCustodyStatus: c.item.custodyStatus,
        itemImageUrl: c.item.images[0]?.url || null,
        campusName: c.item.campus?.name || null,
        claimant: c.claimant,
        finder: c.item.reporter,
        evidence,
        additionalProofNotes: isSecurityOnly ? null : c.additionalProofNotes,
        rejectionReason: c.rejectionReason,
        handoverLocation: c.handoverLocation || c.handoverChallenge?.handoverLocation || null,
        handoverStatus: c.handoverChallenge?.status || null,
        handoverChallengeId: c.handoverChallenge?.id || null,
        handoverExpiresAt: c.handoverChallenge?.expiresAt?.toISOString() || null,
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
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
