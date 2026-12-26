import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/users/me/export
 * Privacy-by-design self-service JSON export of the authenticated user's own LostLink records.
 * Never exports password hashes, MFA secrets, or other students' private data.
 */
export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const rate = await checkDistributedRateLimit(`user-export:${user.id}`, 5, 60 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Export limit reached. You can request up to 5 data exports per hour.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const [
      profile,
      memberships,
      items,
      claims,
      sentMessages,
      notifications,
      preferences,
      pushDevices,
    ] = await Promise.all([
      prisma.user.findUnique({
        where: { id: user.id },
        select: {
          id: true,
          name: true,
          email: true,
          emailVerified: true,
          role: true,
          status: true,
          department: true,
          gradYear: true,
          isOnboarded: true,
          mfaEnabled: true,
          createdAt: true,
          lastLoginAt: true,
          studentProfile: {
            select: {
              studentIdNumber: true,
              course: true,
              department: true,
              batch: true,
              admissionYear: true,
              currentYear: true,
              section: true,
              completedAt: true,
            },
          },
        },
      }),
      prisma.collegeMembership.findMany({
        where: { userId: user.id },
        select: {
          id: true,
          status: true,
          verificationMethod: true,
          verifiedAt: true,
          createdAt: true,
          college: { select: { id: true, name: true, slug: true } },
        },
      }),
      prisma.item.findMany({
        where: { reporterId: user.id },
        select: {
          id: true,
          reportNumber: true,
          type: true,
          name: true,
          category: true,
          brand: true,
          color: true,
          description: true,
          locationBuilding: true,
          occurredAt: true,
          status: true,
          custodyStatus: true,
          isArchived: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.claim.findMany({
        where: { claimantId: user.id },
        select: {
          id: true,
          referenceNumber: true,
          itemId: true,
          status: true,
          handoverLocation: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.message.findMany({
        where: { senderId: user.id },
        take: 200,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          conversationId: true,
          content: true,
          attachmentMimeType: true,
          attachmentSize: true,
          createdAt: true,
        },
      }),
      prisma.notification.findMany({
        where: { userId: user.id },
        take: 100,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          type: true,
          title: true,
          message: true,
          isRead: true,
          createdAt: true,
        },
      }),
      prisma.notificationPreference.findUnique({
        where: { userId: user.id },
        select: {
          emailMatches: true,
          emailClaims: true,
          emailMessages: true,
          emailHandovers: true,
          emailMembership: true,
          pushEnabled: true,
        },
      }),
      prisma.pushSubscription.findMany({
        where: { userId: user.id },
        orderBy: { updatedAt: 'desc' },
        select: {
          id: true,
          userAgent: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
    ]);

    await prisma.auditLog.create({
      data: {
        actorId: user.id,
        action: 'USER_DATA_EXPORTED',
        resourceType: 'USER',
        resourceId: user.id,
      },
    });

    const payload = {
      exportedAt: new Date().toISOString(),
      platform: 'LostLink',
      profile,
      memberships,
      reports: items,
      claims,
      sentMessages: sentMessages.map((m) => ({
        id: m.id,
        conversationId: m.conversationId,
        content: m.content,
        hasAttachment: Boolean(m.attachmentMimeType),
        attachmentMimeType: m.attachmentMimeType,
        attachmentSize: m.attachmentSize,
        createdAt: m.createdAt,
      })),
      notifications,
      notificationPreferences: preferences,
      pushDevices,
    };

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': `attachment; filename="lostlink-data-export-${new Date().toISOString().slice(0, 10)}.json"`,
        'Cache-Control': 'no-store, private',
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
