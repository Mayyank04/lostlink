import { NextResponse } from 'next/server';
import { getDefaultInstitution, isMultiUniversityEnabled } from '@/lib/config/institution';
import { DEFAULT_TIMEZONE } from '@/lib/utils/datetime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Safe public bootstrap configuration for university-first launch.
 * Never exposes secrets, database credentials, or student PII.
 */
export async function GET() {
  try {
    const multiUniversityEnabled = isMultiUniversityEnabled();
    const defaultInstitution = await getDefaultInstitution().catch(() => null);

    return NextResponse.json({
      multiUniversityEnabled,
      timezone: DEFAULT_TIMEZONE,
      googleOAuthEnabled: Boolean(
        process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
      ),
      turnstileEnabled: Boolean(
        process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() &&
          process.env.TURNSTILE_SECRET_KEY?.trim()
      ),
      webPushEnabled: Boolean(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim()),
      defaultInstitution: defaultInstitution
        ? {
            id: defaultInstitution.id,
            name: defaultInstitution.name,
            shortName: defaultInstitution.shortName,
            slug: defaultInstitution.slug,
            city: defaultInstitution.city,
            state: defaultInstitution.state,
            country: defaultInstitution.country,
            emailDomains: defaultInstitution.emailDomains,
          }
        : null,
    });
  } catch {
    return NextResponse.json({
      multiUniversityEnabled: isMultiUniversityEnabled(),
      timezone: DEFAULT_TIMEZONE,
      googleOAuthEnabled: false,
      turnstileEnabled: false,
      webPushEnabled: false,
      defaultInstitution: null,
    });
  }
}
