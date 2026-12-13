import { PrismaClient } from '@prisma/client';

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

/**
 * Ensures Supabase Transaction Pooler URLs (port 6543 / *.pooler.supabase.com)
 * always include `pgbouncer=true` so Prisma disables prepared statements in
 * serverless environments and never crashes with PostgreSQL `42P05` errors.
 */
export function normalizeDatabaseUrl(rawUrl?: string): string | undefined {
  if (!rawUrl || !rawUrl.trim()) return undefined;
  try {
    const parsed = new URL(rawUrl.trim());
    const isSupabaseTxPooler =
      parsed.port === '6543' ||
      (parsed.hostname.includes('pooler.supabase.com') && parsed.port === '6543');

    if (isSupabaseTxPooler) {
      if (!parsed.searchParams.has('pgbouncer')) {
        parsed.searchParams.set('pgbouncer', 'true');
      }
      if (process.env.VERCEL === '1' && !parsed.searchParams.has('connection_limit')) {
        parsed.searchParams.set('connection_limit', '1');
      }
      return parsed.toString();
    }
    return rawUrl;
  } catch {
    return rawUrl;
  }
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
