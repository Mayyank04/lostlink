import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, isCollegeAdminFor, errorResponse } from '@/lib/auth/tenant';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const challenge = await prisma.handoverChallenge.findFirst({
      where: {
        OR: [{ id }, { claimId: id }],
      },
      include: {
        claim: {
          include: {
            claimant: { select: { id: true, name: true } },
            item: {
              include: {
                college: { select: { id: true, name: true } },
                campus: { select: { id: true, name: true, lostFoundDeskRoom: true } },
                reporter: { select: { id: true, name: true } },
              },
            },
          },
        },
      },
    });

    if (!challenge) {
      return NextResponse.json({ error: 'Handover challenge not found' }, { status: 404 });
    }

    const isClaimant = challenge.claim.claimantId === user.id;
    const isFinder = challenge.claim.item.reporterId === user.id;
    const isCollegeAdmin = isCollegeAdminFor(user, challenge.claim.item.collegeId);

    if (!isClaimant && !isFinder && !isCollegeAdmin) {
      return NextResponse.json(
        { error: 'You are not authorized to view this handover verification.' },
        { status: 403 }
      );
    }

    const isExpired =
      new Date() > challenge.expiresAt || challenge.attempts >= challenge.maxAttempts;

    return NextResponse.json({
      handover: {
        id: challenge.id,
        claimId: challenge.claimId,
        itemId: challenge.itemId,
        itemTitle: challenge.claim.item.name,
        itemReportNumber: challenge.claim.item.reportNumber,
        status: challenge.status,
        verificationMethod: challenge.verificationMethod,
        attempts: challenge.attempts,
        maxAttempts: challenge.maxAttempts,
        remainingAttempts: Math.max(0, challenge.maxAttempts - challenge.attempts),
        expiresAt: challenge.expiresAt.toISOString(),
        isExpired,
        handoverLocation: challenge.handoverLocation,
        confirmedAt: challenge.confirmedAt ? challenge.confirmedAt.toISOString() : null,
        claimantName: challenge.claim.claimant.name,
        finderName: challenge.claim.item.reporter.name,
        userRoleInHandover: isClaimant ? 'claimant' : isFinder ? 'finder' : 'moderator',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
