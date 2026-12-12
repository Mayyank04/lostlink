import { NextResponse } from 'next/server';
import { getSandboxStatus } from '@/lib/auth/sandbox';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(getSandboxStatus(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
