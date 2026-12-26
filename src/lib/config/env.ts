import { z } from 'zod';
import { inspectDatabaseConnectionConfig } from '@/lib/db';

const PLACEHOLDER_FRAGMENTS = [
  'dev_secret',
  'dev_evidence',
  'generate_a_random',
  'change_me',
  'replace_with',
  'your_',
  'example',
  'lostlink_default',
];

export function isBuildPhase(): boolean {
  return (
    process.env.NEXT_PHASE === 'phase-production-build' ||
    process.env.NEXT_PHASE === 'phase-export'
  );
}

export function isProductionRuntime(): boolean {
  return process.env.NODE_ENV === 'production' && !isBuildPhase();
}

export function isWeakOrPlaceholderSecret(value?: string | null, minLength = 32): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (trimmed.length < minLength) return true;
  const lower = trimmed.toLowerCase();
  return PLACEHOLDER_FRAGMENTS.some((fragment) => lower.includes(fragment));
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),

  // Database (Pooled runtime + Direct migration URL)
  DATABASE_URL: z.string().optional(),
  DIRECT_URL: z.string().optional(),

  // Application Origin & University-First Feature Flags
  APP_URL: z.string().optional(),
  NEXT_PUBLIC_APP_URL: z.string().optional(),
  VERCEL_URL: z.string().optional(),
  VERCEL_ENV: z.enum(['production', 'preview', 'development']).optional(),
  VERCEL_PROJECT_PRODUCTION_URL: z.string().optional(),
  DEFAULT_INSTITUTION_SLUG: z.string().default('iilm-greater-noida'),
  ENABLE_MULTI_UNIVERSITY: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  NEXT_PUBLIC_TIMEZONE: z.string().default('Asia/Kolkata'),

  // Bot Protection (Cloudflare Turnstile) & Optional OAuth / Web Push
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().optional(),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  NEXT_PUBLIC_VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().optional(),

  // Cryptographic Secrets & Admin MFA Policy
  AUTH_SECRET: z.string().optional(),
  SESSION_SECRET: z.string().optional(),
  NEXTAUTH_SECRET: z.string().optional(),
  EVIDENCE_ENCRYPTION_KEY: z.string().optional(),
  OTP_HMAC_SECRET: z.string().optional(),
  CRON_SECRET: z.string().optional(),
  REQUIRE_ADMIN_MFA: z
    .string()
    .optional()
    .transform((v) => (v === undefined || v === '' ? undefined : v === 'true' || v === '1')),
  SESSION_EXPIRY_DAYS: z.coerce.number().int().min(1).max(30).default(7),

  // Email Delivery
  EMAIL_PROVIDER: z.enum(['resend', 'smtp', 'test']).optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default('LostLink <noreply@mail.lostlink.cv>'),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),

  // Object Storage (Supabase free tier default in prod, optional S3/R2, local dev only)
  STORAGE_PROVIDER: z.enum(['supabase', 's3', 'r2', 'local']).optional(),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  STORAGE_BUCKET_NAME: z.string().default('lostlink-media'),
  STORAGE_PRIVATE_BUCKET_NAME: z.string().default('lostlink-private-evidence'),
  STORAGE_ENDPOINT: z.string().optional(),
  STORAGE_REGION: z.string().default('auto'),
  STORAGE_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().optional(),
  STORAGE_PUBLIC_URL: z.string().optional(),

  // Matching Engine Thresholds & Free-Tier Quotas
  MIN_MATCH_THRESHOLD: z.coerce.number().int().min(20).max(90).default(55),
  HIGH_CONFIDENCE_THRESHOLD: z.coerce.number().int().min(50).max(99).default(80),
  MAX_ACTIVE_REPORTS_PER_USER: z.coerce.number().int().min(1).max(100).default(10),
  MAX_IMAGES_PER_REPORT: z.coerce.number().int().min(1).max(5).default(3),
  MAX_ACTIVE_CLAIMS_PER_USER: z.coerce.number().int().min(1).max(50).default(5),
  REPORT_EXPIRY_DAYS: z.coerce.number().int().min(14).max(365).default(90),

  // Local-only testing flags (always forced false in production)
  AUTH_SANDBOX_MODE: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  NEXT_PUBLIC_AUTH_SANDBOX_MODE: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  NEXT_PUBLIC_DEMO_MODE: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
});

export type RawEnvConfig = z.infer<typeof envSchema>;

export interface ProductionValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Validates required production runtime configuration without crashing the Next.js build phase.
 */
export function validateProductionEnv(rawEnv: NodeJS.ProcessEnv = process.env): ProductionValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!rawEnv.DATABASE_URL || rawEnv.DATABASE_URL.includes('localhost:5432')) {
    if (!rawEnv.DATABASE_URL) {
      errors.push('DATABASE_URL is required in production.');
    } else if (rawEnv.VERCEL === '1') {
      errors.push('DATABASE_URL must not point to localhost on Vercel.');
    }
  }

  const authSecret = rawEnv.AUTH_SECRET || rawEnv.SESSION_SECRET || rawEnv.NEXTAUTH_SECRET;
  if (isWeakOrPlaceholderSecret(authSecret, 32)) {
    errors.push('AUTH_SECRET must be set to a cryptographically random string of at least 32 characters.');
  }

  if (isWeakOrPlaceholderSecret(rawEnv.EVIDENCE_ENCRYPTION_KEY, 32)) {
    errors.push('EVIDENCE_ENCRYPTION_KEY must be set to a random string of at least 32 characters.');
  }

  if (isWeakOrPlaceholderSecret(rawEnv.OTP_HMAC_SECRET, 32)) {
    errors.push('OTP_HMAC_SECRET must be set to a random string of at least 32 characters.');
  }

  const emailProvider = (rawEnv.EMAIL_PROVIDER || '').toLowerCase();
  const emailFrom = (rawEnv.EMAIL_FROM || 'LostLink <noreply@mail.lostlink.cv>').trim();
  const emailFromLower = emailFrom.toLowerCase();
  const hasInvalidProdSender =
    !emailFrom.includes('@') ||
    emailFromLower.includes('.local') ||
    emailFromLower.includes('@example.com') ||
    emailFromLower.includes('@localhost');

  if (!emailProvider || emailProvider === 'test') {
    errors.push('EMAIL_PROVIDER must be set to "resend" or "smtp" in production (never "test").');
  } else if (emailProvider === 'resend' && !rawEnv.RESEND_API_KEY) {
    errors.push('RESEND_API_KEY is required when EMAIL_PROVIDER=resend.');
  } else if (emailProvider === 'smtp' && (!rawEnv.SMTP_HOST || !rawEnv.SMTP_USER || !rawEnv.SMTP_PASSWORD)) {
    errors.push('SMTP_HOST, SMTP_USER, and SMTP_PASSWORD are required when EMAIL_PROVIDER=smtp.');
  }

  if (hasInvalidProdSender) {
    errors.push('EMAIL_FROM must specify a verified non-local sender address in production.');
  }

  const dbDiag = inspectDatabaseConnectionConfig(rawEnv.DATABASE_URL, rawEnv.DIRECT_URL);
  for (const w of dbDiag.warnings) {
    warnings.push(w);
  }

  const storageProvider = (rawEnv.STORAGE_PROVIDER || '').toLowerCase();
  if (!storageProvider || storageProvider === 'local') {
    errors.push('STORAGE_PROVIDER must be set to "supabase", "s3", or "r2" in production (never "local").');
  } else if (storageProvider === 'supabase' && (!rawEnv.SUPABASE_URL || !rawEnv.SUPABASE_SERVICE_ROLE_KEY)) {
    errors.push('SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required when STORAGE_PROVIDER=supabase.');
  } else if (
    (storageProvider === 's3' || storageProvider === 'r2') &&
    (!rawEnv.STORAGE_ACCESS_KEY_ID || !rawEnv.STORAGE_SECRET_ACCESS_KEY)
  ) {
    errors.push('STORAGE_ACCESS_KEY_ID and STORAGE_SECRET_ACCESS_KEY are required for S3/R2 storage.');
  }

  if (rawEnv.AUTH_SANDBOX_MODE === 'true' || rawEnv.NEXT_PUBLIC_AUTH_SANDBOX_MODE === 'true') {
    warnings.push('AUTH_SANDBOX_MODE is set in production env and is forcibly ignored at runtime.');
  }

  if (rawEnv.NEXT_PUBLIC_DEMO_MODE === 'true') {
    warnings.push('NEXT_PUBLIC_DEMO_MODE is set in production env and is forcibly ignored at runtime.');
  }

  const hasTurnstileSite = Boolean(rawEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  const hasTurnstileSecret = Boolean(rawEnv.TURNSTILE_SECRET_KEY?.trim());
  if (hasTurnstileSite !== hasTurnstileSecret) {
    errors.push(
      'Cloudflare Turnstile is misconfigured: both NEXT_PUBLIC_TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must be set together (or both omitted).'
    );
  }

  if (!rawEnv.APP_URL && !rawEnv.VERCEL_PROJECT_PRODUCTION_URL && !rawEnv.VERCEL_URL) {
    warnings.push('APP_URL is not configured; email links will attempt to derive the origin from incoming requests.');
  }

  if (isWeakOrPlaceholderSecret(rawEnv.CRON_SECRET, 16)) {
    warnings.push('CRON_SECRET is not set; scheduled /api/cron/maintenance calls will be rejected with 401.');
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
  };
}

export function getAuthSecret(): string {
  const secret =
    process.env.AUTH_SECRET ||
    process.env.SESSION_SECRET ||
    process.env.NEXTAUTH_SECRET;

  if (process.env.NODE_ENV === 'production') {
    if (isWeakOrPlaceholderSecret(secret, 32)) {
      throw new Error(
        'CRITICAL SECURITY CONFIGURATION ERROR: AUTH_SECRET must be configured with a random string of at least 32 characters in production.'
      );
    }
    return secret!.trim();
  }

  return (secret && secret.trim().length >= 32)
    ? secret.trim()
    : 'dev_only_local_auth_secret_key_not_for_production_use_32bytes';
}

export function getEvidenceEncryptionSecret(): string {
  const secret = process.env.EVIDENCE_ENCRYPTION_KEY;

  if (process.env.NODE_ENV === 'production') {
    if (isWeakOrPlaceholderSecret(secret, 32)) {
      throw new Error(
        'CRITICAL SECURITY CONFIGURATION ERROR: EVIDENCE_ENCRYPTION_KEY must be configured with a random string of at least 32 characters in production.'
      );
    }
    return secret!.trim();
  }

  return (secret && secret.trim().length >= 32)
    ? secret.trim()
    : 'dev_only_local_evidence_key_not_for_production_use_32bytes';
}

export function getOtpHmacSecret(): string {
  const secret = process.env.OTP_HMAC_SECRET || process.env.AUTH_SECRET;

  if (process.env.NODE_ENV === 'production') {
    if (isWeakOrPlaceholderSecret(process.env.OTP_HMAC_SECRET, 32)) {
      throw new Error(
        'CRITICAL SECURITY CONFIGURATION ERROR: OTP_HMAC_SECRET must be configured with a random string of at least 32 characters in production.'
      );
    }
    return process.env.OTP_HMAC_SECRET!.trim();
  }

  return (secret && secret.trim().length >= 32)
    ? secret.trim()
    : 'dev_only_local_otp_hmac_secret_not_for_production_use_32bytes';
}

/**
 * Resolves the canonical, validated application base URL without hardcoding localhost in production.
 */
export function getAppBaseUrl(req?: Request): string {
  const candidates = [
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate.trim());
      if (parsed.protocol === 'https:' || (process.env.NODE_ENV !== 'production' && parsed.protocol === 'http:')) {
        return parsed.origin;
      }
    } catch {
      // Ignore invalid URL candidate
    }
  }

  if (req && process.env.NODE_ENV !== 'production') {
    const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
    const host = forwardedHost || req.headers.get('host')?.trim();
    const proto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'http';

    if (host && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(host)) {
      return `${proto}://${host}`;
    }
  }

  if (process.env.NODE_ENV === 'production') {
    // Only trust an incoming host header if it matches an explicitly allowed production host
    if (req) {
      const host = (req.headers.get('host') || '').trim().toLowerCase();
      if (host === 'lostlink.cv' || host === 'www.lostlink.cv' || /^[a-z0-9-]+\.vercel\.app$/.test(host)) {
        return `https://${host}`;
      }
    }
    throw new Error('APP_URL must be configured in production to generate secure application links.');
  }

  return `http://localhost:${process.env.PORT || 3000}`;
}

function loadEnv(): RawEnvConfig {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    if (isProductionRuntime()) {
      console.error('CRITICAL: Environment schema parsing failed in production:', parsed.error.flatten().fieldErrors);
    }
    return envSchema.parse({});
  }
  return parsed.data;
}

export const env = loadEnv();
