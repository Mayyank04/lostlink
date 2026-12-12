import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  resolveAuthorizedAdminCollegeId,
  errorResponse,
} from '@/lib/auth/tenant';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const collegeId = resolveAuthorizedAdminCollegeId(user, searchParams.get('collegeId'));

    const logs = await prisma.auditLog.findMany({
      where: collegeId ? { collegeId } : {},
      include: {
        actor: { select: { id: true, name: true, email: true, role: true } },
      },
      orderBy: { timestamp: 'desc' },
      take: 50,
    });

    return NextResponse.json({
      success: true,
      logs: logs.map((l) => ({
        id: l.id,
        action: l.action,
        resourceType: l.resourceType,
        resourceId: l.resourceId,
        actorName: l.actor?.name || 'System',
        actorRole: l.actor?.role || null,
        timestamp: l.timestamp.toISOString(),
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
