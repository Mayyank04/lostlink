import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { validateSafeUrl } from '@/lib/security/ssrf';
import { isWebPushConfigured } from '@/lib/notifications/webPush';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_PUSH_SUBSCRIPTIONS_PER_USER = 10;

const subscriptionSchema = z.object({
  endpoint: z.string().trim().url('Valid push endpoint URL is required').max(1024),
  keys: z.object({
    p256dh: z.string().trim().min(10).max(512),
    auth: z.string().trim().min(6).max(256),
  }),
});

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);
    const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null;
    const [count, pref] = await Promise.all([
      prisma.pushSubscription.count({ where: { userId: user.id } }),
      prisma.notificationPreference.findUnique({
        where: { userId: user.id },
        select: { pushEnabled: true },
      }),
    ]);

    return NextResponse.json({
      configured: Boolean(vapidPublicKey),
      deliveryConfigured: isWebPushConfigured(),
      vapidPublicKey,
      subscribed: count > 0,
      pushEnabled: pref?.pushEnabled ?? true,
      deviceCount: count,
      maxDevices: MAX_PUSH_SUBSCRIPTIONS_PER_USER,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`push-sub:${user.id}:${ip}`, 15, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Push notification service is temporarily unavailable.'
            : 'Too many browser push updates. Please wait a few minutes.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim()) {
      return NextResponse.json(
        { error: 'Web Push notifications are not configured on this deployment.' },
        { status: 503 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = subscriptionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid push subscription' },
        { status: 400 }
      );
    }

    const safeCheck = validateSafeUrl(parsed.data.endpoint, { allowedProtocols: ['https:'] });
    if (!safeCheck.safe) {
      return NextResponse.json({ error: 'Push endpoint must be a valid HTTPS URL.' }, { status: 400 });
    }

    const existingEndpoint = await prisma.pushSubscription.findUnique({
      where: { endpoint: parsed.data.endpoint },
      select: { id: true, userId: true, p256dh: true, auth: true },
    });

    if (
      existingEndpoint &&
      existingEndpoint.userId !== user.id &&
      existingEndpoint.p256dh === parsed.data.keys.p256dh &&
      existingEndpoint.auth === parsed.data.keys.auth
    ) {
      return NextResponse.json(
        { error: 'This browser push endpoint is already bound to another active session.' },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (tx) => {
      if (!existingEndpoint || existingEndpoint.userId !== user.id) {
        const userSubs = await tx.pushSubscription.findMany({
          where: { userId: user.id },
          orderBy: { updatedAt: 'desc' },
          select: { id: true },
        });
        if (userSubs.length >= MAX_PUSH_SUBSCRIPTIONS_PER_USER) {
          const toDelete = userSubs.slice(MAX_PUSH_SUBSCRIPTIONS_PER_USER - 1).map((s) => s.id);
          await tx.pushSubscription.deleteMany({
            where: { id: { in: toDelete }, userId: user.id },
          });
        }
      }

      await tx.pushSubscription.upsert({
        where: { endpoint: parsed.data.endpoint },
        update: {
          userId: user.id,
          p256dh: parsed.data.keys.p256dh,
          auth: parsed.data.keys.auth,
          userAgent: req.headers.get('user-agent')?.slice(0, 240) || null,
        },
        create: {
          userId: user.id,
          endpoint: parsed.data.endpoint,
          p256dh: parsed.data.keys.p256dh,
          auth: parsed.data.keys.auth,
          userAgent: req.headers.get('user-agent')?.slice(0, 240) || null,
        },
      });

      await tx.notificationPreference.upsert({
        where: { userId: user.id },
        create: { userId: user.id, pushEnabled: true },
        update: { pushEnabled: true },
      });
    });

    const deviceCount = await prisma.pushSubscription.count({ where: { userId: user.id } });

    return NextResponse.json({
      success: true,
      deviceCount,
      message: 'Browser push alerts enabled for this device.',
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireAuth(req);
    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`push-sub:${user.id}:${ip}`, 15, 10 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many browser push updates. Please wait a few minutes.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : null;

    await prisma.pushSubscription.deleteMany({
      where: endpoint ? { userId: user.id, endpoint } : { userId: user.id },
    });

    const remaining = await prisma.pushSubscription.count({ where: { userId: user.id } });
    if (remaining === 0) {
      await prisma.notificationPreference
        .upsert({
          where: { userId: user.id },
          create: { userId: user.id, pushEnabled: false },
          update: { pushEnabled: false },
        })
        .catch(() => {});
    }

    return NextResponse.json({
      success: true,
      deviceCount: remaining,
      message: 'Browser push alerts disabled.',
    });
  } catch (error) {
    return errorResponse(error);
  }
}
