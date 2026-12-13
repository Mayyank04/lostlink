import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { prisma } from '@/lib/db';
import { requireAuth, isCampusCustodyStaffFor, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { ClaimStatus, CustodyStatus, ItemStatus, HandoverStatus } from '@prisma/client';
import { verifyTokenHash } from '@/lib/handover/crypto';
import { z } from 'zod';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const handoverVerifySchema = z
  .object({
    claimId: z.string().trim().optional(),
    referenceNumber: z.string().trim().optional(),
    code: z.string().trim().min(4, 'Verification code is required').max(16),
    notes: z.string().trim().max(1000).optional(),
  })
  .refine((d) => Boolean(d.claimId || d.referenceNumber), {
    message: 'Claim ID or Claim Reference Number is required.',
  });

function timingSafeStringCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);

    const rate = await checkDistributedRateLimit(`admin-handover:${user.id}:${ip}`, 15, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many handover verification attempts. Please wait a few minutes.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = handoverVerifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Validation failed' },
        { status: 400 }
      );
    }

    const { claimId, referenceNumber, code, notes } = parsed.data;

    // Support passing a referenceNumber (CLM-...) in claimId field gracefully from older UI forms
    const normalizedRef = referenceNumber || (claimId?.startsWith('CLM-') ? claimId : undefined);
    const normalizedId = claimId && !claimId.startsWith('CLM-') ? claimId : undefined;

    const orFilters: Array<Record<string, string>> = [];
    if (normalizedId) orFilters.push({ id: normalizedId });
    if (normalizedRef) orFilters.push({ referenceNumber: normalizedRef });

    const claim = await prisma.claim.findFirst({
      where: { OR: orFilters },
      include: {
        item: { include: { college: true } },
        handoverChallenge: true,
        claimant: { select: { id: true, name: true, email: true } },
      },
    });

    if (!claim) {
      return NextResponse.json({ error: 'Claim record not found' }, { status: 404 });
    }

    if (!isCampusCustodyStaffFor(user, claim.item.collegeId)) {
      return NextResponse.json(
        { error: 'Verified campus security or administrative privileges for this institution are required.' },
        { status: 403 }
      );
    }

    if (
      claim.status !== ClaimStatus.HANDOVER_PENDING &&
      claim.status !== ClaimStatus.APPROVED
    ) {
      return NextResponse.json(
        { error: `Claim must be approved for handover before confirmation (current status: ${claim.status}).` },
        { status: 400 }
      );
    }

    if (claim.handoverChallenge) {
      if (claim.handoverChallenge.status !== HandoverStatus.PENDING) {
        return NextResponse.json(
          { error: `Handover challenge is not pending (status: ${claim.handoverChallenge.status}).` },
          { status: 400 }
        );
      }
      if (claim.handoverChallenge.expiresAt < new Date()) {
        await prisma.handoverChallenge.update({
          where: { id: claim.handoverChallenge.id },
          data: { status: HandoverStatus.EXPIRED },
        });
        return NextResponse.json(
          { error: 'Handover verification code has expired. Please regenerate a new code.' },
          { status: 400 }
        );
      }
    }

    let isValid = false;
    if (claim.handoverChallenge && verifyTokenHash(code, claim.handoverChallenge.codeHash)) {
      isValid = true;
    } else if (claim.handoverCode && timingSafeStringCompare(claim.handoverCode.trim(), code)) {
      isValid = true;
    }

    if (!isValid) {
      return NextResponse.json(
        { error: 'Invalid verification OTP code. Please verify the 6-digit code with the claimant.' },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      if (claim.handoverChallenge) {
        const updatedChallenge = await tx.handoverChallenge.updateMany({
          where: {
            id: claim.handoverChallenge.id,
            status: HandoverStatus.PENDING,
          },
          data: {
            status: HandoverStatus.CONFIRMED,
            confirmedByUserId: user.id,
            confirmedAt: new Date(),
          },
        });
        if (updatedChallenge.count === 0) {
          throw new Error('Handover challenge was already confirmed.');
        }
      }

      await tx.claim.update({
        where: { id: claim.id },
        data: {
          status: ClaimStatus.RETURNED,
          claimantConfirmed: true,
          finderConfirmed: true,
          handoverCode: null,
        },
      });

      await tx.item.update({
        where: { id: claim.itemId },
        data: { status: ItemStatus.RETURNED, custodyStatus: CustodyStatus.RETURNED_TO_OWNER },
      });

      await tx.match.updateMany({
        where: {
          OR: [{ lostItemId: claim.itemId }, { foundItemId: claim.itemId }],
          status: { in: ['ACTIVE', 'UNREVIEWED'] },
        },
        data: { status: 'RESOLVED' },
      });

      await tx.claimStatusHistory.create({
        data: {
          claimId: claim.id,
          fromStatus: claim.status,
          toStatus: ClaimStatus.RETURNED,
          actorId: user.id,
          notes: notes || 'Item return confirmed at campus custody desk.',
        },
      });

      await tx.notification.create({
        data: {
          userId: claim.claimantId,
          type: 'handover_completed',
          title: 'Handover Confirmed — Item Returned',
          message: `Your item "${claim.item.name}" has been verified and returned at the campus custody desk.`,
          resourceId: claim.id,
          linkUrl: `/claims/${claim.id}`,
        },
      });

      await tx.auditLog.create({
        data: {
          action: 'HANDOVER_CONFIRMED',
          actorId: user.id,
          collegeId: claim.item.collegeId,
          resourceType: 'CLAIM',
          resourceId: claim.id,
          metadata: JSON.stringify({
            itemReportNumber: claim.item.reportNumber,
            claimReference: claim.referenceNumber,
          }),
        },
      });
    });

    return NextResponse.json({
      success: true,
      message: `Item ${claim.item.name} (${claim.item.reportNumber}) has been returned and recorded.`,
      itemTitle: claim.item.name,
      reportNumber: claim.item.reportNumber,
      claimantName: claim.claimant.name,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
