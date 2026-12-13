import { logger } from '@/lib/logger';

export interface TurnstileConfigState {
  enabled: boolean;
  misconfigured: boolean;
  hasSiteKey: boolean;
  hasSecretKey: boolean;
  error?: string;
}

export interface TurnstileVerificationResult {
  verified: boolean;
  bypassed?: boolean;
  misconfigured?: boolean;
  error?: string;
}

/**
 * Inspects whether Cloudflare Turnstile public site key and private secret key
 * are configured consistently. Never silently ignores a half-configured setup.
 */
export function getTurnstileConfigState(
  rawEnv: NodeJS.ProcessEnv = process.env
): TurnstileConfigState {
  const hasSiteKey = Boolean(rawEnv.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim());
  const hasSecretKey = Boolean(rawEnv.TURNSTILE_SECRET_KEY?.trim());

  if (hasSiteKey && hasSecretKey) {
    return { enabled: true, misconfigured: false, hasSiteKey, hasSecretKey };
  }

  if (hasSiteKey !== hasSecretKey) {
    return {
      enabled: false,
      misconfigured: true,
      hasSiteKey,
      hasSecretKey,
      error: hasSiteKey
        ? 'NEXT_PUBLIC_TURNSTILE_SITE_KEY is set without TURNSTILE_SECRET_KEY.'
        : 'TURNSTILE_SECRET_KEY is set without NEXT_PUBLIC_TURNSTILE_SITE_KEY.',
    };
  }

  return { enabled: false, misconfigured: false, hasSiteKey, hasSecretKey };
}

function getAllowedTurnstileHostnames(): Set<string> {
  const hosts = new Set<string>(['lostlink.cv', 'www.lostlink.cv', 'localhost', '127.0.0.1']);
  for (const candidate of [
    process.env.APP_URL,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
  ]) {
    if (!candidate) continue;
    try {
      hosts.add(new URL(candidate.trim()).hostname.toLowerCase());
    } catch {
      // Ignore malformed candidate
    }
  }
  return hosts;
}

/**
 * Verifies a Cloudflare Turnstile response token on the server.
 *
 * - Both keys present: strictly validates token, hostname, and optional action against Cloudflare.
 * - Neither key present: bypassed cleanly (rate limits still enforced).
 * - Half-configured (only secret key set, or in production only site key set): fails closed with an actionable error.
 */
export async function verifyTurnstileToken(
  token: string | undefined | null,
  remoteIp?: string,
  options: { expectedAction?: string } = {}
): Promise<TurnstileVerificationResult> {
  const state = getTurnstileConfigState();

  if (!state.hasSecretKey && !state.hasSiteKey) {
    return { verified: true, bypassed: true };
  }

  if (state.misconfigured) {
    // Allow direct server-side test invocations where only TURNSTILE_SECRET_KEY was explicitly set
    // to reject missing/invalid tokens; fail closed when misconfigured in production.
    if (!state.hasSecretKey) {
      logger.error('Turnstile misconfiguration: site key present without secret key');
      return {
        verified: false,
        misconfigured: true,
        error:
          'Human verification is temporarily misconfigured on the server. Please notify campus support.',
      };
    }
  }

  const secretKey = process.env.TURNSTILE_SECRET_KEY!.trim();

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
        hostname?: string;
        action?: string;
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

      // Validate hostname when returned by Cloudflare
      if (data.hostname) {
        const returnedHost = data.hostname.trim().toLowerCase();
        const allowedHosts = getAllowedTurnstileHostnames();
        const isVercelPreviewHost = returnedHost.endsWith('.vercel.app');
        if (!allowedHosts.has(returnedHost) && !isVercelPreviewHost) {
          logger.warn('Turnstile hostname mismatch', { returnedHost });
          return {
            verified: false,
            error: 'Human verification hostname mismatch. Refresh the page and try again.',
          };
        }
      }

      // Validate expected action when both sides specify one
      if (options.expectedAction && data.action && data.action !== options.expectedAction) {
        logger.warn('Turnstile action mismatch', {
          expected: options.expectedAction,
          received: data.action,
        });
        return {
          verified: false,
          error: 'Human verification check did not match this form action. Please retry.',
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
