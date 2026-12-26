import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

interface RateLimitRecord {
  count: number;
  resetTime: number;
}

const MAX_MEMORY_ENTRIES = 2000;
const rateLimitMap = new Map<string, RateLimitRecord>();

function pruneMemoryMap(now: number): void {
  if (rateLimitMap.size < MAX_MEMORY_ENTRIES) return;
  for (const [key, record] of rateLimitMap.entries()) {
    if (record.resetTime <= now) {
      rateLimitMap.delete(key);
    }
  }
  if (rateLimitMap.size >= MAX_MEMORY_ENTRIES) {
    const firstKey = rateLimitMap.keys().next().value;
    if (firstKey) rateLimitMap.delete(firstKey);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetInMs: number;
  unavailable?: boolean;
}

/**
 * Lightweight in-memory fallback rate limiter (strictly bounded, ZERO setInterval timers).
 * Use checkDistributedRateLimit() for all security-sensitive API routes.
 */
export function checkRateLimit(
  identifier: string,
  maxAttempts = 10,
  windowMs = 60 * 1000
): RateLimitResult {
  const now = Date.now();
  pruneMemoryMap(now);

  const record = rateLimitMap.get(identifier);
  if (!record || record.resetTime <= now) {
    rateLimitMap.set(identifier, {
      count: 1,
      resetTime: now + windowMs,
    });
    return {
      allowed: true,
      remaining: Math.max(0, maxAttempts - 1),
      resetInMs: windowMs,
    };
  }

  if (record.count >= maxAttempts) {
    return {
      allowed: false,
      remaining: 0,
      resetInMs: Math.max(0, record.resetTime - now),
    };
  }

  record.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - record.count),
    resetInMs: Math.max(0, record.resetTime - now),
  };
}

export interface DistributedRateLimitOptions {
  /**
   * When true (default in production for sensitive security endpoints),
   * denies the request if shared database rate limiting is unavailable.
   */
  failClosed?: boolean;
}

/**
 * Concurrency-safe, atomic PostgreSQL-backed distributed rate limiter.
 * Uses a single atomic INSERT ... ON CONFLICT DO UPDATE ... RETURNING statement
 * so concurrent requests across Vercel serverless functions cannot race past maxAttempts.
 */
export async function checkDistributedRateLimit(
  identifier: string,
  maxAttempts = 10,
  windowMs = 60 * 1000,
  options: DistributedRateLimitOptions = {}
): Promise<RateLimitResult> {
  const failClosed = options.failClosed ?? process.env.NODE_ENV === 'production';
  const nowMs = Date.now();
  const nextExpireAt = new Date(nowMs + windowMs);

  try {
    const rows = await prisma.$queryRaw<Array<{ points: number; expireAt: Date }>>`
      INSERT INTO "RateLimitBucket" ("key", "points", "expireAt", "updatedAt")
      VALUES (${identifier}, 1, ${nextExpireAt}, NOW())
      ON CONFLICT ("key") DO UPDATE
      SET
        "points" = CASE
          WHEN "RateLimitBucket"."expireAt" <= NOW() THEN 1
          ELSE "RateLimitBucket"."points" + 1
        END,
        "expireAt" = CASE
          WHEN "RateLimitBucket"."expireAt" <= NOW() THEN EXCLUDED."expireAt"
          ELSE "RateLimitBucket"."expireAt"
        END,
        "updatedAt" = NOW()
      RETURNING "points", "expireAt"
    `;

    const row = rows[0];
    if (!row) {
      throw new Error('Atomic rate limit query returned no row');
    }

    const resetInMs = Math.max(0, new Date(row.expireAt).getTime() - Date.now());
    const allowed = row.points <= maxAttempts;

    return {
      allowed,
      remaining: Math.max(0, maxAttempts - row.points),
      resetInMs,
    };
  } catch (error) {
    if (failClosed) {
      console.error('[RateLimit] Shared PostgreSQL rate limiter unavailable (fail-closed):', error);
      return {
        allowed: false,
        remaining: 0,
        resetInMs: 30_000,
        unavailable: true,
      };
    }

    // Non-production fallback for unit tests without DB
    return checkRateLimit(identifier, maxAttempts, windowMs);
  }
}

/**
 * Convenience helper for Next.js Route Handlers: enforces a distributed rate limit
 * and returns a ready-to-send 429/503 NextResponse (with Retry-After) when blocked,
 * or null when the request is allowed.
 */
export async function enforceRateLimit(
  identifier: string,
  maxAttempts: number,
  windowMs: number,
  options: DistributedRateLimitOptions & { message?: string } = {}
): Promise<NextResponse | null> {
  const rate = await checkDistributedRateLimit(identifier, maxAttempts, windowMs, {
    failClosed: options.failClosed,
  });
  if (rate.allowed) return null;

  const retryAfterSeconds = Math.max(1, Math.ceil(rate.resetInMs / 1000));
  return NextResponse.json(
    {
      error: rate.unavailable
        ? 'Service is temporarily unavailable. Please try again shortly.'
        : options.message || 'Too many requests. Please wait a moment before trying again.',
    },
    {
      status: rate.unavailable ? 503 : 429,
      headers: rate.unavailable ? undefined : { 'Retry-After': String(retryAfterSeconds) },
    }
  );
}

/**
 * Cleans up expired rate-limit buckets (invoked from maintenance cron or admin cleanup).
 */
export async function cleanupExpiredRateLimitBuckets(): Promise<number> {
  const res = await prisma.rateLimitBucket.deleteMany({
    where: { expireAt: { lt: new Date() } },
  });
  return res.count;
}

/**
 * Extracts and sanitizes the client IP address safely for Vercel and standard reverse proxies.
 * Prioritizes platform-injected headers that cannot be trivially spoofed when running on Vercel.
 */
export function getClientIp(req: Request): string {
  const sanitize = (raw: string | null): string | null => {
    if (!raw) return null;
    const candidate = raw.split(',')[0]?.trim();
    if (!candidate || candidate.length > 64) return null;
    // Allow IPv4 and IPv6 literal characters only
    if (!/^[a-fA-F0-9:.]+$/.test(candidate)) return null;
    return candidate;
  };

  // Vercel's trusted edge-injected header takes highest priority
  const vercelIp = sanitize(req.headers.get('x-vercel-forwarded-for'));
  if (vercelIp) return vercelIp;

  // Cloudflare trusted edge header (only when deployed behind Cloudflare)
  const cfIp = sanitize(req.headers.get('cf-connecting-ip'));
  if (cfIp) return cfIp;

  // Real-IP header set by Vercel/Nginx ingress
  const realIp = sanitize(req.headers.get('x-real-ip'));
  if (realIp) return realIp;

  // Standard X-Forwarded-For fallback
  const forwarded = sanitize(req.headers.get('x-forwarded-for'));
  if (forwarded) return forwarded;

  return '127.0.0.1';
}
