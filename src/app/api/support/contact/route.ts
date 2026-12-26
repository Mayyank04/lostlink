import { NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';
import { verifyTurnstileToken } from '@/lib/security/turnstile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const contactSchema = z.object({
  name: z.string().trim().min(2, 'Please enter your full name (at least 2 characters).').max(120),
  email: z.string().trim().email('Please enter a valid email address.').max(160).toLowerCase(),
  topic: z.string().trim().min(2, 'Please select a topic.').max(80),
  subject: z.string().trim().max(160).optional(),
  message: z
    .string()
    .trim()
    .min(10, 'Please describe your question in at least 10 characters.')
    .max(2000, 'Message must be 2,000 characters or fewer.'),
  collegeName: z.string().trim().max(160).optional(),
  turnstileToken: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const ip = getClientIp(req);
    const rate = await checkDistributedRateLimit(`support-contact:${ip}`, 5, 15 * 60 * 1000);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          error: rate.unavailable
            ? 'Support submissions are temporarily unavailable. Please try again shortly.'
            : 'Too many support submissions from this network. Please wait a few minutes before trying again.',
        },
        { status: rate.unavailable ? 503 : 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = contactSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Please check the required form fields.' },
        { status: 400 }
      );
    }

    const turnstile = await verifyTurnstileToken(parsed.data.turnstileToken, ip);
    if (!turnstile.verified) {
      return NextResponse.json(
        { error: turnstile.error || 'Human verification check failed.' },
        { status: turnstile.misconfigured ? 503 : 400 }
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
          subject: parsed.data.subject || null,
          collegeName: parsed.data.collegeName || null,
          message: parsed.data.message,
        }),
      },
    });

    return NextResponse.json(
      {
        success: true,
        ticketId: entry.id,
        referenceId: entry.id,
        message: 'Your inquiry has been logged for the LostLink support team.',
      },
      { status: 201 }
    );
  } catch (error) {
    console.error('Support contact error:', error);
    return NextResponse.json(
      { error: 'We could not record your inquiry right now. Please try again shortly.' },
      { status: 500 }
    );
  }
}
