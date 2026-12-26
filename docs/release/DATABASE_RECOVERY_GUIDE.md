# LostLink Database Backup and Recovery Guide

LostLink stores all student accounts, memberships, item reports, matches, encrypted ownership evidence, claims, handovers, messages, notifications, and audit logs in PostgreSQL (Supabase PostgreSQL free tier for the initial IILM University pilot).

Supabase Free tier does not include automated Point-in-Time Recovery (PITR). Operators must take verified logical backups (`pg_dump`) before every migration and on a regular schedule (weekly minimum during the pilot, daily during active campus growth).

## Connection topology rules

| Variable | Port / Mode | Used by |
| --- | --- | --- |
| `DATABASE_URL` | Port `6543` Transaction Pooler (`?pgbouncer=true&connection_limit=1&sslmode=require`) | Vercel serverless functions at runtime. |
| `DIRECT_URL` | Port `5432` Direct or Session Pooler (`?sslmode=require`, never `pgbouncer=true`) | `npm run db:migrate:deploy`, `npm run db:migrate:status`, `npm run db:backup`, and `pg_restore` / `psql`. |

Never run `pg_dump` or Prisma migrations against transaction pooler port `6543`. Both `scripts/backup-database.sh` and `scripts/restore-test.sh` prefer `DIRECT_URL` automatically and strip Prisma-specific query parameters (`schema`, `pgbouncer`, `connection_limit`) without printing credentials.

## Creating a non-destructive production backup (`npm run db:backup`)

Run from a secure operator workstation with production `DIRECT_URL` exported and `postgresql-client` (`pg_dump`, `psql`) installed:

```bash
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
export DIRECT_URL="postgresql://postgres.<ref>:<password>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require"

npm run db:backup
```

What `npm run db:backup` does:

1. Connects read-only to `DIRECT_URL` using `pg_dump --no-owner --no-privileges`.
2. Compresses the dump into `./backups/lostlink_backup_YYYYMMDD_HHMMSS.sql.gz` (ignored by `.gitignore`).
3. Verifies archive integrity with `gzip -t` and confirms the archive is non-empty.

Immediately encrypt and copy the archive to secure off-site storage (for example an encrypted private cloud drive or password-protected offline drive):

```bash
# Example AES-256 encryption before off-site storage (store passphrase in a password manager)
openssl enc -aes-256-cbc -pbkdf2 -salt \
  -in backups/lostlink_backup_YYYYMMDD_HHMMSS.sql.gz \
  -out backups/lostlink_backup_YYYYMMDD_HHMMSS.sql.gz.enc
```

Never commit `.sql`, `.sql.gz`, `.dump`, or `.enc` backups to Git and never upload production dumps to GitHub Actions artifacts.

## Verifying backup integrity (`npm run db:restore:verify`)

A backup is unverified until you restore it and inspect the schema and row counts. Run a non-destructive restore drill against an isolated disposable PostgreSQL server (or local PostgreSQL 16 instance, never against production):

```bash
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
export RESTORE_TEST_DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/postgres"

npm run db:restore:verify
```

What `npm run db:restore:verify` checks:

1. Validates the latest `./backups/lostlink_backup_*.sql.gz` archive via `gzip -t`.
2. Creates a disposable database named `lostlink_restore_test` on the verification host.
3. Restores the full SQL archive with `psql -v ON_ERROR_STOP=1`.
4. Queries exact row counts for `College`, `User`, `CollegeMembership`, `Item`, `Claim`, `Message`, `Notification`, and finished `_prisma_migrations` (expect `7` migrations on LostLink `v3.0.0`).
5. Drops only `lostlink_restore_test` on exit (even if an error occurs).

## Emergency production restore procedure

Only perform a full production restore if data loss or severe corruption cannot be fixed safely with a targeted forward SQL repair.

### Step 1: Freeze student writes

Enable `maintenanceMode` so students do not submit new reports, claims, or messages that would be lost during restoration:

- Preferred: Sign in at `/platform-admin/login -> Settings`, set **Maintenance Mode** to `true`, and save.
- Fallback (if the app is unreachable):
  ```bash
  psql "$DIRECT_URL" -c "UPDATE \"PlatformSetting\" SET value = 'true', \"updatedAt\" = NOW() WHERE key = 'maintenanceMode';"
  ```

### Step 2: Capture a forensic snapshot of the current database

Before overwriting anything, dump the current state so you can recover records created after the last clean backup if needed:

```bash
BACKUP_DIR="./backups/forensic" npm run db:backup
```

### Step 3: Decrypt and verify the target backup archive

```bash
# If encrypted off-site
openssl enc -d -aes-256-cbc -pbkdf2 \
  -in lostlink_backup_YYYYMMDD_HHMMSS.sql.gz.enc \
  -out lostlink_restore_target.sql.gz

gzip -t lostlink_restore_target.sql.gz
```

Test the archive in an isolated local PostgreSQL 16 instance with `RESTORE_TEST_DATABASE_URL` before touching production.

### Step 4: Restore into a clean Supabase schema

For Supabase PostgreSQL, avoid dropping the `postgres` database itself (Supabase manages internal `auth`, `storage`, and `extensions` schemas). Restore only the `public` schema cleanly inside a maintenance window:

```bash
# 1. Confirm you are connected to the intended Supabase project host before running DDL
psql "$DIRECT_URL" -c "SELECT current_database(), inet_server_addr();"

# 2. Recreate the public schema cleanly (Supabase preserves auth/storage schemas)
psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public; GRANT USAGE ON SCHEMA public TO postgres, anon, authenticated, service_role;"

# 3. Restore application tables, indexes, RLS policies, and data
gunzip -c lostlink_restore_target.sql.gz | psql "$DIRECT_URL" -v ON_ERROR_STOP=1

# 4. Re-apply deny-by-default 35-table Supabase RLS lockdown as defense in depth
psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/supabase-rls.sql
```

### Step 5: Verify restored state and reopen access

```bash
# Confirm all 7 migrations are recorded and zero drift exists
npm run db:migrate:status

# Run read-only production readiness check (verify 35/35 RLS tables and 0 failures)
npm run doctor -- --prod
```

Check `GET https://lostlink.cv/api/health`, `GET https://lostlink.cv/api/health/ready`, and `GET https://lostlink.cv/api/config/public`. Verify administrator login and confirm `EVIDENCE_ENCRYPTION_KEY` in Vercel matches the key used when the restored database was created (otherwise encrypted `PrivateEvidence` and `User.mfaSecret` rows will not decrypt). Once verified, set `maintenanceMode` back to `false` in `/platform-admin`.

## Backup retention and privacy notes

- Store encrypted backups for no longer than 30 days so student account deletions (`DELETE /api/users/me`) propagate out of disaster recovery archives promptly.
- Keep `EVIDENCE_ENCRYPTION_KEY` stored separately from database backups inside your password manager so a stolen backup archive alone cannot decrypt private ownership evidence or admin TOTP secrets.
