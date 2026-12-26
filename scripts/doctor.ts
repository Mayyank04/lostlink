#!/usr/bin/env tsx
// ==============================================================================
// LOSTLINK — READ-ONLY PRODUCTION DIAGNOSTIC COMMAND (`npm run doctor`)
//
// Strictly read-only: NEVER writes to the database, NEVER prints secret values,
// NEVER prints administrator passwords, and NEVER prints student PII/IDs.
// ==============================================================================

import { loadCliEnv, describeDatabaseTarget } from './load-env';
const { loadedFiles } = loadCliEnv();

import fs from 'fs';
import path from 'path';
import { PrismaClient, CollegeStatus, DomainStatus, UserRole, UserStatus } from '@prisma/client';
import { inspectDatabaseConnectionConfig, normalizeDatabaseUrl } from '../src/lib/db';
import { isWeakOrPlaceholderSecret } from '../src/lib/config/env';
import {
  getDefaultInstitutionSlug,
  getInstitutionSlugAliases,
  isMultiUniversityEnabled,
} from '../src/lib/config/institution';
import { getTurnstileConfigState } from '../src/lib/security/turnstile';
import { storageConfig } from '../src/lib/config/storage';

type CheckLevel = 'PASS' | 'WARN' | 'FAIL';

interface CheckRow {
  area: string;
  level: CheckLevel;
  detail: string;
}

const rows: CheckRow[] = [];

function record(area: string, level: CheckLevel, detail: string) {
  rows.push({ area, level, detail });
}

async function runDoctor() {
  const cwd = process.cwd();
  const isJsonOutput = process.argv.includes('--json');
  const isProdTarget =
    process.env.NODE_ENV === 'production' ||
    process.argv.includes('--prod') ||
    process.env.VERCEL === '1';

  if (!isJsonOutput) {
    console.log('\n=====================================================================');
    console.log('   LostLink — Production Readiness Doctor (Read-Only)');
    console.log('=====================================================================');
    console.log(`Loaded env files: ${loadedFiles.length > 0 ? loadedFiles.join(', ') : '(shell env only)'}`);
    console.log(`Mode evaluated:   ${isProdTarget ? 'PRODUCTION' : process.env.NODE_ENV || 'development'}\n`);
  }

  // 1. Node.js compatibility
  const majorNode = Number(process.versions.node.split('.')[0] || 0);
  record(
    'Node.js Runtime',
    majorNode >= 20 ? 'PASS' : 'FAIL',
    `v${process.versions.node} (package.json declares engines.node = 24.x)`
  );

  // 2. Dependencies & Prisma Client
  const prismaClientGenerated = fs.existsSync(
    path.join(cwd, 'node_modules', '.prisma', 'client', 'index.js')
  );
  record(
    'Dependencies & Prisma Client',
    prismaClientGenerated ? 'PASS' : 'FAIL',
    prismaClientGenerated
      ? 'node_modules installed and Prisma Client generated'
      : 'Prisma Client missing — run "npm ci && npx prisma generate"'
  );

  // 2b. Self-hosted WOFF2 fonts (prevents Vercel build-time next/font/google loader crashes)
  const requiredFonts = [
    'src/app/fonts/inter-latin.woff2',
    'src/app/fonts/manrope-latin.woff2',
    'src/app/fonts/geist-mono-latin.woff2',
  ];
  const missingFonts = requiredFonts.filter((rel) => !fs.existsSync(path.join(cwd, rel)));
  record(
    'Self-Hosted Fonts',
    missingFonts.length === 0 ? 'PASS' : 'FAIL',
    missingFonts.length === 0
      ? 'All 3 SIL-OFL WOFF2 variable fonts present (zero build-time Google Fonts network dependency)'
      : `Missing local font file(s): ${missingFonts.join(', ')}`
  );

  // 3. Canonical URL & Launch Flags
  const appUrl = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || '').trim();
  const multiUni = isMultiUniversityEnabled();
  const defaultSlug = getDefaultInstitutionSlug();
  record(
    'Canonical URL (APP_URL)',
    appUrl.startsWith('https://')
      ? 'PASS'
      : isProdTarget
      ? 'FAIL'
      : 'WARN',
    appUrl
      ? `${appUrl} (multi-university=${multiUni}, defaultSlug=${defaultSlug})`
      : 'APP_URL not set (required in production, e.g. https://lostlink.cv)'
  );

  // 4. Sandbox & Demo Flags
  const sandboxSet =
    process.env.AUTH_SANDBOX_MODE === 'true' || process.env.NEXT_PUBLIC_AUTH_SANDBOX_MODE === 'true';
  const demoSet = process.env.NEXT_PUBLIC_DEMO_MODE === 'true';
  record(
    'Sandbox & Demo Mode',
    !sandboxSet && !demoSet ? 'PASS' : isProdTarget ? 'FAIL' : 'WARN',
    !sandboxSet && !demoSet
      ? 'Disabled (safe for public deployment)'
      : `Enabled in env (sandbox=${sandboxSet}, demo=${demoSet}) — must be false in production`
  );

  // 5. Cryptographic Secrets (presence & strength only — NEVER prints values)
  const authSecretOk = !isWeakOrPlaceholderSecret(
    process.env.AUTH_SECRET || process.env.SESSION_SECRET || process.env.NEXTAUTH_SECRET,
    32
  );
  const evidenceKeyOk = !isWeakOrPlaceholderSecret(process.env.EVIDENCE_ENCRYPTION_KEY, 32);
  const otpSecretOk = !isWeakOrPlaceholderSecret(process.env.OTP_HMAC_SECRET, 32);
  const cronSecretOk = !isWeakOrPlaceholderSecret(process.env.CRON_SECRET, 16);
  record(
    'Cryptographic Secrets',
    authSecretOk && evidenceKeyOk && otpSecretOk
      ? cronSecretOk || !isProdTarget
        ? 'PASS'
        : 'WARN'
      : isProdTarget
      ? 'FAIL'
      : 'WARN',
    `AUTH_SECRET=${authSecretOk ? 'set' : 'MISSING/WEAK'}, EVIDENCE_ENCRYPTION_KEY=${
      evidenceKeyOk ? 'set' : 'MISSING/WEAK'
    }, OTP_HMAC_SECRET=${otpSecretOk ? 'set' : 'MISSING/WEAK'}, CRON_SECRET=${
      cronSecretOk ? 'set' : 'unset'
    }`
  );

  // 6. Email Provider Configuration
  const emailProvider = (process.env.EMAIL_PROVIDER || '').toLowerCase();
  const resendReady =
    emailProvider === 'resend' &&
    Boolean(process.env.RESEND_API_KEY?.trim()) &&
    !isWeakOrPlaceholderSecret(process.env.RESEND_API_KEY, 12);
  const smtpReady =
    emailProvider === 'smtp' &&
    Boolean(process.env.SMTP_HOST?.trim() && process.env.SMTP_USER?.trim() && process.env.SMTP_PASSWORD?.trim());
  const emailFrom = (process.env.EMAIL_FROM || 'LostLink <noreply@mail.lostlink.cv>').trim();
  const emailFromLower = emailFrom.toLowerCase();
  const senderDomainOk =
    emailFrom.includes('@') &&
    (!isProdTarget ||
      (!emailFromLower.includes('.local') &&
        !emailFromLower.includes('@example.com') &&
        !emailFromLower.includes('@localhost')));
  record(
    'Email Provider',
    (resendReady || smtpReady) && senderDomainOk ? 'PASS' : isProdTarget ? 'FAIL' : 'WARN',
    !senderDomainOk
      ? `EMAIL_FROM="${emailFrom}" uses a non-routable/local domain — configure a verified production sender`
      : resendReady
      ? `resend configured (from: ${emailFrom})`
      : smtpReady
      ? `smtp configured (from: ${emailFrom})`
      : `provider="${emailProvider || 'unset'}" — set EMAIL_PROVIDER=resend + RESEND_API_KEY for production`
  );

  // 7. Storage Provider Configuration
  const sp = storageConfig.provider;
  const supabaseStorageOk =
    sp === 'supabase' &&
    Boolean(process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
  const s3StorageOk =
    (sp === 's3' || sp === 'r2') &&
    Boolean(process.env.STORAGE_ACCESS_KEY_ID?.trim() && process.env.STORAGE_SECRET_ACCESS_KEY?.trim());
  record(
    'Object Storage',
    supabaseStorageOk || s3StorageOk ? 'PASS' : isProdTarget ? 'FAIL' : 'WARN',
    supabaseStorageOk || s3StorageOk
      ? `${sp} configured (public bucket="${storageConfig.bucketName}", private bucket="${storageConfig.privateBucketName}")`
      : `provider="${sp}" — configure STORAGE_PROVIDER=supabase + SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY for production`
  );

  // 8. Turnstile Bot Protection
  const turnstile = getTurnstileConfigState();
  record(
    'Turnstile Bot Protection',
    turnstile.misconfigured ? 'FAIL' : turnstile.enabled ? 'PASS' : 'WARN',
    turnstile.misconfigured
      ? `MISCONFIGURED: ${turnstile.error}`
      : turnstile.enabled
      ? 'Enabled (both public site key and server secret key configured)'
      : 'Not configured (rate limits active; configure both keys for production bot protection)'
  );

  // 9. Database Connectivity, Pooling Topology, Migrations, RLS, IILM Config & Admin Accounts
  const rawDbUrl = process.env.DATABASE_URL;
  const rawDirectUrl = process.env.DIRECT_URL;
  const isRedactedPlaceholder = (v?: string) => !v || v.trim() === '[SENSITIVE]';
  const dbTopology = inspectDatabaseConnectionConfig(rawDbUrl, rawDirectUrl);

  record(
    'Direct Migration URL',
    !isRedactedPlaceholder(rawDirectUrl) && !dbTopology.directUsesPooler
      ? 'PASS'
      : dbTopology.directUsesPooler && isProdTarget
      ? 'FAIL'
      : 'WARN',
    dbTopology.directUsesPooler
      ? `DIRECT_URL (${describeDatabaseTarget(rawDirectUrl)}) points to transaction pooler (:6543/pgbouncer) — use direct port 5432 for migrations and backups`
      : !isRedactedPlaceholder(rawDirectUrl)
      ? `DIRECT_URL set (${describeDatabaseTarget(rawDirectUrl)})`
      : rawDirectUrl === '[SENSITIVE]'
      ? 'DIRECT_URL is redacted ("[SENSITIVE]" from vercel pull) — supply real DIRECT_URL locally for migrations'
      : 'DIRECT_URL not set — required for running "npm run db:migrate:deploy" against Supabase/Neon'
  );

  if (dbTopology.warnings.length > 0 && !dbTopology.directUsesPooler) {
    record('Database Pooling Topology', 'WARN', dbTopology.warnings.join(' | '));
  } else if (dbTopology.hasDatabaseUrl) {
    record(
      'Database Pooling Topology',
      'PASS',
      `DATABASE_URL pooler=${dbTopology.databaseUsesPooler}, pgbouncer=${dbTopology.pgbouncerEnabled}, DIRECT_URL direct=${!dbTopology.directUsesPooler}`
    );
  }

  if (!rawDbUrl) {
    record('Database Connectivity', 'FAIL', 'DATABASE_URL is not set');
  } else if (rawDbUrl.trim() === '[SENSITIVE]') {
    record(
      'Database Connectivity',
      'WARN',
      'DATABASE_URL is redacted ("[SENSITIVE]" from vercel pull) — export real production DATABASE_URL in your shell to test live DB connectivity'
    );
  } else {
    const normalizedUrl = normalizeDatabaseUrl(rawDbUrl);
    const prisma = new PrismaClient({
      datasources: { db: { url: normalizedUrl } },
    });

    try {
      const start = Date.now();
      await prisma.$queryRaw`SELECT 1`;
      record(
        'Database Connectivity',
        'PASS',
        `Connected in ${Date.now() - start}ms — ${describeDatabaseTarget(rawDbUrl)} (DIRECT_URL ${
          rawDirectUrl ? 'set' : 'unset'
        })`
      );

      // Local vs applied migrations
      const localMigrationsDir = path.join(cwd, 'prisma', 'migrations');
      const localMigrations = fs.existsSync(localMigrationsDir)
        ? fs
            .readdirSync(localMigrationsDir, { withFileTypes: true })
            .filter((d) => d.isDirectory())
            .map((d) => d.name)
            .sort()
        : [];

      try {
        const applied = await prisma.$queryRaw<
          Array<{ migration_name: string; finished_at: Date | null }>
        >`SELECT migration_name, finished_at FROM "_prisma_migrations" ORDER BY started_at ASC`;
        const appliedFinished = new Set(
          applied.filter((m) => m.finished_at !== null).map((m) => m.migration_name)
        );
        const missing = localMigrations.filter((m) => !appliedFinished.has(m));
        record(
          'Prisma Migrations',
          missing.length === 0 ? 'PASS' : 'FAIL',
          missing.length === 0
            ? `Up to date (${appliedFinished.size}/${localMigrations.length} migrations applied)`
            : `Missing ${missing.length} migration(s): ${missing.join(', ')} — run "npm run db:migrate:deploy"`
        );
      } catch {
        record(
          'Prisma Migrations',
          'FAIL',
          '_prisma_migrations table missing — run "npm run db:migrate:deploy"'
        );
      }

      // Row-Level Security (RLS) coverage check across public schema tables
      try {
        const rlsRows = await prisma.$queryRaw<
          Array<{ tablename: string; rowsecurity: boolean }>
        >`SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename ASC`;
        const unprotected = rlsRows.filter((r) => !r.rowsecurity).map((r) => r.tablename);
        record(
          'Row-Level Security (RLS)',
          rlsRows.length > 0 && unprotected.length === 0 ? 'PASS' : isProdTarget ? 'FAIL' : 'WARN',
          unprotected.length === 0
            ? `Enabled on all ${rlsRows.length}/${rlsRows.length} public tables`
            : `${unprotected.length}/${rlsRows.length} table(s) missing RLS: ${unprotected.slice(0, 6).join(', ')}${
                unprotected.length > 6 ? '...' : ''
              } — run migrations or prisma/supabase-rls.sql`
        );
      } catch {
        record('Row-Level Security (RLS)', 'WARN', 'Unable to inspect pg_tables rowsecurity metadata');
      }

      // Registration setting
      try {
        const openReg = await prisma.platformSetting.findUnique({
          where: { key: 'openRegistration' },
        });
        record(
          'Registration Setting',
          !openReg || openReg.value !== 'false' ? 'PASS' : 'WARN',
          openReg
            ? `openRegistration=${openReg.value}`
            : 'openRegistration row not yet created (defaults open) — run "npm run db:init"'
        );
      } catch {
        record('Registration Setting', 'FAIL', 'PlatformSetting table unreadable (migrations missing?)');
      }

      // Launch institution check (IILM University)
      try {
        const aliases = getInstitutionSlugAliases(defaultSlug);
        const matches = await prisma.college.findMany({
          where: { slug: { in: aliases } },
          include: {
            domains: true,
            campuses: { include: { locations: true } },
          },
        });

        const activeMatch = matches.find(
          (c) => c.status === CollegeStatus.ACTIVE && !c.isArchived
        );

        if (!activeMatch) {
          record(
            'IILM Institution Config',
            'FAIL',
            `No ACTIVE institution matching slug "${defaultSlug}" (aliases: ${aliases.join(
              ', '
            )}). Run: INIT_COLLEGES="iilm" npm run db:init`
          );
        } else {
          const verifiedDomains = activeMatch.domains.filter(
            (d) => d.verificationStatus === DomainStatus.VERIFIED
          );
          const pendingDomains = activeMatch.domains.filter(
            (d) => d.verificationStatus === DomainStatus.PENDING_VERIFICATION
          );
          const totalLocations = activeMatch.campuses.reduce(
            (acc, c) => acc + c.locations.length,
            0
          );
          const officialDesks = activeMatch.campuses.reduce(
            (acc, c) => acc + c.locations.filter((l) => l.hasDesk).length,
            0
          );

          record(
            'IILM Institution Config',
            matches.length > 1 ? 'WARN' : 'PASS',
            `"${activeMatch.name}" (slug=${activeMatch.slug}, status=${activeMatch.status}${
              matches.length > 1 ? `, WARNING: ${matches.length} alias records present` : ''
            })`
          );

          record(
            'Approved Email Domains',
            verifiedDomains.length > 0 ? 'PASS' : 'WARN',
            verifiedDomains.length > 0
              ? `${verifiedDomains.length} verified (${verifiedDomains.map((d) => d.domain).join(', ')})`
              : `0 verified (${pendingDomains.length} pending approval) — only manual admin-review registration is active until domains are approved`
          );

          record(
            'Campuses & Locations',
            activeMatch.campuses.length > 0 && totalLocations > 0 ? 'PASS' : 'WARN',
            `${activeMatch.campuses.length} campus(es), ${totalLocations} location(s), ${officialDesks} verified handover desk(s)`
          );
        }
      } catch {
        record('IILM Institution Config', 'FAIL', 'College table unreadable (run migrations first)');
      }

      // Privileged administrator counts (NO emails or passwords printed)
      try {
        const [platformAdmins, collegeAdmins, moderators, securityStaff] = await Promise.all([
          prisma.user.count({
            where: { role: UserRole.PLATFORM_ADMIN, status: UserStatus.ACTIVE },
          }),
          prisma.user.count({
            where: { role: UserRole.COLLEGE_ADMIN, status: UserStatus.ACTIVE },
          }),
          prisma.user.count({
            where: { role: UserRole.COLLEGE_MODERATOR, status: UserStatus.ACTIVE },
          }),
          prisma.user.count({
            where: { role: UserRole.CAMPUS_SECURITY, status: UserStatus.ACTIVE },
          }),
        ]);
        record(
          'Administrator Accounts',
          platformAdmins > 0 && collegeAdmins > 0
            ? 'PASS'
            : platformAdmins > 0
            ? 'WARN'
            : 'FAIL',
          `PLATFORM_ADMIN=${platformAdmins}, COLLEGE_ADMIN=${collegeAdmins}, MODERATOR=${moderators}, CAMPUS_SECURITY=${securityStaff}${
            platformAdmins === 0 ? ' — run "npm run admin:bootstrap"' : ''
          }`
        );

        // Executive Administrator MFA Policy & Enrollment Check (NO emails or secrets printed)
        const mfaEnvRaw = (process.env.REQUIRE_ADMIN_MFA || '').trim().toLowerCase();
        const mfaPolicyActive =
          mfaEnvRaw === 'true' ||
          mfaEnvRaw === '1' ||
          (isProdTarget && mfaEnvRaw !== 'false' && mfaEnvRaw !== '0');

        const executiveWhere = {
          status: UserStatus.ACTIVE,
          OR: [
            { role: { in: [UserRole.PLATFORM_ADMIN, UserRole.COLLEGE_ADMIN] } },
            {
              memberships: {
                some: {
                  role: UserRole.COLLEGE_ADMIN,
                  status: 'VERIFIED' as const,
                },
              },
            },
          ],
        };

        const [executiveTotal, executiveWithMfa] = await Promise.all([
          prisma.user.count({ where: executiveWhere }),
          prisma.user.count({ where: { ...executiveWhere, mfaEnabled: true } }),
        ]);

        const mfaAllEnrolled = executiveTotal > 0 && executiveWithMfa === executiveTotal;
        record(
          'Administrator MFA Policy',
          mfaPolicyActive && mfaAllEnrolled ? 'PASS' : 'WARN',
          `REQUIRE_ADMIN_MFA=${mfaPolicyActive ? 'enforced' : 'disabled'}, enrolled=${executiveWithMfa}/${executiveTotal} active executive admin(s)${
            !mfaAllEnrolled && executiveTotal > 0
              ? ' — enroll TOTP MFA under /profile before enabling REQUIRE_ADMIN_MFA=true'
              : !mfaPolicyActive && isProdTarget
              ? ' — set REQUIRE_ADMIN_MFA=true in production once admin TOTP enrollment is complete'
              : ''
          }`
        );
      } catch {
        record('Administrator Accounts', 'FAIL', 'User table unreadable (run migrations first)');
      }
    } catch (err) {
      record(
        'Database Connectivity',
        'FAIL',
        `Connection failed to ${describeDatabaseTarget(rawDbUrl)} (${
          err instanceof Error ? err.message.split('\n')[0].slice(0, 120) : 'unknown error'
        })`
      );
    } finally {
      await prisma.$disconnect();
    }
  }

  const failures = rows.filter((r) => r.level === 'FAIL').length;
  const warnings = rows.filter((r) => r.level === 'WARN').length;
  const passed = rows.length - failures - warnings;

  if (isJsonOutput) {
    console.log(
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          mode: isProdTarget ? 'production' : process.env.NODE_ENV || 'development',
          loadedEnvFiles: loadedFiles,
          ready: failures === 0,
          summary: {
            passed,
            warnings,
            failures,
            total: rows.length,
          },
          checks: rows,
        },
        null,
        2
      )
    );
  } else {
    for (const row of rows) {
      const icon = row.level === 'PASS' ? '[PASS]' : row.level === 'WARN' ? '[WARN]' : '[FAIL]';
      console.log(`${icon.padEnd(7)} ${row.area.padEnd(28)} ${row.detail}`);
    }

    console.log('\n---------------------------------------------------------------------');
    console.log(`Summary: ${passed} passed, ${warnings} warning(s), ${failures} failure(s)`);
    console.log(
      failures === 0
        ? 'Production Readiness: READY (review warnings above before campus-wide launch).'
        : 'Production Readiness: ACTION REQUIRED (resolve [FAIL] items above).'
    );
    console.log('---------------------------------------------------------------------\n');
  }

  if (failures > 0 && (process.argv.includes('--strict') || isProdTarget)) {
    process.exit(1);
  }
}

runDoctor().catch((err) => {
  console.error('[doctor] Unexpected error:', err instanceof Error ? err.message : err);
  process.exit(1);
});
