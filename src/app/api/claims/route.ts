import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  getAdminCollegeIds,
  getVerifiedCollegeIds,
  isCollegeAdminFor,
  errorResponse,
} from '@/lib/auth/tenant';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { assertNotInMaintenanceMode } from '@/lib/config/platformSettings';
import { claimService } from '@/server/services/claim.service';
import { ClaimStatus, UserRole } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const VALID_CLAIM_STATUSES = new Set<string>(Object.values(ClaimStatus));

const createClaimSchema = z.object({
  itemId: z.string().min(1, 'Item ID is required'),
  linkedLostItemId: z.string().optional().nullable(),
  verificationNotes: z.string().trim().min(5, 'Please provide ownership verification details').max(2000),
  evidenceDetails: z.record(z.string(), z.any()).optional(),
  evidenceFileUrl: z.string().max(1024).optional().nullable(),
});

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const collegeId = searchParams.get('collegeId');
    const statusParam = searchParams.get('status');
    const rawLimit = parseInt(searchParams.get('limit') || '50', 10);
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 50;

    const isPlatformAdmin = user.role === UserRole.PLATFORM_ADMIN;
    const adminCollegeIds = getAdminCollegeIds(user);
    const isCollegeAdmin = adminCollegeIds.length > 0;
    const verifiedCollegeIds = getVerifiedCollegeIds(user);

    const whereClause: Record<string, unknown> = {};

    if (isPlatformAdmin) {
      if (collegeId && collegeId !== 'all') whereClause.item = { collegeId };
    } else if (isCollegeAdmin) {
      if (collegeId && collegeId !== 'all') {
        if (!adminCollegeIds.includes(collegeId)) {
          return NextResponse.json(
            { error: 'Access denied: Cross-institution claim access is prohibited.' },
            { status: 403 }
          );
        }
        whereClause.item = { collegeId };
      } else {
        whereClause.OR = [
          { item: { collegeId: { in: adminCollegeIds } } },
          ...(verifiedCollegeIds.length > 0
            ? [
                { claimantId: user.id, item: { collegeId: { in: verifiedCollegeIds } } },
                { item: { reporterId: user.id, collegeId: { in: verifiedCollegeIds } } },
              ]
            : []),
        ];
      }
    } else {
      if (verifiedCollegeIds.length === 0) {
        return NextResponse.json({ claims: [] });
      }
      whereClause.AND = [
        { item: { collegeId: { in: verifiedCollegeIds } } },
        {
          OR: [
            { claimantId: user.id },
            { item: { reporterId: user.id } },
          ],
        },
      ];
    }

    if (statusParam && VALID_CLAIM_STATUSES.has(statusParam)) {
      whereClause.status = statusParam as ClaimStatus;
    }

    const claims = await prisma.claim.findMany({
      where: whereClause,
      include: {
        claimant: { select: { id: true, name: true, email: true } },
        item: {
          include: {
            college: { select: { id: true, name: true } },
            campus: { select: { id: true, name: true } },
            images: { where: { visibility: 'PUBLIC' }, take: 1 },
            reporter: { select: { id: true, name: true } },
          },
        },
        handoverChallenge: { select: { id: true, status: true, expiresAt: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });

    const formatted = claims.map((c) => {
      const canSeeClaimantEmail =
        isPlatformAdmin || isCollegeAdminFor(user, c.item.collegeId) || c.claimantId === user.id;
      return {
        id: c.id,
        referenceNumber: c.referenceNumber,
        itemId: c.itemId,
        itemReportNumber: c.item.reportNumber,
        itemTitle: c.item.name,
        itemCategory: c.item.category,
        itemImageUrl: c.item.images[0]?.url || null,
        collegeId: c.item.collegeId,
        collegeName: c.item.college.name,
        campusName: c.item.campus?.name || null,
        locationBuilding: c.item.locationBuilding || null,
        claimantId: c.claimantId,
        claimantName: c.claimant.name,
        claimantEmail: canSeeClaimantEmail ? c.claimant.email : null,
        reporterId: c.item.reporterId,
        reporterName: c.item.reporter.name,
        status: c.status,
        verificationNotes: c.additionalProofNotes,
        hasHandoverChallenge: Boolean(c.handoverChallenge),
        handoverStatus: c.handoverChallenge?.status || null,
        createdAt: c.createdAt.toISOString(),
        updatedAt: c.updatedAt.toISOString(),
      };
    });

    return NextResponse.json({ claims: formatted });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    await assertNotInMaintenanceMode(user);
    const ip = getClientIp(req);

    const rate = await checkDistributedRateLimit(`create-claim:${user.id}:${ip}`, 10, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Claim service temporarily unavailable. Please try again shortly.'
            : 'Too many claim submissions. Please wait a few minutes.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = createClaimSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Invalid claim request' },
        { status: 400 }
      );
    }

    const createdClaim = await claimService.submitClaim(user, result.data);

    return NextResponse.json(
      {
        message: 'Ownership claim submitted successfully. The finder and campus custodians have been notified.',
        claim: {
          id: createdClaim.id,
          referenceNumber: createdClaim.referenceNumber,
          itemId: createdClaim.itemId,
          status: createdClaim.status,
          createdAt: createdClaim.createdAt.toISOString(),
        },
      },
      { status: 201 }
    );
  } catch (error) {
    return errorResponse(error);
  }
}
