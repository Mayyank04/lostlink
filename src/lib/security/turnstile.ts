import { logger } from '@/lib/logger';

export interface TurnstileVerificationResult {
  verified: boolean;
  bypassed?: boolean;
  error?: string;
}

/**
 * Verifies a Cloudflare Turnstile response token on the server.
 *
 * - When `TURNSTILE_SECRET_KEY` is configured (recommended in production), tokens are
 *   strictly validated against Cloudflare's `siteverify` API (fail-closed on missing/invalid tokens).
 * - When `TURNSTILE_SECRET_KEY` is not configured (e.g., local dev or CI tests), returns
 *   `{ verified: true, bypassed: true }` without breaking local flows.
 */
export async function verifyTurnstileToken(
  token: string | undefined | null,
  remoteIp?: string
): Promise<TurnstileVerificationResult> {
  const secretKey = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secretKey) {
    return { verified: true, bypassed: true };
  }

  if (!token || typeof token !== 'string' || token.trim().length < 10) {
    return {
      verified: false,
      error: 'Please complete the human verification check and try again.',
    };
  }

  try {
    const formData = new URLSearchParams();
    formData.append('secret', secretKey);
    formData.append('response', token.trim());
    if (remoteIp && remoteIp !== 'unknown') {
      formData.append('remoteip', remoteIp);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: formData.toString(),
        signal: controller.signal,
      });

      if (!res.ok) {
        logger.warn('Turnstile verification returned non-200 status', { status: res.status });
        return {
          verified: false,
          error: 'Human verification service is temporarily unavailable. Please try again.',
        };
      }

      const data = (await res.json()) as {
        success?: boolean;
        'error-codes'?: string[];
      };

      if (!data.success) {
        logger.warn('Turnstile verification rejected token', {
          codes: data['error-codes']?.join(','),
        });
        return {
          verified: false,
          error: 'Human verification check expired or failed. Please retry.',
        };
      }

      return { verified: true };
    } finally {
      clearTimeout(timeout);
    }
  } catch (err) {
    logger.error('Turnstile verification network error', {
      error: err instanceof Error ? err.message : String(err),
    });
    return {
      verified: false,
      error: 'Unable to complete verification check right now. Please try again.',
    };
  }
}
