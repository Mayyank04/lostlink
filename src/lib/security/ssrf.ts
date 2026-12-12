import { URL } from 'url';

const PRIVATE_IPV4_PATTERNS = [
  /^0\.\d{1,3}\.\d{1,3}\.\d{1,3}$/, // 0.0.0.0/8
  /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/, // 127.0.0.0/8 (Loopback)
  /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/, // 10.0.0.0/8 (RFC1918)
  /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}$/, // 100.64.0.0/10 (CGNAT)
  /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/, // 172.16.0.0/12 (RFC1918)
  /^192\.168\.\d{1,3}\.\d{1,3}$/, // 192.168.0.0/16 (RFC1918)
  /^169\.254\.\d{1,3}\.\d{1,3}$/, // 169.254.0.0/16 (Link-local / Cloud metadata)
];

const RESTRICTED_HOSTNAMES = new Set([
  'localhost',
  'metadata.google.internal',
  'metadata',
  'instance-data',
  '169.254.169.254',
]);

export interface SafeUrlCheckResult {
  safe: boolean;
  reason?: string;
  normalizedUrl?: string;
}

function isRestrictedIpv6(hostname: string): boolean {
  const bare = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!bare.includes(':')) return false;
  if (bare === '::1' || bare === '::' || bare === '0:0:0:0:0:0:0:1' || bare === '0:0:0:0:0:0:0:0') {
    return true;
  }
  if (bare.startsWith('fe80:') || bare.startsWith('fc') || bare.startsWith('fd')) {
    return true;
  }
  // IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1)
  if (bare.startsWith('::ffff:')) {
    const tail = bare.slice(7);
    if (PRIVATE_IPV4_PATTERNS.some((p) => p.test(tail))) return true;
    return true; // Reject all IPv4-mapped IPv6 literals conservatively
  }
  return false;
}

/**
 * Validates a URL against SSRF, XSS scheme injection (javascript:, data:),
 * loopback/private/link-local IPv4 and IPv6 literals, and cloud metadata endpoints.
 */
export function validateSafeUrl(
  inputUrl: string,
  options: {
    allowedProtocols?: string[];
    allowedPorts?: number[];
    allowedDomains?: string[];
    allowRelative?: boolean;
  } = {}
): SafeUrlCheckResult {
  if (!inputUrl || typeof inputUrl !== 'string') {
    return { safe: false, reason: 'Empty or invalid URL input' };
  }

  const trimmed = inputUrl.trim();

  if (options.allowRelative && trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return { safe: true, normalizedUrl: trimmed };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { safe: false, reason: 'Malformed URL' };
  }

  const allowedProtocols = options.allowedProtocols || ['https:', 'http:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    return {
      safe: false,
      reason: `Disallowed protocol: ${parsed.protocol}. Only ${allowedProtocols.join(', ')} permitted.`,
    };
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.+$/, '');

  if (
    RESTRICTED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    return { safe: false, reason: `Restricted internal hostname: ${hostname}` };
  }

  if (isRestrictedIpv6(hostname)) {
    return { safe: false, reason: 'Restricted IPv6 address rejected' };
  }

  for (const pattern of PRIVATE_IPV4_PATTERNS) {
    if (pattern.test(hostname)) {
      return { safe: false, reason: `Private/link-local IPv4 address rejected: ${hostname}` };
    }
  }

  const port = parsed.port ? parseInt(parsed.port, 10) : parsed.protocol === 'https:' ? 443 : 80;
  const allowedPorts = options.allowedPorts || [80, 443];
  if (!allowedPorts.includes(port)) {
    return { safe: false, reason: `Non-standard port rejected: ${port}` };
  }

  if (options.allowedDomains && options.allowedDomains.length > 0) {
    const isDomainAllowed = options.allowedDomains.some(
      (d) => hostname === d.toLowerCase() || hostname.endsWith(`.${d.toLowerCase()}`)
    );
    if (!isDomainAllowed) {
      return { safe: false, reason: `Domain ${hostname} is not in the approved allowlist` };
    }
  }

  return { safe: true, normalizedUrl: parsed.toString() };
}
