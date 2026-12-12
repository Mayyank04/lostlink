import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const start = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;

  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('timeout')), 3000);
      }),
    ]);

    return NextResponse.json(
      {
        status: 'ready',
        timestamp: new Date().toISOString(),
        database: 'connected',
        latencyMs: Date.now() - start,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      {
        status: 'not_ready',
        timestamp: new Date().toISOString(),
        database: 'unavailable',
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}
