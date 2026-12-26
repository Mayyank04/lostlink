import { z } from 'zod';

const SAFE_RELATIVE_ASSET_REGEX = /^\/[a-zA-Z0-9._/-]+$/;

/**
 * Validates that a URL uses strictly `http:` or `https:` without embedded credentials
 * (blocks `javascript:`, `data:`, `vbscript:`, `file:`, `blob:` XSS vectors — M-6).
 */
export function isSafeHttpUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return false;
    }
    if (parsed.username || parsed.password) {
      return false;
    }
    if (!parsed.hostname) return false;
    return true;
  } catch {
    return false;
  }
}

export function isSafeLogoUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  if (
    trimmed.startsWith('/') &&
    !trimmed.startsWith('//') &&
    !trimmed.startsWith('/\\') &&
    !trimmed.includes('..') &&
    SAFE_RELATIVE_ASSET_REGEX.test(trimmed)
  ) {
    return true;
  }
  return isSafeHttpUrl(trimmed);
}

/**
 * Returns a safe external `http(s)` href for UI `<a href>` rendering, or null if unsafe.
 */
export function toSafeExternalHref(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  return isSafeHttpUrl(trimmed) ? trimmed : null;
}

export const safeOptionalHttpUrlSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    return val.trim();
  })
  .refine((val) => val === undefined || val === null || val === '' || isSafeHttpUrl(val), {
    message: 'Website URL must be a valid http:// or https:// address.',
  })
  .optional();

export const safeOptionalLogoUrlSchema = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((val) => {
    if (val === undefined) return undefined;
    if (val === null) return null;
    return val.trim();
  })
  .refine((val) => val === undefined || val === null || val === '' || isSafeLogoUrl(val), {
    message: 'Logo URL must be a valid http(s) URL or a relative asset path starting with /.',
  })
  .optional();
