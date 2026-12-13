import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { verifyTurnstileToken } from '@/lib/security/turnstile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Name is required').max(120),
  email: z.string().trim().email('Valid email address is required').max(160),
  topic: z.string().trim().min(2, 'Topic is required').max(80),
  message: z.string().trim().min(10, 'Message must be at least 10 characters').max(2000),
  collegeName: z.string().trim().max(160).optional(),
  turnstileToken: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`support-contact:${ip}`, 5, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Too many support submissions. Please wait a few minutes before trying again.' },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = contactSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid support request' },
        { status: 400 }
      );
    }

    const turnstile = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
    if (!turnstile.verified) {
      return NextResponse.json(
        { error: turnstile.error || 'Human verification check failed.' },
        { status: 400 }
      );
    }

    const entry = await prisma.auditLog.create({
      data: {
        action: 'SUPPORT_INQUIRY_SUBMITTED',
        resourceType: 'SUPPORT',
        ipAddress: ip,
        metadata: JSON.stringify({
          name: parsed.data.name,
          email: parsed.data.email,
          topic: parsed.data.topic,
          collegeName: parsed.data.collegeName || null,
          message: parsed.data.message,
        }),
      },
    });

    return NextResponse.json(
      {
        success: true,
        ticketId: entry.id,
        message: 'Your inquiry has been logged for the LostLink support team.',
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Support contact error:', error);
    return NextResponse.json({ error: 'Failed to submit inquiry' }, { status: 500 });
  }
}
