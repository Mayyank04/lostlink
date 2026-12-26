import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  hasCollegeMembership,
  isCollegeAdminFor,
  errorResponse,
} from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { ItemStatus } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const CLOSED_ITEM_STATUSES = new Set<ItemStatus>([
  ItemStatus.RETURNED,
  ItemStatus.CLOSED,
  ItemStatus.RESOLVED,
]);

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `match-mutate:${user.id}:${getClientIp(req)}`,
      30,
      10 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const { id } = await params;

    const match = await prisma.match.findUnique({
      where: { id },
      include: {
        lostItem: { select: { id: true, reporterId: true, collegeId: true, status: true, isArchived: true } },
        foundItem: { select: { id: true, reporterId: true, collegeId: true, status: true, isArchived: true } },
      },
    });

    if (!match) {
      return NextResponse.json({ error: 'Match record not found' }, { status: 404 });
    }

    const isParty = match.lostItem.reporterId === user.id || match.foundItem.reporterId === user.id;
    const hasActiveMembership = hasCollegeMembership(user, match.lostItem.collegeId);
    const isAdmin = isCollegeAdminFor(user, match.lostItem.collegeId);

    if ((!isParty || !hasActiveMembership) && !isAdmin) {
      return NextResponse.json(
        { error: 'You are not authorized to restore this match.' },
        { status: 403 }
      );
    }

    if (match.status !== 'DISMISSED') {
      return NextResponse.json(
        { error: `Only dismissed matches can be restored (current status: ${match.status}).` },
        { status: 400 }
      );
    }

    if (
      match.lostItem.isArchived ||
      match.foundItem.isArchived ||
      CLOSED_ITEM_STATUSES.has(match.lostItem.status) ||
      CLOSED_ITEM_STATUSES.has(match.foundItem.status)
    ) {
      return NextResponse.json(
        { error: 'Cannot restore a match because one of the linked reports is already closed or returned.' },
        { status: 400 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.match.update({
        where: { id },
        data: { status: 'ACTIVE' },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: match.lostItem.collegeId,
          action: 'MATCH_RESTORED',
          resourceType: 'MATCH',
          resourceId: id,
          metadata: JSON.stringify({
            lostItemId: match.lostItem.id,
            foundItemId: match.foundItem.id,
          }),
        },
      });
    });

    return NextResponse.json({
      success: true,
      status: 'ACTIVE',
      message: 'Match restored to your active matches list.',
    });
  } catch (error) {
    return errorResponse(error);
  }
}
