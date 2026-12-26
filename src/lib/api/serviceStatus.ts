import crypto from 'crypto';
import { isWeakOrPlaceholderSecret } from '@/lib/config/env';
import { getStorageStatus } from '@/lib/storage/objectStorage';

export type PublicServiceStatus =
  | 'ready'
  | 'institution_not_initialized'
  | 'database_unavailable'
  | 'schema_not_migrated'
  | 'verification_unavailable'
  | 'registration_closed';

export const STUDENT_SERVICE_UNAVAILABLE_MESSAGE =
  "We're getting things ready. Please try again shortly.";

export function generateRequestId(): string {
  return `ll_${crypto.randomBytes(4).toString('hex')}`;
}

export function isProductionLikeDeployment(): boolean {
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.VERCEL_ENV === 'production' ||
    process.env.VERCEL_ENV === 'preview'
  );
}

/**
 * Returns calm, non-technical copy safe to display directly to students
 * whenever backend infrastructure, verification delivery, or institution setup
 * is still completing.
 */
export function getStudentFriendlyStatusMessage(status: PublicServiceStatus): string | null {
  switch (status) {
    case 'ready':
      return null;
    case 'registration_closed':
      return 'Student registration is temporarily paused. Please check back soon or contact campus support.';
    case 'verification_unavailable':
      return 'Email verification is temporarily unavailable while we finish campus setup. Please try again shortly.';
    case 'institution_not_initialized':
    case 'schema_not_migrated':
    case 'database_unavailable':
      return STUDENT_SERVICE_UNAVAILABLE_MESSAGE;
  }
}

export interface EmailProviderReadiness {
  configured: boolean;
  provider: string;
  senderValid: boolean;
}

/**
 * Authoritative email-delivery readiness check aligned with `src/lib/email/provider.ts`.
 * Never returns API keys, SMTP credentials, or internal URLs.
 */
export function getEmailProviderReadiness(): EmailProviderReadiness {
  const prodLike = isProductionLikeDeployment();
  const rawProvider = (process.env.EMAIL_PROVIDER || '').trim().toLowerCase();
  const provider =
    rawProvider === 'resend' || rawProvider === 'smtp' || rawProvider === 'test'
      ? rawProvider
      : prodLike
      ? 'resend'
      : 'test';

  const fromAddress = (process.env.EMAIL_FROM || 'LostLink <noreply@mail.lostlink.cv>').trim();
  const fromLower = fromAddress.toLowerCase();
  const senderValid =
    fromAddress.includes('@') &&
    (!prodLike ||
      (!fromLower.includes('.local') &&
        !fromLower.includes('@example.com') &&
        !fromLower.includes('@localhost')));

  if (provider === 'resend') {
    const apiKey = process.env.RESEND_API_KEY?.trim() || '';
    const hasUsableKey = Boolean(apiKey) && !isWeakOrPlaceholderSecret(apiKey, 12);
    return {
      configured: hasUsableKey && senderValid,
      provider,
      senderValid,
    };
  }

  if (provider === 'smtp') {
    const configured =
      Boolean(
        process.env.SMTP_HOST?.trim() &&
          process.env.SMTP_USER?.trim() &&
          process.env.SMTP_PASSWORD?.trim()
      ) && senderValid;
    return {
      configured,
      provider,
      senderValid,
    };
  }

  // Local test email capture provider is strictly disabled in production and Vercel preview
  return {
    configured: !prodLike,
    provider: 'test',
    senderValid,
  };
}

export interface StorageProviderReadiness {
  configured: boolean;
  provider: string;
}

/**
 * Authoritative object-storage readiness check (never leaks buckets, URLs, or keys).
 */
export function getStorageReadiness(): StorageProviderReadiness {
  const prodLike = isProductionLikeDeployment();
  const status = getStorageStatus();
  if (prodLike && status.provider === 'local') {
    return { configured: false, provider: status.provider };
  }
  return {
    configured: status.configured,
    provider: status.provider,
  };
}

export interface VerificationMethodsReadiness {
  emailOtpReady: boolean;
  verificationAvailable: boolean;
  registrationFormReady: boolean;
  verificationMethods: {
    emailOtp: boolean;
    universityEmailAutoVerify: boolean;
    manualStudentIdReview: boolean;
    googleOAuth: boolean;
  };
}

/**
 * Evaluates whether students can genuinely complete account verification right now.
 * Both `/register` modes (University Email and Manual Enrollment Review) require
 * email verification OTP delivery (or local sandbox mode strictly outside prod/preview).
 */
export function evaluateVerificationReadiness(input: {
  emailConfigured: boolean;
  sandboxEnabled: boolean;
  googleOAuthEnabled: boolean;
  approvedDomainsCount: number;
}): VerificationMethodsReadiness {
  const emailOtp = Boolean(input.emailConfigured || input.sandboxEnabled);
  const googleOAuth = Boolean(input.googleOAuthEnabled);

  return {
    emailOtpReady: emailOtp,
    verificationAvailable: Boolean(emailOtp || googleOAuth),
    registrationFormReady: emailOtp,
    verificationMethods: {
      emailOtp,
      universityEmailAutoVerify: emailOtp && input.approvedDomainsCount > 0,
      manualStudentIdReview: emailOtp,
      googleOAuth,
    },
  };
}
