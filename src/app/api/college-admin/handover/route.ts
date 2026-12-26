import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, isCampusCustodyStaffFor, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { handoverService } from '@/server/services/handover.service';
import { HandoverStatus } from '@prisma/client';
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

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);

    const rate = await checkDistributedRateLimit(
      `admin-handover:${user.id}:${ip}`,
      15,
      10 * 60 * 1000
    );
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
    const normalizedRef = referenceNumber || (claimId?.startsWith('CLM-') ? claimId : undefined);
    const normalizedId = claimId && !claimId.startsWith('CLM-') ? claimId : undefined;

    const orFilters: Array<Record<string, string>> = [];
    if (normalizedId) orFilters.push({ id: normalizedId });
    if (normalizedRef) orFilters.push({ referenceNumber: normalizedRef });

    const claimRecord = await prisma.claim.findFirst({
      where: { OR: orFilters },
      select: { id: true, item: { select: { collegeId: true } } },
    });

    if (!claimRecord) {
      return NextResponse.json({ error: 'Claim record not found' }, { status: 404 });
    }

    if (!isCampusCustodyStaffFor(user, claimRecord.item.collegeId)) {
      return NextResponse.json(
        {
          error:
            'Verified campus security or administrative privileges for this institution are required.',
        },
        { status: 403 }
      );
    }

    const confirmed = await handoverService.confirmHandover(user, {
      claimIdOrChallengeId: claimRecord.id,
      referenceNumber: normalizedRef,
      code,
      notes: notes || 'Item return confirmed at campus custody desk.',
    });

    return NextResponse.json({
      success: true,
      message: `Item ${confirmed.itemTitle} (${confirmed.itemReportNumber}) has been returned and recorded.`,
      itemTitle: confirmed.itemTitle,
      reportNumber: confirmed.itemReportNumber,
      claimantName: confirmed.claimantName,
      handover: {
        id: confirmed.challengeId,
        claimId: confirmed.claimId,
        status: HandoverStatus.CONFIRMED,
        confirmedAt: confirmed.confirmedAt,
      },
      claim: {
        id: confirmed.claimId,
        referenceNumber: confirmed.claimRef,
        status: confirmed.claimStatus,
      },
      item: {
        id: confirmed.itemId,
        reportNumber: confirmed.itemReportNumber,
        status: confirmed.itemStatus,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
