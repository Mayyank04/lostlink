import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  getAdminCollegeIds,
  getVerifiedCollegeIds,
  errorResponse,
} from '@/lib/auth/tenant';
import { ClaimStatus, UserRole } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ACTIVE_OR_DONE_CLAIM_STATUSES: ClaimStatus[] = [
  ClaimStatus.PENDING,
  ClaimStatus.UNDER_REVIEW,
  ClaimStatus.APPROVED,
  ClaimStatus.HANDOVER_PENDING,
  ClaimStatus.DISPUTED,
  ClaimStatus.RETURNED,
  ClaimStatus.COMPLETED,
];

function resolveConfidenceTier(rawTier: unknown, score: number): 'strong' | 'possible' | 'low' {
  const normalized = String(rawTier || '').toLowerCase();
  if (normalized === 'strong' || normalized === 'high') return 'strong';
  if (normalized === 'possible' || normalized === 'medium') return 'possible';
  if (normalized === 'low') return 'low';
  if (score >= 80) return 'strong';
  if (score >= 60) return 'possible';
  return 'low';
}

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const collegeId = searchParams.get('collegeId');
    const statusParam = searchParams.get('status')?.toUpperCase();
    const includeDismissed = searchParams.get('includeDismissed') === 'true';
    const rawLimit = parseInt(searchParams.get('limit') || '50', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 50;

    const isPlatformAdmin = user.role === UserRole.PLATFORM_ADMIN;
    const adminCollegeIds = getAdminCollegeIds(user);
    const isCollegeAdmin = adminCollegeIds.length > 0;
    const verifiedCollegeIds = getVerifiedCollegeIds(user);

    const whereClause: Record<string, unknown> = {};
    if (statusParam === 'DISMISSED') {
      whereClause.status = 'DISMISSED';
    } else if (statusParam === 'ACTIVE') {
      whereClause.status = { in: ['ACTIVE', 'UNREVIEWED', 'CLAIMED'] };
    } else if (statusParam === 'ALL' || includeDismissed) {
      // Include active, dismissed, claimed, resolved matches
    } else {
      whereClause.status = { not: 'DISMISSED' };
    }

    if (isPlatformAdmin) {
      if (collegeId && collegeId !== 'all') whereClause.lostItem = { collegeId };
    } else if (isCollegeAdmin) {
      if (collegeId && collegeId !== 'all') {
        if (!adminCollegeIds.includes(collegeId)) {
          return NextResponse.json(
            { error: 'Cross-institution match access is prohibited.' },
            { status: 403 }
          );
        }
        whereClause.lostItem = { collegeId };
      } else {
        whereClause.OR = [
          { lostItem: { collegeId: { in: adminCollegeIds } } },
          ...(verifiedCollegeIds.length > 0
            ? [
                { lostItem: { reporterId: user.id, collegeId: { in: verifiedCollegeIds } } },
                { foundItem: { reporterId: user.id, collegeId: { in: verifiedCollegeIds } } },
              ]
            : []),
        ];
      }
    } else {
      if (verifiedCollegeIds.length === 0) {
        return NextResponse.json({ matches: [] });
      }
      whereClause.OR = [
        { lostItem: { reporterId: user.id, collegeId: { in: verifiedCollegeIds } } },
        { foundItem: { reporterId: user.id, collegeId: { in: verifiedCollegeIds } } },
      ];
    }

    const matches = await prisma.match.findMany({
      where: whereClause,
      include: {
        lostItem: {
          include: {
            college: { select: { id: true, name: true } },
            campus: { select: { id: true, name: true } },
            images: { where: { visibility: 'PUBLIC' }, take: 1 },
          },
        },
        foundItem: {
          include: {
            college: { select: { id: true, name: true } },
            campus: { select: { id: true, name: true } },
            images: { where: { visibility: 'PUBLIC' }, take: 1 },
          },
        },
      },
      orderBy: [{ score: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });

    // Batch-check whether an active/completed claim already links any match's foundItem + lostItem owner
    const foundItemIds = Array.from(new Set(matches.map((m) => m.foundItemId)));
    const relatedClaims = foundItemIds.length
      ? await prisma.claim.findMany({
          where: {
            itemId: { in: foundItemIds },
            status: { in: ACTIVE_OR_DONE_CLAIM_STATUSES },
          },
          select: {
            id: true,
            itemId: true,
            claimantId: true,
            linkedLostItemId: true,
          },
          orderBy: { createdAt: 'desc' },
        })
      : [];

    const formatted = matches.map((m) => {
      let parsed: Record<string, any> = {};
      try {
        parsed = JSON.parse(m.explanation);
      } catch {
        parsed = {};
      }

      const matchingClaim = relatedClaims.find(
        (c) =>
          c.itemId === m.foundItemId &&
          (c.linkedLostItemId === m.lostItemId || c.claimantId === m.lostItem.reporterId)
      );

      return {
        id: m.id,
        score: m.score,
        status: m.status,
        confidence: resolveConfidenceTier(parsed.confidenceTier, m.score),
        breakdown: parsed.breakdown || {},
        matchingAttrs: parsed.matchingAttributes || [],
        differingAttrs: parsed.differingAttributes || [],
        safeExplanation: parsed.safeExplanation || null,
        hasClaimInitiated: Boolean(matchingClaim),
        existingClaimId: matchingClaim?.id || null,
        createdAt: m.createdAt.toISOString(),
        lostItem: {
          id: m.lostItem.id,
          reportNumber: m.lostItem.reportNumber,
          type: 'LOST',
          status: m.lostItem.status,
          title: m.lostItem.name,
          category: m.lostItem.category,
          brand: m.lostItem.brand,
          color: m.lostItem.color,
          secondaryColor: m.lostItem.secondaryColor,
          description: m.lostItem.description,
          dateIncident: m.lostItem.occurredAt.toISOString(),
          locationDescription: m.lostItem.locationBuilding,
          collegeId: m.lostItem.collegeId,
          campusId: m.lostItem.campusId,
          collegeName: m.lostItem.college.name,
          campusName: m.lostItem.campus?.name || null,
          imageUrl: m.lostItem.images[0]?.url || null,
          reporterId: m.lostItem.reporterId,
        },
        foundItem: {
          id: m.foundItem.id,
          reportNumber: m.foundItem.reportNumber,
          type: 'FOUND',
          status: m.foundItem.status,
          custodyStatus: m.foundItem.custodyStatus,
          title: m.foundItem.name,
          category: m.foundItem.category,
          brand: m.foundItem.brand,
          color: m.foundItem.color,
          secondaryColor: m.foundItem.secondaryColor,
          description: m.foundItem.description,
          dateIncident: m.foundItem.occurredAt.toISOString(),
          locationDescription: m.foundItem.locationBuilding,
          collegeId: m.foundItem.collegeId,
          campusId: m.foundItem.campusId,
          collegeName: m.foundItem.college.name,
          campusName: m.foundItem.campus?.name || null,
          imageUrl: m.foundItem.images[0]?.url || null,
          reporterId: m.foundItem.reporterId,
        },
      };
    });

    return NextResponse.json({ matches: formatted });
  } catch (error) {
    return errorResponse(error);
  }
}
