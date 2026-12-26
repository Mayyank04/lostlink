import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  isMultiUniversityEnabled,
  resolveDefaultInstitutionStatus,
} from '@/lib/config/institution';
import { isSandboxModeEnabled } from '@/lib/auth/sandbox';
import { getTurnstileConfigState } from '@/lib/security/turnstile';
import {
  evaluateVerificationReadiness,
  generateRequestId,
  getEmailProviderReadiness,
  getStorageReadiness,
} from '@/lib/api/serviceStatus';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  const start = Date.now();
  const requestId = generateRequestId();
  const emailReadiness = getEmailProviderReadiness();
  const storageReadiness = getStorageReadiness();
  const sandboxEnabled = isSandboxModeEnabled();
  const googleOAuthEnabled = Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
  const turnstileState = getTurnstileConfigState();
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

    const verification = evaluateVerificationReadiness({
      emailConfigured: emailReadiness.configured,
      sandboxEnabled,
      googleOAuthEnabled,
      approvedDomainsCount: instStatus.institution?.verifiedDomains.length ?? 0,
    });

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
          storageConfigured: storageReadiness.configured,
          verificationAvailable: verification.verificationAvailable,
          registrationReady: false,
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
          storageConfigured: storageReadiness.configured,
          verificationAvailable: verification.verificationAvailable,
          registrationReady: false,
          latencyMs: Date.now() - start,
        },
        { status: 503, headers }
      );
    }

    if (!verification.registrationFormReady) {
      return NextResponse.json(
        {
          requestId,
          status: 'not_ready',
          reason: 'verification_unavailable',
          timestamp: new Date().toISOString(),
          database: 'connected',
          schemaReady: true,
          institutionConfigured: multiUni ? true : Boolean(instStatus.institution),
          emailConfigured: emailReadiness.configured,
          storageConfigured: storageReadiness.configured,
          verificationAvailable: verification.verificationAvailable,
          registrationReady: false,
          latencyMs: Date.now() - start,
        },
        { status: 503, headers }
      );
    }

    if (!storageReadiness.configured) {
      return NextResponse.json(
        {
          requestId,
          status: 'not_ready',
          reason: 'storage_not_configured',
          timestamp: new Date().toISOString(),
          database: 'connected',
          schemaReady: true,
          institutionConfigured: multiUni ? true : Boolean(instStatus.institution),
          emailConfigured: emailReadiness.configured,
          storageConfigured: false,
          verificationAvailable: verification.verificationAvailable,
          registrationReady: !turnstileState.misconfigured,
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
        storageConfigured: storageReadiness.configured,
        verificationAvailable: verification.verificationAvailable,
        registrationReady: !turnstileState.misconfigured,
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
        storageConfigured: storageReadiness.configured,
        verificationAvailable: false,
        registrationReady: false,
      },
      { status: 503, headers }
    );
  } finally {
    if (timer) clearTimeout(timer);
  }
}
