import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  requireCollegeMembership,
  isCollegeAdminFor,
  errorResponse,
} from '@/lib/auth/tenant';
import { decryptEvidence } from '@/lib/crypto/evidenceEncryption';
import {
  itemService,
  extractTimeIncident,
  safeParseStringArray,
} from '@/server/services/item.service';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { assertNotInMaintenanceMode } from '@/lib/config/platformSettings';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updateItemSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  category: z.string().trim().min(2).max(64).optional(),
  brand: z.string().trim().max(80).optional().nullable(),
  color: z.string().trim().max(64).optional().nullable(),
  secondaryColor: z.string().trim().max(64).optional().nullable(),
  description: z.string().trim().min(5).max(2000).optional(),
  dateIncident: z.string().min(4).optional(),
  timeIncident: z.string().max(32).optional().nullable(),
  campusId: z.string().optional().nullable(),
  locationId: z.string().optional().nullable(),
  locationDescription: z.string().trim().min(2).max(200).optional(),
  locationSpecifics: z.string().trim().max(200).optional().nullable(),
  officeLocationNotes: z.string().trim().max(300).optional().nullable(),
  finderQuestions: z.array(z.string().trim().min(3).max(240)).max(3).optional().nullable(),
  status: z.enum(['OPEN', 'CLAIM_PENDING', 'RETURNED', 'CLOSED']).optional(),
  custodyStatus: z
    .enum([
      'WITH_FINDER',
      'DEPOSITED_SECURITY_DESK',
      'DEPOSITED_LOST_FOUND_OFFICE',
      'RETURNED_TO_OWNER',
    ])
    .optional(),
  depositedWithOffice: z.boolean().optional(),
  images: z
    .array(
      z.object({
        url: z.string().min(1).max(1024),
        objectKey: z.string().max(512).optional(),
        isPrimary: z.boolean().default(false),
      })
    )
    .max(6)
    .optional(),
  privateEvidence: z
    .array(
      z.object({
        evidenceType: z.string().trim().min(1).max(80),
        description: z.string().trim().max(1000).optional().nullable(),
        fileUrl: z.string().max(1024).optional().nullable(),
      })
    )
    .max(6)
    .optional(),
});

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const { id } = await params;

    const item = await prisma.item.findUnique({
      where: { id },
      include: {
        college: { select: { id: true, name: true, slug: true } },
        campus: { select: { id: true, name: true, code: true, lostFoundDeskRoom: true } },
        location: { select: { id: true, name: true, building: true, floorLabel: true } },
        reporter: { select: { id: true, name: true, email: true } },
        images: {
          where: { visibility: 'PUBLIC' },
          select: { id: true, url: true, objectKey: true, visibility: true },
        },
        privateEvidence: true,
        claims: {
          include: {
            claimant: { select: { id: true, name: true, email: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!item || (item.isArchived && !isCollegeAdminFor(user, item.collegeId))) {
      return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    }

    // STRICT TENANT ISOLATION: Caller must belong to item.collegeId (or be Platform Admin)
    requireCollegeMembership(user, item.collegeId);

    const isOwner = user.id === item.reporterId;
    const isAdmin = isCollegeAdminFor(user, item.collegeId);
    const canViewEvidence = isOwner || isAdmin;

    let parsedEvidence: unknown = null;
    if (canViewEvidence && item.privateEvidence) {
      parsedEvidence = decryptEvidence(item.privateEvidence.encryptedEvidence);
    }

    return NextResponse.json({
      item: {
        id: item.id,
        reportNumber: item.reportNumber,
        type: item.type,
        title: item.name,
        category: item.category,
        brand: item.brand,
        color: item.color,
        secondaryColor: item.secondaryColor,
        description: item.description,
        dateIncident: item.occurredAt.toISOString(),
        timeIncident: extractTimeIncident(item.occurredAt),
        locationId: item.locationId,
        locationName: item.location?.name || null,
        locationDescription: item.locationBuilding,
        locationSpecifics: item.locationSpecifics,
        status: item.status,
        custodyStatus: item.custodyStatus,
        finderQuestions: safeParseStringArray(item.finderQuestions),
        depositedWithOffice: item.depositedWithOffice,
        officeLocationNotes: item.officeLocationNotes,
        collegeId: item.collegeId,
        collegeName: item.college.name,
        campusId: item.campusId,
        campusName: item.campus?.name || null,
        custodyDesk: item.campus?.lostFoundDeskRoom || null,
        reporterId: item.reporterId,
        reporterName: item.reporter.name,
        reporterEmail: isAdmin ? item.reporter.email : null,
        primaryImage: item.images[0]?.url || null,
        images: item.images.map((img) => img.url),
        imageDetails: item.images.map((img) => ({
          id: img.id,
          url: img.url,
          objectKey: img.objectKey,
        })),
        privateEvidence: parsedEvidence,
        claims: canViewEvidence
          ? item.claims.map((c) => ({
              id: c.id,
              referenceNumber: c.referenceNumber,
              claimantId: c.claimantId,
              claimantName: c.claimant.name,
              claimantEmail: isAdmin ? c.claimant.email : null,
              status: c.status,
              verificationNotes: c.additionalProofNotes,
              createdAt: c.createdAt.toISOString(),
            }))
          : [],
        createdAt: item.createdAt.toISOString(),
        updatedAt: item.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `item-mutate:${user.id}:${getClientIp(req)}`,
      30,
      10 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    await assertNotInMaintenanceMode(user);
    const { id } = await params;

    const body = await req.json().catch(() => null);
    const result = updateItemSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Invalid update parameters' },
        { status: 400 }
      );
    }

    const updated = await itemService.updateReport(user, id, result.data);

    return NextResponse.json({
      message: 'Item updated successfully',
      item: {
        id: updated.id,
        reportNumber: updated.reportNumber,
        type: updated.type,
        title: updated.name,
        category: updated.category,
        brand: updated.brand,
        color: updated.color,
        secondaryColor: updated.secondaryColor,
        description: updated.description,
        dateIncident: updated.occurredAt.toISOString(),
        timeIncident: extractTimeIncident(updated.occurredAt),
        collegeId: updated.collegeId,
        campusId: updated.campusId,
        locationId: updated.locationId,
        locationDescription: updated.locationBuilding,
        locationSpecifics: updated.locationSpecifics,
        status: updated.status,
        custodyStatus: updated.custodyStatus,
        depositedWithOffice: updated.depositedWithOffice,
        officeLocationNotes: updated.officeLocationNotes,
        finderQuestions: safeParseStringArray(updated.finderQuestions),
        reporterId: updated.reporterId,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `item-mutate:${user.id}:${getClientIp(req)}`,
      30,
      10 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const { id } = await params;

    await itemService.archiveItem(user, id);

    return NextResponse.json({ message: 'Item report closed successfully' });
  } catch (error) {
    return errorResponse(error);
  }
}
