import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import {
  classifyDatabaseError,
  getDefaultInstitutionSlug,
  isMultiUniversityEnabled,
  resolveDefaultInstitutionStatus,
} from '@/lib/config/institution';
import { getTurnstileConfigState } from '@/lib/security/turnstile';
import { isSandboxModeEnabled } from '@/lib/auth/sandbox';
import { DEFAULT_TIMEZONE } from '@/lib/utils/datetime';
import { logger } from '@/lib/logger';
import {
  evaluateVerificationReadiness,
  generateRequestId,
  getEmailProviderReadiness,
  getStorageReadiness,
  getStudentFriendlyStatusMessage,
  type PublicServiceStatus,
} from '@/lib/api/serviceStatus';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export type PublicConfigStatus = PublicServiceStatus;

/**
 * Safe public bootstrap configuration for university-first launch.
 * Explicitly distinguishes:
 *  - database_unavailable (503)
 *  - schema_not_migrated (503)
 *  - institution_not_initialized (200)
 *  - registration_closed (200)
 *  - verification_unavailable (200 — DB & institution ready, but email verification delivery unconfigured)
 *  - ready (200 — genuine registration readiness)
 * Never exposes secrets, database URLs, API keys, or student PII.
 */
export async function GET() {
  const requestId = generateRequestId();
  const multiUniversityEnabled = isMultiUniversityEnabled();
  const configuredInstitutionSlug = getDefaultInstitutionSlug();
  const turnstileState = getTurnstileConfigState();
  const googleOAuthEnabled = Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
  const webPushEnabled = Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim());
  const emailReadiness = getEmailProviderReadiness();
  const storageReadiness = getStorageReadiness();
  const sandboxEnabled = isSandboxModeEnabled();

  const headers = {
    'Cache-Control': 'no-store, no-cache, must-revalidate',
    'X-Request-Id': requestId,
  };

  const baseVerification = evaluateVerificationReadiness({
    emailConfigured: emailReadiness.configured,
    sandboxEnabled,
    googleOAuthEnabled,
    approvedDomainsCount: 0,
  });

  try {
    // 1. Check registration availability, maintenance mode, and public banner from PlatformSetting
    let registrationOpen = true;
    let maintenanceMode = false;
    let platformAnnouncement = '';
    let supportEmail = 'support@lostlink.cv';
    try {
      const publicSettings = await prisma.platformSetting.findMany({
        where: {
          key: {
            in: ['openRegistration', 'maintenanceMode', 'platformAnnouncement', 'supportEmail'],
          },
        },
        select: { key: true, value: true },
      });
      for (const s of publicSettings) {
        if (s.key === 'openRegistration' && s.value === 'false') registrationOpen = false;
        if (s.key === 'maintenanceMode' && s.value === 'true') maintenanceMode = true;
        if (s.key === 'platformAnnouncement') platformAnnouncement = s.value.trim();
        if (s.key === 'supportEmail' && s.value.trim()) supportEmail = s.value.trim();
      }
    } catch (err) {
      const classified = classifyDatabaseError(err);
      const status = classified.status as PublicConfigStatus;
      logger.error('[PublicConfig] Database check failed while reading PlatformSetting', {
        requestId,
        status,
        code: classified.code,
      });
      return NextResponse.json(
        {
          requestId,
          status,
          userMessage: getStudentFriendlyStatusMessage(status),
          statusMessage:
            status === 'schema_not_migrated'
              ? 'Database migrations pending deployment.'
              : 'Database temporarily unreachable.',
          multiUniversityEnabled,
          configuredInstitutionSlug,
          registrationOpen: false,
          registrationReady: false,
          emailConfigured: emailReadiness.configured,
          storageConfigured: storageReadiness.configured,
          verificationAvailable: baseVerification.verificationAvailable,
          verificationMethods: baseVerification.verificationMethods,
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
      const status = instResolution.status as PublicConfigStatus;
      logger.error('[PublicConfig] Failed to resolve launch institution', {
        requestId,
        status,
        code: instResolution.errorCode,
      });
      return NextResponse.json(
        {
          requestId,
          status,
          userMessage: getStudentFriendlyStatusMessage(status),
          statusMessage:
            status === 'schema_not_migrated'
              ? 'Database schema migrations pending deployment.'
              : 'Database temporarily unreachable.',
          multiUniversityEnabled,
          configuredInstitutionSlug,
          registrationOpen: false,
          registrationReady: false,
          emailConfigured: emailReadiness.configured,
          storageConfigured: storageReadiness.configured,
          verificationAvailable: baseVerification.verificationAvailable,
          verificationMethods: baseVerification.verificationMethods,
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
      const status: PublicConfigStatus = 'institution_not_initialized';
      return NextResponse.json(
        {
          requestId,
          status,
          userMessage: getStudentFriendlyStatusMessage(status),
          statusMessage: 'Launch institution record has not been initialized yet.',
          multiUniversityEnabled,
          configuredInstitutionSlug,
          registrationOpen: false,
          registrationReady: false,
          emailConfigured: emailReadiness.configured,
          storageConfigured: storageReadiness.configured,
          verificationAvailable: baseVerification.verificationAvailable,
          verificationMethods: baseVerification.verificationMethods,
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

    const inst = instResolution.institution;
    const verification = evaluateVerificationReadiness({
      emailConfigured: emailReadiness.configured,
      sandboxEnabled,
      googleOAuthEnabled,
      approvedDomainsCount: inst?.verifiedDomains.length ?? 0,
    });

    // 3. Distinguish paused registration vs unavailable verification methods vs genuine readiness
    const overallStatus: PublicConfigStatus = !registrationOpen
      ? 'registration_closed'
      : !verification.registrationFormReady
      ? 'verification_unavailable'
      : 'ready';

    const userMessage = getStudentFriendlyStatusMessage(overallStatus);
    const statusMessage =
      overallStatus === 'verification_unavailable'
        ? 'Email verification delivery is not configured.'
        : userMessage;

    const registrationReady =
      overallStatus === 'ready' && !turnstileState.misconfigured;

    return NextResponse.json(
      {
        requestId,
        status: overallStatus,
        userMessage,
        statusMessage,
        multiUniversityEnabled,
        configuredInstitutionSlug,
        registrationOpen,
        registrationReady: registrationReady && !maintenanceMode,
        maintenanceMode,
        platformAnnouncement: platformAnnouncement || null,
        supportEmail,
        emailConfigured: emailReadiness.configured,
        storageConfigured: storageReadiness.configured,
        verificationAvailable: verification.verificationAvailable,
        verificationMethods: verification.verificationMethods,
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
              campuses: inst.campuses,
            }
          : null,
      },
      { status: 200, headers }
    );
  } catch (err) {
    const classified = classifyDatabaseError(err);
    const status = classified.status as PublicConfigStatus;
    logger.error('[PublicConfig] Unexpected error serving public config', {
      requestId,
      status,
      code: classified.code,
    });
    return NextResponse.json(
      {
        requestId,
        status,
        userMessage: getStudentFriendlyStatusMessage(status),
        statusMessage:
          'LostLink is temporarily unable to load campus configuration. Please retry in a moment.',
        multiUniversityEnabled,
        configuredInstitutionSlug,
        registrationOpen: false,
        registrationReady: false,
        emailConfigured: emailReadiness.configured,
        storageConfigured: storageReadiness.configured,
        verificationAvailable: baseVerification.verificationAvailable,
        verificationMethods: baseVerification.verificationMethods,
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
