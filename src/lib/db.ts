import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export interface DatabaseConnectionDiagnostics {
  hasDatabaseUrl: boolean;
  hasDirectUrl: boolean;
  databaseUsesPooler: boolean;
  directUsesPooler: boolean;
  pgbouncerEnabled: boolean;
  isSupabaseTarget: boolean;
  warnings: string[];
}

function isPoolerUrl(parsed: URL): boolean {
  const host = parsed.hostname.toLowerCase();
  return (
    parsed.port === '6543' ||
    host.includes('-pooler.') ||
    parsed.searchParams.get('pgbouncer') === 'true'
  );
}

/**
 * Ensures Supabase Transaction Pooler URLs (port 6543 / *.pooler.supabase.com)
 * and serverless PgBouncer connections always include `pgbouncer=true` so Prisma
 * disables prepared statements and never fails with PostgreSQL `42P05` errors.
 * On Vercel serverless runtimes, also bounds `connection_limit`, `pool_timeout`,
 * and `connect_timeout` when unset to prevent exhausting free-tier connection slots.
 */
export function normalizeDatabaseUrl(rawUrl?: string): string | undefined {
  if (!rawUrl || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    const isSupabaseTxPooler = parsed.port === '6543';
    const isPooler = isPoolerUrl(parsed);
    const isServerless = process.env.VERCEL === '1';

    let mutated = false;

    if (isSupabaseTxPooler && !parsed.searchParams.has('pgbouncer')) {
      parsed.searchParams.set('pgbouncer', 'true');
      mutated = true;
    }

    if (isServerless && (isPooler || host.includes('supabase.') || host.includes('neon.tech'))) {
      if (!parsed.searchParams.has('connection_limit')) {
        parsed.searchParams.set('connection_limit', '1');
        mutated = true;
      }
      if (!parsed.searchParams.has('pool_timeout')) {
        parsed.searchParams.set('pool_timeout', '15');
        mutated = true;
      }
      if (!parsed.searchParams.has('connect_timeout')) {
        parsed.searchParams.set('connect_timeout', '10');
        mutated = true;
      }
    }

    return mutated ? parsed.toString() : rawUrl;
  } catch {
    return rawUrl;
  }
}

/**
 * Inspects DATABASE_URL and DIRECT_URL topology safely without exposing credentials.
 */
export function inspectDatabaseConnectionConfig(
  rawDbUrl?: string,
  rawDirectUrl?: string
): DatabaseConnectionDiagnostics {
  const warnings: string[] = [];
  const cleanDb = rawDbUrl?.trim() || '';
  const cleanDirect = rawDirectUrl?.trim() || '';
  const hasDatabaseUrl = Boolean(cleanDb && cleanDb !== '[SENSITIVE]');
  const hasDirectUrl = Boolean(cleanDirect && cleanDirect !== '[SENSITIVE]');

  let databaseUsesPooler = false;
  let directUsesPooler = false;
  let pgbouncerEnabled = false;
  let isSupabaseTarget = false;

  if (hasDatabaseUrl) {
    try {
      const parsedDb = new URL(cleanDb);
      const host = parsedDb.hostname.toLowerCase();
      isSupabaseTarget = host.includes('supabase.co') || host.includes('supabase.com');
      databaseUsesPooler = isPoolerUrl(parsedDb);
      pgbouncerEnabled = parsedDb.searchParams.get('pgbouncer') === 'true' || parsedDb.port === '6543';

      if (isSupabaseTarget && !databaseUsesPooler && parsedDb.port !== '6543') {
        warnings.push(
          'DATABASE_URL targets Supabase without Transaction Pooler port 6543 — serverless traffic should use the pooled :6543 URL with pgbouncer=true.'
        );
      }
      if (databaseUsesPooler && parsedDb.port === '6543' && parsedDb.searchParams.get('pgbouncer') !== 'true') {
        warnings.push(
          'DATABASE_URL uses port 6543 without explicit pgbouncer=true (auto-normalized at runtime, but add ?pgbouncer=true to Vercel env).'
        );
      }
    } catch {
      warnings.push('DATABASE_URL could not be parsed as a valid PostgreSQL connection URI.');
    }
  }

  if (hasDirectUrl) {
    try {
      const parsedDirect = new URL(cleanDirect);
      const host = parsedDirect.hostname.toLowerCase();
      if (host.includes('supabase.co') || host.includes('supabase.com')) {
        isSupabaseTarget = true;
      }
      directUsesPooler =
        parsedDirect.port === '6543' || parsedDirect.searchParams.get('pgbouncer') === 'true';

      if (directUsesPooler) {
        warnings.push(
          'DIRECT_URL points to a transaction pooler (:6543 or pgbouncer=true) — Prisma migrations and pg_dump require direct/session port 5432 without pgbouncer=true.'
        );
      }
    } catch {
      warnings.push('DIRECT_URL could not be parsed as a valid PostgreSQL connection URI.');
    }
  } else if (hasDatabaseUrl) {
    warnings.push(
      'DIRECT_URL is not set — required for Prisma CLI migrations (npm run db:migrate:deploy) and non-pooled backups.'
    );
  }

  return {
    hasDatabaseUrl,
    hasDirectUrl,
    databaseUsesPooler,
    directUsesPooler,
    pgbouncerEnabled,
    isSupabaseTarget,
    warnings,
  };
}

function createPrismaClient(): PrismaClient {
  const normalizedUrl = normalizeDatabaseUrl(process.env.DATABASE_URL);
  return new PrismaClient({
    ...(normalizedUrl ? { datasources: { db: { url: normalizedUrl } } } : {}),
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
}

// Reuse PrismaClient across hot reloads in dev AND across warm serverless invocations in production
export const prisma = globalForPrisma.prisma ?? createPrismaClient();
globalForPrisma.prisma = prisma;

export default prisma;
