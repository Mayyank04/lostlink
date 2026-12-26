import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import {
  requireAuth,
  requireCollegeAdmin,
  resolveAuthorizedAdminCollegeId,
  errorResponse,
} from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { UserRole } from '@prisma/client';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const moderationActionSchema = z.object({
  action: z.enum([
    'HIDE_ITEM',
    'RESTORE_ITEM',
    'DISMISS_ITEM_FLAG',
    'RESOLVE_MESSAGE_REPORT',
    'DISMISS_MESSAGE_REPORT',
  ]),
  targetId: z.string().min(1, 'Target ID is required'),
  flagId: z.string().optional(),
  notes: z.string().trim().max(500).optional(),
});

/**
 * GET /api/college-admin/moderation
 * Unified tenant-isolated moderation queue combining:
 *  1) Flagged Item Listings (ModerationAction targetType='ITEM', action='FLAG')
 *  2) Reported Chat Messages (MessageReport, strictly scoped per H-6)
 * Also supports `?collegeId=all` for PLATFORM_ADMIN cross-tenant oversight.
 */
export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const { searchParams } = new URL(req.url);
    const requestedCollegeId = searchParams.get('collegeId');
    const statusFilter = searchParams.get('status') || 'ALL';

    const collegeId = resolveAuthorizedAdminCollegeId(user, requestedCollegeId);

    const messageWhere = {
      ...(statusFilter !== 'ALL' && ['PENDING', 'RESOLVED', 'DISMISSED'].includes(statusFilter)
        ? { status: statusFilter }
        : {}),
      ...(collegeId
        ? {
            OR: [
              { message: { conversation: { collegeId } } },
              { message: { conversation: { item: { collegeId } } } },
              { message: { conversation: { claim: { item: { collegeId } } } } },
            ],
          }
        : {}),
    };

    const [rawFlags, resolvedFlagActions, reportedMessages] = await Promise.all([
      prisma.moderationAction.findMany({
        where: {
          targetType: 'ITEM',
          action: 'FLAG',
          ...(collegeId ? { collegeId } : {}),
        },
        include: {
          actor: { select: { id: true, name: true, email: true } },
          college: { select: { id: true, name: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
      prisma.moderationAction.findMany({
        where: {
          targetType: 'ITEM',
          action: { in: ['DISMISS_FLAG', 'HIDE', 'HIDE_REPORT'] },
          ...(collegeId ? { collegeId } : {}),
        },
        select: { targetId: true, action: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 200,
      }),
      prisma.messageReport.findMany({
        where: messageWhere,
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
        take: 100,
      }),
    ]);

    const itemIds = Array.from(new Set(rawFlags.map((f) => f.targetId)));
    const items =
      itemIds.length > 0
        ? await prisma.item.findMany({
            where: { id: { in: itemIds } },
            select: {
              id: true,
              reportNumber: true,
              name: true,
              type: true,
              status: true,
              isArchived: true,
              collegeId: true,
              college: { select: { id: true, name: true } },
              reporter: { select: { id: true, name: true, email: true } },
            },
          })
        : [];
    const itemMap = new Map(items.map((it) => [it.id, it]));

    const latestResolutionByItem = new Map<string, { action: string; createdAt: Date }>();
    for (const r of resolvedFlagActions) {
      if (!latestResolutionByItem.has(r.targetId)) {
        latestResolutionByItem.set(r.targetId, { action: r.action, createdAt: r.createdAt });
      }
    }

    const flaggedItems = rawFlags
      .map((f) => {
        const item = itemMap.get(f.targetId);
        let category = 'OTHER';
        try {
          const parsedMeta = f.metadata ? JSON.parse(f.metadata) : null;
          if (parsedMeta?.category) category = String(parsedMeta.category);
        } catch {
          // ignore malformed metadata
        }
        const resolution = latestResolutionByItem.get(f.targetId);
        const flagStatus =
          item?.isArchived
            ? 'RESOLVED'
            : resolution && resolution.createdAt >= f.createdAt
            ? resolution.action === 'DISMISS_FLAG'
              ? 'DISMISSED'
              : 'RESOLVED'
            : 'PENDING';

        return {
          id: f.id,
          itemId: f.targetId,
          category,
          reason: f.reason,
          status: flagStatus,
          flaggedBy: f.actor,
          collegeName: item?.college?.name || f.college?.name || null,
          item: item
            ? {
                id: item.id,
                reportNumber: item.reportNumber,
                name: item.name,
                type: item.type,
                status: item.status,
                isArchived: item.isArchived,
                reporter: item.reporter,
              }
            : null,
          createdAt: f.createdAt.toISOString(),
        };
      })
      .filter((entry) =>
        statusFilter === 'ALL' ? true : entry.status === statusFilter
      );

    return NextResponse.json({
      success: true,
      collegeId: collegeId || 'all',
      flaggedItems,
      reportedMessages: reportedMessages.map((r) => ({
        id: r.id,
        reason: r.reason,
        status: r.status,
        createdAt: r.createdAt.toISOString(),
        reporter: r.reporter,
        message: {
          id: r.message.id,
          content: r.message.content,
          sender: r.message.sender,
          conversation: r.message.conversation,
        },
      })),
      counts: {
        pendingFlags: flaggedItems.filter((f) => f.status === 'PENDING').length,
        pendingMessageReports: reportedMessages.filter((m) => m.status === 'PENDING').length,
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `admin-mutate:${user.id}:${getClientIp(req)}`,
      60,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const body = await req.json().catch(() => null);
    const parsed = moderationActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid moderation payload.' },
        { status: 400 }
      );
    }

    const { action, targetId, notes } = parsed.data;

    if (action === 'RESOLVE_MESSAGE_REPORT' || action === 'DISMISS_MESSAGE_REPORT') {
      const report = await prisma.messageReport.findUnique({
        where: { id: targetId },
        include: {
          message: {
            include: {
              conversation: {
                include: {
                  item: { select: { collegeId: true } },
                  claim: { include: { item: { select: { collegeId: true } } } },
                },
              },
            },
          },
        },
      });
      if (!report) {
        return NextResponse.json({ error: 'Message report not found.' }, { status: 404 });
      }

      const collegeId =
        report.message.conversation.collegeId ||
        report.message.conversation.claim?.item.collegeId ||
        report.message.conversation.item?.collegeId;

      if (user.role !== UserRole.PLATFORM_ADMIN && !collegeId) {
        return NextResponse.json(
          { error: 'Unauthorized to moderate reports outside your institution.' },
          { status: 403 }
        );
      }
      requireCollegeAdmin(user, collegeId || undefined);

      const nextStatus = action === 'RESOLVE_MESSAGE_REPORT' ? 'RESOLVED' : 'DISMISSED';

      const updated = await prisma.$transaction(async (tx) => {
        const res = await tx.messageReport.update({
          where: { id: report.id },
          data: { status: nextStatus },
        });
        await tx.moderationAction.create({
          data: {
            actorId: user.id,
            collegeId: collegeId || null,
            targetType: 'MESSAGE',
            targetId: report.messageId,
            action: nextStatus === 'RESOLVED' ? 'WARN' : 'RESTORE',
            reason: notes || `Message report marked ${nextStatus.toLowerCase()}`,
            metadata: JSON.stringify({ reportId: report.id }),
          },
        });
        await tx.auditLog.create({
          data: {
            actorId: user.id,
            collegeId: collegeId || null,
            action: `MESSAGE_REPORT_${nextStatus}`,
            resourceType: 'MESSAGE_REPORT',
            resourceId: report.id,
            metadata: JSON.stringify({ notes: notes || null }),
          },
        });
        return res;
      });

      return NextResponse.json({
        success: true,
        message: `Message report marked ${nextStatus.toLowerCase()}.`,
        report: updated,
      });
    }

    // Item listing moderation (HIDE_ITEM / RESTORE_ITEM / DISMISS_ITEM_FLAG)
    const item = await prisma.item.findUnique({ where: { id: targetId } });
    if (!item) {
      return NextResponse.json({ error: 'Item report not found.' }, { status: 404 });
    }
    requireCollegeAdmin(user, item.collegeId);

    const result = await prisma.$transaction(async (tx) => {
      if (action === 'HIDE_ITEM' || action === 'RESTORE_ITEM') {
        await tx.item.update({
          where: { id: item.id },
          data: { isArchived: action === 'HIDE_ITEM' },
        });
      }

      const mod = await tx.moderationAction.create({
        data: {
          actorId: user.id,
          collegeId: item.collegeId,
          targetType: 'ITEM',
          targetId: item.id,
          action:
            action === 'HIDE_ITEM'
              ? 'HIDE'
              : action === 'RESTORE_ITEM'
              ? 'RESTORE'
              : 'DISMISS_FLAG',
          reason:
            notes ||
            (action === 'HIDE_ITEM'
              ? 'Listing hidden after moderation review.'
              : action === 'RESTORE_ITEM'
              ? 'Listing restored by administrator.'
              : 'Flag reviewed and dismissed.'),
          metadata: JSON.stringify({ reportNumber: item.reportNumber }),
        },
      });

      await tx.auditLog.create({
        data: {
          actorId: user.id,
          collegeId: item.collegeId,
          action: `MODERATION_${action}`,
          resourceType: 'Item',
          resourceId: item.id,
          metadata: JSON.stringify({
            reportNumber: item.reportNumber,
            notes: notes || null,
          }),
        },
      });

      return mod;
    });

    return NextResponse.json({
      success: true,
      message:
        action === 'HIDE_ITEM'
          ? `Listing ${item.reportNumber} hidden from campus discovery.`
          : action === 'RESTORE_ITEM'
          ? `Listing ${item.reportNumber} restored.`
          : `Flag on ${item.reportNumber} dismissed.`,
      moderationAction: result,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
