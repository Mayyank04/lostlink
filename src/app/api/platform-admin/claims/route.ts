import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, requirePlatformAdmin, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { claimService } from '@/server/services/claim.service';
import { ClaimStatus } from '@prisma/client';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_CLAIM_STATUSES = new Set<string>(Object.values(ClaimStatus));

const updateClaimSchema = z.object({
  id: z.string().min(1),
  action: z.enum(['APPROVE', 'REJECT', 'REQUEST_EVIDENCE', 'ESCALATE']),
  reason: z.string().trim().max(1000).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);

    const { searchParams } = new URL(req.url);
    const collegeId = searchParams.get('collegeId');
    const status = searchParams.get('status');
    const rawPage = parseInt(searchParams.get('page') || '1', 10);
    const rawLimit = parseInt(searchParams.get('limit') || '20', 10);
    const page = Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1;
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 20;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {};
    if (collegeId && collegeId !== 'ALL') {
      where.item = { collegeId };
    }
    if (status && status !== 'ALL') {
      if (!VALID_CLAIM_STATUSES.has(status)) {
        return NextResponse.json(
          { error: `Invalid claim status filter: ${status}` },
          { status: 400 }
        );
      }
      where.status = status as ClaimStatus;
    }

    const [total, claims] = await Promise.all([
      prisma.claim.count({ where }),
      prisma.claim.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          referenceNumber: true,
          itemId: true,
          claimantId: true,
          linkedLostItemId: true,
          status: true,
          additionalProofNotes: true,
          rejectionReason: true,
          handoverLocation: true,
          reviewedBy: true,
          reviewedAt: true,
          createdAt: true,
          updatedAt: true,
          item: {
            select: {
              id: true,
              reportNumber: true,
              name: true,
              type: true,
              status: true,
              college: { select: { id: true, name: true, slug: true } },
            },
          },
          claimant: {
            select: { id: true, name: true, email: true },
          },
          handoverChallenge: {
            select: {
              id: true,
              status: true,
              attempts: true,
              maxAttempts: true,
              expiresAt: true,
              confirmedAt: true,
            },
          },
        },
      }),
    ]);

    return NextResponse.json({
      success: true,
      claims,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    requirePlatformAdmin(user);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const body = await req.json().catch(() => null);
    const validated = updateClaimSchema.parse(body);

    let updated;
    if (validated.action === 'REQUEST_EVIDENCE') {
      updated = await claimService.requestAdditionalEvidence(
        user,
        validated.id,
        validated.reason || 'Platform administrator requested additional ownership verification.'
      );
    } else if (validated.action === 'ESCALATE') {
      updated = await claimService.disputeClaim(
        user,
        validated.id,
        validated.reason || 'Escalated for administrative custody review.'
      );
    } else {
      updated = await claimService.reviewClaim(user, validated.id, {
        decision: validated.action === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        reviewNotes: validated.reason || `Action ${validated.action} executed by platform administrator.`,
        reasonCode: validated.action === 'REJECT' ? validated.reason || 'Rejected by administrator' : undefined,
      });
    }

    return NextResponse.json({
      success: true,
      message: `Claim ${updated.referenceNumber} updated to ${updated.status}`,
      claim: {
        id: updated.id,
        referenceNumber: updated.referenceNumber,
        status: updated.status,
        handoverLocation: updated.handoverLocation,
        rejectionReason: updated.rejectionReason,
        reviewedAt: updated.reviewedAt ? updated.reviewedAt.toISOString() : null,
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues?.[0]?.message || 'Validation error' },
        { status: 400 }
      );
    }
    return errorResponse(error);
  }
}
