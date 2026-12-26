import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  requireCollegeAdmin,
  requireCampusCustodyStaff,
  getHighestInstitutionalRoleFor,
  errorResponse,
} from '@/lib/auth/tenant';
import { decryptEvidence, decryptHandoverCode } from '@/lib/crypto/evidenceEncryption';
import { claimService } from '@/server/services/claim.service';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { ClaimStatus, HandoverStatus, UserRole } from '@prisma/client';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const reviewClaimSchema = z
  .object({
    action: z.enum(['REQUEST_EVIDENCE']).optional(),
    status: z
      .enum([
        ClaimStatus.UNDER_REVIEW,
        ClaimStatus.APPROVED,
        ClaimStatus.REJECTED,
        ClaimStatus.DISPUTED,
        ClaimStatus.CANCELLED,
      ])
      .optional(),
    notes: z.string().trim().max(1000).optional(),
    rejectionReason: z.string().trim().max(1000).optional(),
    handoverLocation: z.string().trim().max(200).optional(),
  })
  .refine((d) => Boolean(d.action || d.status), {
    message: 'Either action or status is required.',
  });

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const claim = await prisma.claim.findUnique({
      where: { id },
      include: {
        item: {
          include: {
            college: { select: { id: true, name: true, slug: true } },
            campus: { select: { id: true, name: true, lostFoundDeskRoom: true } },
            location: true,
            images: { where: { visibility: 'PUBLIC' }, select: { id: true, url: true } },
            reporter: { select: { id: true, name: true, email: true } },
          },
        },
        claimant: { select: { id: true, name: true, email: true, department: true } },
        statusHistory: {
          include: { actor: { select: { name: true } } },
          orderBy: { createdAt: 'desc' },
        },
        handoverChallenge: {
          select: {
            id: true,
            status: true,
            attempts: true,
            maxAttempts: true,
            expiresAt: true,
            confirmedAt: true,
            handoverLocation: true,
          },
        },
      },
    });

    if (!claim) {
      return NextResponse.json({ error: 'Claim not found' }, { status: 404 });
    }

    // A-4 FIX: Allows CAMPUS_SECURITY to inspect desk handover details while redacting private proof & OTP
    requireCampusCustodyStaff(user, claim.item.collegeId);
    const viewerRole = getHighestInstitutionalRoleFor(user, claim.item.collegeId);
    const isSecurityOnly = viewerRole === UserRole.CAMPUS_SECURITY;

    const parsedEvidence =
      !isSecurityOnly && claim.privateEvidenceReference
        ? decryptEvidence(claim.privateEvidenceReference)
        : null;

    const activeChallenge =
      claim.handoverChallenge &&
      claim.handoverChallenge.status === HandoverStatus.PENDING &&
      claim.handoverChallenge.expiresAt > new Date() &&
      claim.handoverChallenge.attempts < claim.handoverChallenge.maxAttempts;

    return NextResponse.json({
      success: true,
      claim: {
        id: claim.id,
        referenceNumber: claim.referenceNumber,
        status: claim.status,
        linkedLostItemId: claim.linkedLostItemId,
        item: claim.item,
        claimant: claim.claimant,
        evidence: parsedEvidence,
        additionalProofNotes: isSecurityOnly ? null : claim.additionalProofNotes,
        rejectionReason: claim.rejectionReason,
        handoverLocation: claim.handoverLocation,
        handoverCode:
          !isSecurityOnly && activeChallenge && claim.status === ClaimStatus.HANDOVER_PENDING
            ? decryptHandoverCode(claim.handoverCode)
            : null,
        handoverChallenge: claim.handoverChallenge
          ? {
              id: claim.handoverChallenge.id,
              status: claim.handoverChallenge.status,
              attempts: claim.handoverChallenge.attempts,
              maxAttempts: claim.handoverChallenge.maxAttempts,
              expiresAt: claim.handoverChallenge.expiresAt.toISOString(),
              confirmedAt: claim.handoverChallenge.confirmedAt
                ? claim.handoverChallenge.confirmedAt.toISOString()
                : null,
              handoverLocation: claim.handoverChallenge.handoverLocation,
            }
          : null,
        statusHistory: claim.statusHistory,
        createdAt: claim.createdAt.toISOString(),
        updatedAt: claim.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const { id } = await params;

    const existing = await prisma.claim.findUnique({
      where: { id },
      select: { id: true, item: { select: { collegeId: true } } },
    });

    if (!existing) {
      return NextResponse.json({ error: 'Claim not found' }, { status: 404 });
    }

    requireCollegeAdmin(user, existing.item.collegeId);

    const body = await req.json().catch(() => null);
    const parsed = reviewClaimSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message || 'Validation failed',
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const { action, status, notes, rejectionReason, handoverLocation } = parsed.data;

    const updated =
      action === 'REQUEST_EVIDENCE'
        ? await claimService.requestAdditionalEvidence(
            user,
            id,
            notes || 'Campus administrator requested additional ownership verification details.'
          )
        : await claimService.reviewClaim(user, id, {
            decision: status!,
            reviewNotes: notes,
            reasonCode: rejectionReason,
            handoverLocation,
          });

    return NextResponse.json({
      success: true,
      message:
        action === 'REQUEST_EVIDENCE'
          ? 'Additional ownership proof requested from claimant.'
          : `Claim status updated to ${updated.status}`,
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
  } catch (error) {
    return errorResponse(error);
  }
}
