import crypto from 'crypto';

export type PublicServiceStatus =
  | 'ready'
  | 'institution_not_initialized'
  | 'database_unavailable'
  | 'schema_not_migrated'
  | 'registration_closed';

export const STUDENT_SERVICE_UNAVAILABLE_MESSAGE =
  "We're getting things ready. Please try again shortly.";

export function generateRequestId(): string {
  return `ll_${crypto.randomBytes(4).toString('hex')}`;
}

/**
 * Returns calm, non-technical copy safe to display directly to students
 * whenever backend infrastructure or initial institution setup is still completing.
 */
export function getStudentFriendlyStatusMessage(status: PublicServiceStatus): string | null {
  switch (status) {
    case 'ready':
      return null;
    case 'registration_closed':
      return 'Student registration is temporarily paused. Please check back soon or contact campus support.';
    case 'institution_not_initialized':
    case 'schema_not_migrated':
    case 'database_unavailable':
      return STUDENT_SERVICE_UNAVAILABLE_MESSAGE;
  }
}

export function getEmailProviderReadiness(): { configured: boolean; provider: string } {
  const provider = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  if (provider === 'resend') {
    return { configured: Boolean(process.env.RESEND_API_KEY?.trim()), provider };
  }
  if (provider === 'smtp') {
    return {
      configured: Boolean(
        process.env.SMTP_HOST?.trim() &&
          process.env.SMTP_USER?.trim() &&
          process.env.SMTP_PASSWORD?.trim()
      ),
      provider,
    };
  }
  if (provider === 'test' && process.env.NODE_ENV !== 'production') {
    return { configured: true, provider };
  }
  return { configured: false, provider: provider || 'unconfigured' };
}
