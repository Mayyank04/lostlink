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

    const search = searchParams.get('search')?.trim() || '';
    const action = searchParams.get('action')?.trim();
    const resourceType = searchParams.get('resourceType')?.trim();
    const rawPage = parseInt(searchParams.get('page') || '1', 10);
    const rawLimit = parseInt(searchParams.get('limit') || '25', 10);
    const page = Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1;
    const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 25;
    const skip = (page - 1) * limit;

    const where: Record<string, unknown> = {
      ...(collegeId ? { collegeId } : {}),
    };
    if (action && action !== 'ALL') {
      where.action = action;
    }
    if (resourceType && resourceType !== 'ALL') {
      where.resourceType = resourceType;
    }
    if (search) {
      where.OR = [
        { action: { contains: search, mode: 'insensitive' } },
        { resourceType: { contains: search, mode: 'insensitive' } },
        { resourceId: { contains: search, mode: 'insensitive' } },
        { actor: { name: { contains: search, mode: 'insensitive' } } },
        { actor: { email: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const [total, logs] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        skip,
        take: limit,
        include: {
          actor: { select: { id: true, name: true, email: true, role: true } },
        },
        orderBy: { timestamp: 'desc' },
      }),
    ]);

    return NextResponse.json({
      success: true,
      logs: logs.map((l) => ({
        id: l.id,
        action: l.action,
        resourceType: l.resourceType,
        resourceId: l.resourceId,
        metadata: l.metadata,
        actor: l.actor,
        actorName: l.actor?.name || 'System',
        actorEmail: l.actor?.email || null,
        actorRole: l.actor?.role || null,
        timestamp: l.timestamp.toISOString(),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
