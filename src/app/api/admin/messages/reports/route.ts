import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  resolveAuthorizedAdminCollegeId,
  isCollegeAdminFor,
  errorResponse,
} from '@/lib/auth/tenant';
import { UserRole } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const resolveReportSchema = z.object({
  reportId: z.string().min(1),
  status: z.enum(['RESOLVED', 'DISMISSED']),
});

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const requestedCollegeId = searchParams.get('collegeId');
    const collegeId = resolveAuthorizedAdminCollegeId(user, requestedCollegeId);

    // STRICT TENANT SCOPING: College admins only see reported messages from their own institution
    const whereClause = collegeId
      ? {
          OR: [
            { message: { conversation: { collegeId } } },
            { message: { conversation: { item: { collegeId } } } },
            { message: { sender: { memberships: { some: { collegeId } } } } },
          ],
        }
      : {};

    const reports = await prisma.messageReport.findMany({
      where: whereClause,
      include: {
        reporter: { select: { id: true, name: true, email: true } },
        message: {
          include: {
            sender: { select: { id: true, name: true, email: true } },
            conversation: {
              select: {
                id: true,
                title: true,
                collegeId: true,
                claimId: true,
                itemId: true,
              },
            },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return NextResponse.json({ reports });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = await req.json().catch(() => null);
    const parsed = resolveReportSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Valid reportId and status required' }, { status: 400 });
    }

    const report = await prisma.messageReport.findUnique({
      where: { id: parsed.data.reportId },
      include: {
        message: {
          include: {
            conversation: {
              include: { item: { select: { collegeId: true } } },
            },
          },
        },
      },
    });

    if (!report) {
      return NextResponse.json({ error: 'Message report not found' }, { status: 404 });
    }

    const collegeId =
      report.message.conversation.collegeId || report.message.conversation.item?.collegeId;
    if (user.role !== UserRole.PLATFORM_ADMIN) {
      if (!collegeId || !isCollegeAdminFor(user, collegeId)) {
        return NextResponse.json(
          { error: 'Unauthorized to moderate reports outside your institution.' },
          { status: 403 }
        );
      }
    }

    const updated = await prisma.$transaction(async (tx) => {
      const r = await tx.messageReport.update({
        where: { id: report.id },
        data: { status: parsed.data.status },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: collegeId || null,
          action: `MESSAGE_REPORT_${parsed.data.status}`,
          resourceType: 'MESSAGE_REPORT',
          resourceId: report.id,
        },
      });

      return r;
    });

    return NextResponse.json({ success: true, report: updated });
  } catch (error) {
    return errorResponse(error);
  }
}
