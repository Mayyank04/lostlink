import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  requireCollegeMembership,
  isCollegeAdminFor,
  isCampusCustodyStaffFor,
  errorResponse,
} from '@/lib/auth/tenant';
import { decryptEvidence } from '@/lib/crypto/evidenceEncryption';
import { triggerMatchingEngineForItem } from '@/lib/matching/matchEngine';
import { CustodyStatus, ItemStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updateItemSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().min(5).max(2000).optional(),
  status: z.enum(['OPEN', 'CLAIM_PENDING', 'RETURNED', 'CLOSED']).optional(),
  custodyStatus: z
    .enum([
      'WITH_FINDER',
      'DEPOSITED_SECURITY_DESK',
      'DEPOSITED_LOST_FOUND_OFFICE',
      'RETURNED_TO_OWNER',
    ])
    .optional(),
  locationDescription: z.string().trim().min(2).max(200).optional(),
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
        description: item.description,
        dateIncident: item.occurredAt.toISOString(),
        locationDescription: item.locationBuilding,
        status: item.status,
        custodyStatus: item.custodyStatus,
        finderQuestions: item.finderQuestions ? JSON.parse(item.finderQuestions) : [],
        depositedWithOffice: item.depositedWithOffice,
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
    const { id } = await params;

    const existing = await prisma.item.findUnique({ where: { id } });
    if (!existing || existing.isArchived) {
      return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    }

    const isOwner = user.id === existing.reporterId;
    const isAdmin = isCollegeAdminFor(user, existing.collegeId);
    const isCustodyStaff = isCampusCustodyStaffFor(user, existing.collegeId);

    if (!isOwner && !isAdmin && !isCustodyStaff) {
      return NextResponse.json(
        { error: 'You are not authorized to update this item report' },
        { status: 403 }
      );
    }

    const body = await req.json().catch(() => null);
    const result = updateItemSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Invalid update parameters' },
        { status: 400 }
      );
    }

    const updateData: Record<string, unknown> = {};
    let shouldRematch = false;
    if (result.data.title && (isOwner || isAdmin)) {
      updateData.name = result.data.title;
      shouldRematch = true;
    }
    if (result.data.description && (isOwner || isAdmin)) {
      updateData.description = result.data.description;
      shouldRematch = true;
    }
    if (result.data.locationDescription && (isOwner || isAdmin)) {
      updateData.locationBuilding = result.data.locationDescription;
      shouldRematch = true;
    }
    if (result.data.custodyStatus) {
      if (result.data.custodyStatus === CustodyStatus.RETURNED_TO_OWNER && !isAdmin && !isCustodyStaff) {
        return NextResponse.json(
          { error: 'Only verified handover completion or campus security staff can mark an item returned.' },
          { status: 403 }
        );
      }
      updateData.custodyStatus = result.data.custodyStatus;
      updateData.depositedWithOffice =
        result.data.custodyStatus === CustodyStatus.DEPOSITED_SECURITY_DESK ||
        result.data.custodyStatus === CustodyStatus.DEPOSITED_LOST_FOUND_OFFICE;
    }

    if (result.data.status) {
      if (!isAdmin) {
        if (existing.status === ItemStatus.RETURNED || existing.status === ItemStatus.CLAIM_PENDING) {
          return NextResponse.json(
            {
              error:
                'Cannot change status while an active claim is pending or after the item has been returned.',
            },
            { status: 403 }
          );
        }
        if (result.data.status === ItemStatus.RETURNED || result.data.status === ItemStatus.CLAIM_PENDING) {
          return NextResponse.json(
            {
              error:
                'Directly setting RETURNED or CLAIM_PENDING is not permitted. Use the verified claim and handover workflow.',
            },
            { status: 403 }
          );
        }
      }
      updateData.status = result.data.status;
    }

    const updated = await prisma.$transaction(async (tx) => {
      const item = await tx.item.update({
        where: { id },
        data: updateData,
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: existing.collegeId,
          action: 'ITEM_UPDATED',
          resourceType: 'ITEM',
          resourceId: id,
          metadata: JSON.stringify({ updatedFields: Object.keys(updateData), updatedByRole: user.role }),
        },
      });

      return item;
    });

    // Automatically re-run bounded matching when relevant item details change on an active report
    if (shouldRematch && (updated.status === ItemStatus.OPEN || updated.status === ItemStatus.POTENTIAL_MATCH)) {
      await triggerMatchingEngineForItem(updated.id).catch(() => {});
    }

    return NextResponse.json({
      message: 'Item updated successfully',
      item: {
        id: updated.id,
        reportNumber: updated.reportNumber,
        title: updated.name,
        description: updated.description,
        locationDescription: updated.locationBuilding,
        status: updated.status,
        custodyStatus: updated.custodyStatus,
        depositedWithOffice: updated.depositedWithOffice,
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
    const { id } = await params;

    const existing = await prisma.item.findUnique({ where: { id } });
    if (!existing || existing.isArchived) {
      return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    }

    const isOwner = user.id === existing.reporterId;
    const isAdmin = isCollegeAdminFor(user, existing.collegeId);

    if (!isOwner && !isAdmin) {
      return NextResponse.json(
        { error: 'You do not have permission to close this report' },
        { status: 403 }
      );
    }

    if (!isAdmin && existing.status === ItemStatus.RETURNED) {
      return NextResponse.json(
        { error: 'Returned reports cannot be closed by students.' },
        { status: 400 }
      );
    }

    await prisma.$transaction([
      prisma.item.update({
        where: { id },
        data: { status: ItemStatus.CLOSED, isArchived: true },
      }),
      prisma.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: existing.collegeId,
          action: 'ITEM_CLOSED',
          resourceType: 'ITEM',
          resourceId: id,
        },
      }),
    ]);

    return NextResponse.json({ message: 'Item report closed successfully' });
  } catch (error) {
    return errorResponse(error);
  }
}
