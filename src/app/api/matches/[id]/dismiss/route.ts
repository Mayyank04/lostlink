import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  hasCollegeMembership,
  isCollegeAdminFor,
  errorResponse,
} from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
        lostItem: { select: { reporterId: true, collegeId: true } },
        foundItem: { select: { reporterId: true, collegeId: true } },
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
        { error: 'You are not authorized to dismiss this match.' },
        { status: 403 }
      );
    }

    if (match.status === 'RESOLVED' || match.status === 'CLAIMED') {
      return NextResponse.json(
        { error: `Cannot dismiss a match that is already ${match.status}.` },
        { status: 400 }
      );
    }

    await prisma.match.update({
      where: { id },
      data: { status: 'DISMISSED' },
    });

    return NextResponse.json({
      success: true,
      message: 'Match dismissed.',
    });
  } catch (error) {
    return errorResponse(error);
  }
}
