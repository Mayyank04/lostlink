import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { validateSafeUrl } from '@/lib/security/ssrf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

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
    const count = await prisma.pushSubscription.count({ where: { userId: user.id } });

    return NextResponse.json({
      configured: Boolean(vapidPublicKey),
      vapidPublicKey,
      subscribed: count > 0,
      deviceCount: count,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireAuth(req);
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

    await prisma.pushSubscription.upsert({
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

    return NextResponse.json({
      success: true,
      message: 'Browser push alerts enabled for this device.',
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(req: Request) {
  try {
    const user = await requireAuth(req);
    const body = await req.json().catch(() => null);
    const endpoint = typeof body?.endpoint === 'string' ? body.endpoint.trim() : null;

    await prisma.pushSubscription.deleteMany({
      where: endpoint ? { userId: user.id, endpoint } : { userId: user.id },
    });

    return NextResponse.json({
      success: true,
      message: 'Browser push alerts disabled.',
    });
  } catch (error) {
    return errorResponse(error);
  }
}
