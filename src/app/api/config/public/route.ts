import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  classifyDatabaseError,
  getDefaultInstitutionSlug,
  isMultiUniversityEnabled,
  resolveDefaultInstitutionStatus,
} from '@/lib/config/institution';
import { getTurnstileConfigState } from '@/lib/security/turnstile';
import { DEFAULT_TIMEZONE } from '@/lib/utils/datetime';
import { logger } from '@/lib/logger';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export type PublicConfigStatus =
  | 'ready'
  | 'institution_not_initialized'
  | 'database_unavailable'
  | 'schema_not_migrated'
  | 'registration_closed';

/**
 * Safe public bootstrap configuration for university-first launch.
 * Distinguishes database unavailability, unmigrated schemas, missing institution
 * records, and paused registrations without ever exposing secrets or student PII.
 */
export async function GET() {
  const multiUniversityEnabled = isMultiUniversityEnabled();
  const configuredInstitutionSlug = getDefaultInstitutionSlug();
  const turnstileState = getTurnstileConfigState();
  const googleOAuthEnabled = Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
  const webPushEnabled = Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim());

  const headers = {
    'Cache-Control': 'no-store, no-cache, must-revalidate',
  };

  try {
    // 1. Check registration availability from PlatformSetting
    let registrationOpen = true;
    try {
      const regSetting = await prisma.platformSetting.findUnique({
        where: { key: 'openRegistration' },
        select: { value: true },
      });
      if (regSetting && regSetting.value === 'false') {
        registrationOpen = false;
      }
    } catch (err) {
      const classified = classifyDatabaseError(err);
      logger.error('[PublicConfig] Database check failed while reading PlatformSetting', {
        status: classified.status,
        code: classified.code,
      });
      return NextResponse.json(
        {
          status: classified.status as PublicConfigStatus,
          statusMessage:
            classified.status === 'schema_not_migrated'
              ? 'LostLink database migrations have not finished applying yet. An administrator needs to run database migrations.'
              : 'LostLink cannot reach the campus database right now. Please try again in a moment.',
          multiUniversityEnabled,
          configuredInstitutionSlug,
          registrationOpen: false,
          timezone: DEFAULT_TIMEZONE,
          googleOAuthEnabled,
          turnstileEnabled: turnstileState.enabled,
          turnstileMisconfigured: turnstileState.misconfigured,
          webPushEnabled,
          defaultInstitution: null,
        },
        { status: 503, headers }
      );
    }

    // 2. Resolve configured launch institution strictly (no arbitrary fallback in single-university mode)
    const instResolution = await resolveDefaultInstitutionStatus();

    if (
      instResolution.status === 'database_unavailable' ||
      instResolution.status === 'schema_not_migrated'
    ) {
      logger.error('[PublicConfig] Failed to resolve launch institution', {
        status: instResolution.status,
        code: instResolution.errorCode,
      });
      return NextResponse.json(
        {
          status: instResolution.status as PublicConfigStatus,
          statusMessage:
            instResolution.status === 'schema_not_migrated'
              ? 'LostLink database schema setup is incomplete. An administrator needs to deploy pending migrations.'
              : 'LostLink cannot connect to the university database right now. Please retry shortly.',
          multiUniversityEnabled,
          configuredInstitutionSlug,
          registrationOpen: false,
          timezone: DEFAULT_TIMEZONE,
          googleOAuthEnabled,
          turnstileEnabled: turnstileState.enabled,
          turnstileMisconfigured: turnstileState.misconfigured,
          webPushEnabled,
          defaultInstitution: null,
        },
        { status: 503, headers }
      );
    }

    if (!multiUniversityEnabled && !instResolution.institution) {
      return NextResponse.json(
        {
          status: 'institution_not_initialized' as PublicConfigStatus,
          statusMessage:
            'University configuration is not initialized yet. An administrator must complete IILM University setup before student registration opens.',
          multiUniversityEnabled,
          configuredInstitutionSlug,
          registrationOpen: false,
          timezone: DEFAULT_TIMEZONE,
          googleOAuthEnabled,
          turnstileEnabled: turnstileState.enabled,
          turnstileMisconfigured: turnstileState.misconfigured,
          webPushEnabled,
          defaultInstitution: null,
        },
        { status: 200, headers }
      );
    }

    const overallStatus: PublicConfigStatus = !registrationOpen
      ? 'registration_closed'
      : 'ready';

    const statusMessage = !registrationOpen
      ? 'New student registrations are temporarily paused by the platform administrator.'
      : null;

    const inst = instResolution.institution;

    return NextResponse.json(
      {
        status: overallStatus,
        statusMessage,
        multiUniversityEnabled,
        configuredInstitutionSlug,
        registrationOpen,
        timezone: DEFAULT_TIMEZONE,
        googleOAuthEnabled,
        turnstileEnabled: turnstileState.enabled,
        turnstileMisconfigured: turnstileState.misconfigured,
        webPushEnabled,
        defaultInstitution: inst
          ? {
              id: inst.id,
              name: inst.name,
              shortName: inst.shortName,
              slug: inst.slug,
              city: inst.city,
              state: inst.state,
              country: inst.country,
              emailDomains: inst.verifiedDomains,
              approvedDomainsCount: inst.verifiedDomains.length,
              campusesCount: inst.campuses.length,
            }
          : null,
      },
      { status: 200, headers }
    );
  } catch (err) {
    const classified = classifyDatabaseError(err);
    logger.error('[PublicConfig] Unexpected error serving public config', {
      status: classified.status,
      code: classified.code,
    });
    return NextResponse.json(
      {
        status: classified.status as PublicConfigStatus,
        statusMessage:
          'LostLink is temporarily unable to load campus configuration. Please retry in a moment.',
        multiUniversityEnabled,
        configuredInstitutionSlug,
        registrationOpen: false,
        timezone: DEFAULT_TIMEZONE,
        googleOAuthEnabled: false,
        turnstileEnabled: turnstileState.enabled,
        turnstileMisconfigured: turnstileState.misconfigured,
        webPushEnabled: false,
        defaultInstitution: null,
      },
      { status: 503, headers }
    );
  }
}
