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
    const requestedCollegeId = searchParams.get('collegeId');
    const collegeId = resolveAuthorizedAdminCollegeId(user, requestedCollegeId);

    const memberships = await prisma.collegeMembership.findMany({
      where: {
        ...(collegeId ? { collegeId } : {}),
      },
      include: {
        user: { select: { id: true, name: true, email: true, createdAt: true, role: true, status: true } },
        college: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return NextResponse.json({
      memberships: memberships.map((m) => ({
        id: m.id,
        userId: m.userId,
        userName: m.user.name,
        userEmail: m.user.email,
        collegeId: m.collegeId,
        collegeName: m.college.name,
        role: m.user.role,
        userStatus: m.user.status,
        status: m.status,
        verificationMethod: m.verificationMethod,
        verificationNotes: m.verificationNotes,
        studentIdentifier: m.studentIdentifier,
        verifiedAt: m.verifiedAt?.toISOString() || null,
        createdAt: m.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
