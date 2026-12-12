import { NextResponse } from 'next/server';
import { resolveCollegeFromEmail } from '@/lib/college/resolve-college';
import { checkDistributedRateLimit, getClientIp } from '@/lib/auth/rateLimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleResolve(req: Request, email: string | null) {
  const ip = getClientIp(req);
  const rate = await checkDistributedRateLimit(`resolve-college:${ip}`, 40, 60 * 1000, {
    failClosed: false,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { success: false, message: 'Too many requests. Please slow down.' },
      { status: 429 }
    );
  }

  if (!email || typeof email !== 'string') {
    return NextResponse.json(
      { success: false, message: 'Email is required' },
      { status: 400 }
    );
  }

  const result = await resolveCollegeFromEmail(email);
  if (!result.success) {
    return NextResponse.json(
      {
        success: false,
        code: result.code,
        message: result.message,
        domain: result.domain,
      },
      { status: 400 }
    );
  }

  return NextResponse.json({
    success: true,
    college: {
      id: result.collegeId,
      name: result.collegeName,
      shortName: result.shortName,
      slug: result.slug,
      domain: result.domain,
      campusSlug: result.campusSlug,
      primaryColor: result.primaryColor,
      logoUrl: result.logoUrl,
    },
  });
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    return await handleResolve(req, searchParams.get('email'));
  } catch (error) {
    console.error('Error resolving college from email:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to resolve college from email' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    return await handleResolve(req, typeof body?.email === 'string' ? body.email : null);
  } catch (error) {
    console.error('Error resolving college from email:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to resolve college from email' },
      { status: 500 }
    );
  }
}
