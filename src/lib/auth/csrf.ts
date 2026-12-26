import { NextRequest } from 'next/server';

function getAllowedHosts(req: Request | NextRequest): Set<string> {
  const hosts = new Set<string>();

  const host = req.headers.get('host')?.trim().toLowerCase();
  if (host) hosts.add(host);

  // Security fix (M-9): Only trust X-Forwarded-Host behind Vercel's trusted edge proxy or local dev
  if (process.env.VERCEL === '1' || process.env.NODE_ENV !== 'production') {
    const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase();
    if (forwardedHost) hosts.add(forwardedHost);
  }

  const appUrls = [
    process.env.APP_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
  ];

  for (const raw of appUrls) {
    if (!raw) continue;
    try {
      hosts.add(new URL(raw).host.toLowerCase());
    } catch {
      // Ignore malformed env URL
    }
  }

  return hosts;
}

/**
 * Validates Origin, Referer, and Sec-Fetch-Site headers on state-changing requests to prevent CSRF.
 */
export function validateCsrfOrigin(req: Request | NextRequest): { valid: boolean; reason?: string } {
  const method = req.method.toUpperCase();

  // Safe read-only HTTP methods are exempt from CSRF checks
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    return { valid: true };
  }

  // 1. Check Sec-Fetch-Site header (modern browsers)
  const fetchSite = req.headers.get('sec-fetch-site')?.toLowerCase();
  if (fetchSite === 'cross-site') {
    return { valid: false, reason: 'Cross-site request blocked by Sec-Fetch-Site policy' };
  }

  const allowedHosts = getAllowedHosts(req);

  // 2. Validate Origin header when present
  const origin = req.headers.get('origin');
  if (origin) {
    if (origin === 'null') {
      return { valid: false, reason: 'Opaque null Origin rejected' };
    }
    try {
      const originUrl = new URL(origin);
      const originHost = originUrl.host.toLowerCase();
      if (!allowedHosts.has(originHost)) {
        if (
          process.env.NODE_ENV !== 'production' &&
          (originUrl.hostname === 'localhost' || originUrl.hostname === '127.0.0.1') &&
          Array.from(allowedHosts).some((h) => h.startsWith('localhost') || h.startsWith('127.0.0.1'))
        ) {
          return { valid: true };
        }
        return { valid: false, reason: `Origin host mismatch: ${originHost}` };
      }
      return { valid: true };
    } catch {
      return { valid: false, reason: 'Malformed Origin header' };
    }
  }

  // 3. Fallback to Referer header when Origin is absent on browser requests
  const referer = req.headers.get('referer');
  if (referer) {
    try {
      const refUrl = new URL(referer);
      const refHost = refUrl.host.toLowerCase();
      if (!allowedHosts.has(refHost)) {
        return { valid: false, reason: `Referer host mismatch: ${refHost}` };
      }
      return { valid: true };
    } catch {
      return { valid: false, reason: 'Malformed Referer header' };
    }
  }

  // 4. Security fix (M-9): In production, reject ANY cookie-authenticated mutation missing both Origin and Referer
  if (
    process.env.NODE_ENV === 'production' &&
    req.headers.get('cookie')?.includes('lostlink_session=')
  ) {
    return { valid: false, reason: 'Missing Origin or Referer header on cookie-authenticated mutation' };
  }

  return { valid: true };
}
