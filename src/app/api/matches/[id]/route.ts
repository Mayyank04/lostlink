import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  hasCollegeMembership,
  isCollegeAdminFor,
  errorResponse,
} from '@/lib/auth/tenant';
import { ClaimStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function resolveConfidenceTier(rawTier: unknown, score: number): 'strong' | 'possible' | 'low' {
  const normalized = String(rawTier || '').toLowerCase();
  if (normalized === 'strong' || normalized === 'high') return 'strong';
  if (normalized === 'possible' || normalized === 'medium') return 'possible';
  if (normalized === 'low') return 'low';
  if (score >= 80) return 'strong';
  if (score >= 60) return 'possible';
  return 'low';
}

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const match = await prisma.match.findUnique({
      where: { id },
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
    });

    if (!match) {
      return NextResponse.json({ error: 'Match record not found' }, { status: 404 });
    }

    const isParty = match.lostItem.reporterId === user.id || match.foundItem.reporterId === user.id;
    const hasActiveMembership = hasCollegeMembership(user, match.lostItem.collegeId);
    const isCollegeAdmin = isCollegeAdminFor(user, match.lostItem.collegeId);

    if ((!isParty || !hasActiveMembership) && !isCollegeAdmin) {
      return NextResponse.json(
        { error: 'You are not authorized to view this match recommendation.' },
        { status: 403 }
      );
    }

    const existingClaim = await prisma.claim.findFirst({
      where: {
        itemId: match.foundItemId,
        OR: [{ linkedLostItemId: match.lostItemId }, { claimantId: match.lostItem.reporterId }],
        status: {
          in: [
            ClaimStatus.PENDING,
            ClaimStatus.UNDER_REVIEW,
            ClaimStatus.APPROVED,
            ClaimStatus.HANDOVER_PENDING,
            ClaimStatus.DISPUTED,
            ClaimStatus.RETURNED,
            ClaimStatus.COMPLETED,
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });

    let parsed: Record<string, any> = {};
    try {
      parsed = JSON.parse(match.explanation);
    } catch {
      parsed = {};
    }

    return NextResponse.json({
      match: {
        id: match.id,
        score: match.score,
        confidence: resolveConfidenceTier(parsed.confidenceTier, match.score),
        status: match.status,
        breakdown: parsed.breakdown || {},
        matchingAttrs: parsed.matchingAttributes || [],
        differingAttrs: parsed.differingAttributes || [],
        safeExplanation: parsed.safeExplanation || null,
        hasClaimInitiated: Boolean(existingClaim),
        existingClaimId: existingClaim?.id || null,
        createdAt: match.createdAt.toISOString(),
        lostItem: {
          id: match.lostItem.id,
          reportNumber: match.lostItem.reportNumber,
          type: 'LOST',
          status: match.lostItem.status,
          title: match.lostItem.name,
          category: match.lostItem.category,
          brand: match.lostItem.brand,
          color: match.lostItem.color,
          secondaryColor: match.lostItem.secondaryColor,
          description: match.lostItem.description,
          dateIncident: match.lostItem.occurredAt.toISOString(),
          locationDescription: match.lostItem.locationBuilding,
          collegeId: match.lostItem.collegeId,
          campusId: match.lostItem.campusId,
          collegeName: match.lostItem.college.name,
          campusName: match.lostItem.campus?.name || null,
          imageUrl: match.lostItem.images[0]?.url || null,
          reporterId: match.lostItem.reporterId,
        },
        foundItem: {
          id: match.foundItem.id,
          reportNumber: match.foundItem.reportNumber,
          type: 'FOUND',
          status: match.foundItem.status,
          custodyStatus: match.foundItem.custodyStatus,
          title: match.foundItem.name,
          category: match.foundItem.category,
          brand: match.foundItem.brand,
          color: match.foundItem.color,
          secondaryColor: match.foundItem.secondaryColor,
          description: match.foundItem.description,
          dateIncident: match.foundItem.occurredAt.toISOString(),
          locationDescription: match.foundItem.locationBuilding,
          collegeId: match.foundItem.collegeId,
          campusId: match.foundItem.campusId,
          collegeName: match.foundItem.college.name,
          campusName: match.foundItem.campus?.name || null,
          imageUrl: match.foundItem.images[0]?.url || null,
          reporterId: match.foundItem.reporterId,
        },
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
