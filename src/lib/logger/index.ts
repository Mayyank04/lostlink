import crypto from 'crypto';

/**
 * Structured Redaction Logger
 * Sanitizes secrets, tokens, OTPs, cookies, connection strings, and student PII before output.
 */

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'token',
  'sessiontoken',
  'secret',
  'authsecret',
  'sessionsecret',
  'nextauthsecret',
  'otphmacsecret',
  'evidenceencryptionkey',
  'code',
  'otp',
  'codehash',
  'rawotp',
  'handovercode',
  'exchangeotp',
  'qrtoken',
  'qrtokenhash',
  'authorization',
  'cookie',
  'setcookie',
  'apikey',
  'apikeyhash',
  'xcampusworkerkey',
  'accesskey',
  'secretaccesskey',
  'servicerolekey',
  'privateevidence',
  'encryptedevidence',
  'privateevidencereference',
  'studentidentifier',
  'studentidnumber',
  'phone',
  'phonenumber',
]);

export function createRequestId(): string {
  return crypto.randomBytes(6).toString('hex');
}

function redactInner<T>(data: T, seen: WeakSet<object>): T {
  if (data === null || data === undefined) return data;

  if (typeof data === 'string') {
    let sanitized = data.replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED]');
    sanitized = sanitized.replace(/(:\/\/[^:\s]+:)([^@\s]+)(@)/g, '$1[REDACTED]$3');
    sanitized = sanitized.replace(/\bre_[a-zA-Z0-9_]{10,}\b/g, '[REDACTED_RESEND_KEY]');
    return sanitized as unknown as T;
  }

  if (Array.isArray(data)) {
    if (seen.has(data)) return '[Circular]' as unknown as T;
    seen.add(data);
    return data.map((item) => redactInner(item, seen)) as unknown as T;
  }

  if (typeof data === 'object') {
    if (seen.has(data as object)) return '[Circular]' as unknown as T;
    seen.add(data as object);

    if (data instanceof Error) {
      return {
        name: data.name,
        message: redactInner(data.message, seen),
      } as unknown as T;
    }

    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
      const normalizedKey = key.toLowerCase().replace(/[^a-z]/g, '');
      if (SENSITIVE_KEYS.has(normalizedKey)) {
        result[key] = '[REDACTED]';
      } else {
        result[key] = redactInner(value, seen);
      }
    }
    return result as T;
  }

  return data;
}

export function redactSensitiveData<T>(data: T): T {
  return redactInner(data, new WeakSet<object>());
}

function writeStructuredLog(
  level: 'info' | 'warn' | 'error',
  message: string,
  meta?: unknown,
  requestId?: string
) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    ...(requestId ? { requestId } : {}),
    message: redactSensitiveData(message),
    ...(meta !== undefined ? { meta: redactSensitiveData(meta) } : {}),
  };

  if (level === 'error') {
    console.error(JSON.stringify(entry));
  } else if (level === 'warn') {
    console.warn(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}

export const logger = {
  info(message: string, meta?: unknown, requestId?: string) {
    writeStructuredLog('info', message, meta, requestId);
  },

  warn(message: string, meta?: unknown, requestId?: string) {
    writeStructuredLog('warn', message, meta, requestId);
  },

  error(message: string, error?: unknown, requestId?: string) {
    writeStructuredLog('error', message, error, requestId);
  },
};
