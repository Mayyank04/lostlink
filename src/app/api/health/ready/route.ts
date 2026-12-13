import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  isMultiUniversityEnabled,
  resolveDefaultInstitutionStatus,
} from '@/lib/config/institution';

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

    const multiUni = isMultiUniversityEnabled();
    const instStatus = await resolveDefaultInstitutionStatus();

    if (
      instStatus.status === 'schema_not_migrated' ||
      instStatus.status === 'database_unavailable'
    ) {
      return NextResponse.json(
        {
          status: 'not_ready',
          reason: instStatus.status,
          timestamp: new Date().toISOString(),
          database: 'connected',
          schemaReady: instStatus.status !== 'schema_not_migrated',
          latencyMs: Date.now() - start,
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (!multiUni && instStatus.status === 'institution_not_initialized') {
      return NextResponse.json(
        {
          status: 'not_ready',
          reason: 'institution_not_initialized',
          timestamp: new Date().toISOString(),
          database: 'connected',
          schemaReady: true,
          institutionConfigured: false,
          latencyMs: Date.now() - start,
        },
        { status: 503, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    return NextResponse.json(
      {
        status: 'ready',
        timestamp: new Date().toISOString(),
        database: 'connected',
        schemaReady: true,
        institutionConfigured: multiUni ? true : Boolean(instStatus.institution),
        latencyMs: Date.now() - start,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch {
    return NextResponse.json(
      {
        status: 'not_ready',
        reason: 'database_unavailable',
        timestamp: new Date().toISOString(),
        database: 'unavailable',
        schemaReady: false,
      },
      { status: 503, headers: { 'Cache-Control': 'no-store' } }
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}
