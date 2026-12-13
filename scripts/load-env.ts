import fs from 'fs';
import path from 'path';

/**
 * Safely loads `.env` and `.env.local` for standalone tsx CLI scripts
 * (`prisma/init-production.ts`, `scripts/bootstrap-super-admin.ts`, `scripts/doctor.ts`).
 *
 * Precedence (highest to lowest):
 * 1. Already-exported shell environment variables (NEVER overwritten)
 * 2. `.env.local`
 * 3. `.env`
 */
function parseEnvFile(filePath: string): Record<string, string> {
  if (!fs.existsSync(filePath)) return {};
  const raw = fs.readFileSync(filePath, 'utf8');
  const parsed: Record<string, string> = {};

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).replace(/^export\s+/, '').trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;

    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    } else {
      const commentIdx = value.indexOf(' #');
      if (commentIdx !== -1) {
        value = value.slice(0, commentIdx).trim();
      }
    }
    parsed[key] = value;
  }

  return parsed;
}

export function loadCliEnv(cwd = process.cwd()): { loadedFiles: string[] } {
  const loadedFiles: string[] = [];
  const merged: Record<string, string> = {};

  for (const filename of ['.env', '.env.local']) {
    const fullPath = path.join(cwd, filename);
    if (fs.existsSync(fullPath)) {
      const entries = parseEnvFile(fullPath);
      Object.assign(merged, entries);
      loadedFiles.push(filename);
    }
  }

  for (const [key, value] of Object.entries(merged)) {
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }

  return { loadedFiles };
}

/**
 * Returns a safe, credential-free summary of a PostgreSQL connection URL
 * (e.g. `aws-0-ap-south-1.pooler.supabase.com:6543/postgres`) for operator verification.
 */
export function describeDatabaseTarget(rawUrl?: string | null): string {
  if (!rawUrl || !rawUrl.trim()) {
    return '(NOT SET)';
  }
  try {
    const parsed = new URL(rawUrl.trim());
    const dbName = parsed.pathname.replace(/^\//, '') || '(default)';
    const port = parsed.port ? `:${parsed.port}` : '';
    const ssl = parsed.searchParams.get('sslmode');
    const pgbouncer = parsed.searchParams.get('pgbouncer');
    const flags = [
      ssl ? `sslmode=${ssl}` : null,
      pgbouncer ? `pgbouncer=${pgbouncer}` : null,
    ]
      .filter(Boolean)
      .join(', ');
    return `${parsed.hostname}${port}/${dbName}${flags ? ` (${flags})` : ''}`;
  } catch {
    return '(INVALID DATABASE URL FORMAT)';
  }
}
