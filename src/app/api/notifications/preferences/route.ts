import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAuth, errorResponse } from '@/lib/auth/tenant';
import { enforceRateLimit, getClientIp } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const updatePrefSchema = z.object({
  emailMatches: z.boolean().optional(),
  emailClaims: z.boolean().optional(),
  emailMessages: z.boolean().optional(),
  emailHandovers: z.boolean().optional(),
  emailMembership: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
});

export async function GET(req: Request) {
  try {
    const user = await requireAuth(req);

    // Atomic upsert prevents concurrent P2002 race on first-time read
    const pref = await prisma.notificationPreference.upsert({
      where: { userId: user.id },
      create: { userId: user.id },
      update: {},
    });

    return NextResponse.json({ preferences: pref });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(req: Request) {
  try {
    const user = await requireAuth(req);
    const rateLimited = await enforceRateLimit(
      `notif-prefs:${user.id}:${getClientIp(req)}`,
      20,
      5 * 60 * 1000
    );
    if (rateLimited) return rateLimited;

    const body = await req.json().catch(() => null);

    const result = updatePrefSchema.safeParse(body);
    if (!result.success) {
      return NextResponse.json(
        { error: result.error.issues[0]?.message || 'Invalid notification preferences' },
        { status: 400 }
      );
    }

    const pref = await prisma.notificationPreference.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        ...result.data,
      },
      update: result.data,
    });

    return NextResponse.json({
      success: true,
      message: 'Notification preferences updated',
      preferences: pref,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
