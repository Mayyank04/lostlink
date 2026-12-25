import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  isMultiUniversityEnabled,
  resolveDefaultInstitutionStatus,
} from '@/lib/config/institution';
import { generateRequestId, getEmailProviderReadiness } from '@/lib/api/serviceStatus';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const start = Date.now();
  const requestId = generateRequestId();
  const emailReadiness = getEmailProviderReadiness();
  const headers = {
    'Cache-Control': 'no-store',
    'X-Request-Id': requestId,
  };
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
          requestId,
          status: 'not_ready',
          reason: instStatus.status,
          timestamp: new Date().toISOString(),
          database: 'connected',
          schemaReady: instStatus.status !== 'schema_not_migrated',
          institutionConfigured: false,
          emailConfigured: emailReadiness.configured,
          latencyMs: Date.now() - start,
        },
        { status: 503, headers }
      );
    }

    if (!multiUni && instStatus.status === 'institution_not_initialized') {
      return NextResponse.json(
        {
          requestId,
          status: 'not_ready',
          reason: 'institution_not_initialized',
          timestamp: new Date().toISOString(),
          database: 'connected',
          schemaReady: true,
          institutionConfigured: false,
          emailConfigured: emailReadiness.configured,
          latencyMs: Date.now() - start,
        },
        { status: 503, headers }
      );
    }

    return NextResponse.json(
      {
        requestId,
        status: 'ready',
        timestamp: new Date().toISOString(),
        database: 'connected',
        schemaReady: true,
        institutionConfigured: multiUni ? true : Boolean(instStatus.institution),
        emailConfigured: emailReadiness.configured,
        latencyMs: Date.now() - start,
      },
      { headers }
    );
  } catch {
    return NextResponse.json(
      {
        requestId,
        status: 'not_ready',
        reason: 'database_unavailable',
        timestamp: new Date().toISOString(),
        database: 'unavailable',
        schemaReady: false,
        institutionConfigured: false,
        emailConfigured: emailReadiness.configured,
      },
      { status: 503, headers }
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}
