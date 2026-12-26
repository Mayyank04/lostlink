# LostLink — Safe Deployment & Rollback Guide

> **LostLink 3.0 Release Guide:** See [`docs/release/ROLLBACK_GUIDE.md`](./docs/release/ROLLBACK_GUIDE.md) and [`docs/release/DATABASE_RECOVERY_GUIDE.md`](./docs/release/DATABASE_RECOVERY_GUIDE.md) for the authoritative v3.0.0 rollback and 7-migration compatibility runbooks.

This guide documents safe release promotion, rapid Vercel application rollback, database migration safety rules, and PostgreSQL backup restoration for `maya-0a99/lostlink` (`https://lostlink.cv`).

---

## 1. Pre-Deployment Checklist (Record Before Every Production Release)

1. **Record last healthy deployment URL & ID:**
   ```bash
   npx vercel ls lostlink
   ```
   *(Current known Ready production baseline before recovery: `dpl_55maJX6A6MbDKy8tm4Y9Q1vt72Lw` / `https://lostlink-3w912513y-maya-0a99.vercel.app`, commit `9287003`.)*
2. **Record target Git commit:** `git rev-parse --short HEAD`
3. **Verify database backup** before applying any new Prisma migration (`pg_dump "$DIRECT_URL"`).
4. **Verify additive migration safety:** Confirm every new migration in `prisma/migrations/` is strictly forward-only (adds tables/columns/indexes; does not drop columns still read by the previous application build).
5. **Run read-only readiness check:** `npm run doctor -- --json`

---

## 2. Rolling Back a Bad Application Deployment on Vercel

### Option A: Vercel Dashboard (Fastest — Zero Rebuild)
1. Open **Vercel Dashboard → `lostlink` → Deployments**.
2. Locate the previous deployment with status **Ready** (Production).
3. Open the `•••` menu → click **Instant Rollback** → confirm.
4. Production traffic switches back immediately without waiting for a rebuild.

### Option B: Vercel CLI
```bash
# List recent production deployments to find the last Ready URL
npx vercel ls lostlink

# Promote or rollback to the verified healthy deployment
npx vercel rollback <healthy-deployment-url>
```

### Option C: Git Revert (Clean Forward History — Never Force-Push)
```bash
git revert <bad-commit-sha>
git push origin main
```
Never rewrite or force-push `main`.

---

## 3. Database Migration Rollback Rules

- **NEVER run `prisma migrate reset` or `prisma db push --force-reset` against production** — these drop tables and permanently destroy student reports, claims, and custody audit logs.
- **Do NOT blindly undo applied migrations during an application rollback.** Because LostLink's 7 forward migrations (`20261105000000_init` through `20261226210000_phase08_membership_scoped_roles`) are additive and forward-compatible, rolling back the Next.js deployment while keeping the migrated schema preserves 100% of existing student data.
- If a future migration ever introduces a data corruption defect, fix forward with a new corrective migration tested first against a restored staging database copy.

---

## 4. Database Backup & Disaster Restore Procedure

Supabase Free tier does not include automated Point-in-Time Recovery (PITR). Maintain weekly encrypted backups from a trusted operator machine:

### Create a Backup (Read-Only Dump)
```bash
export DIRECT_URL="postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres?sslmode=require"
pg_dump "$DIRECT_URL" --format=custom --no-owner --no-acl -f "lostlink-backup-$(date +%F).dump"
```

### Verify Restore into a Disposable Staging Database (Recommended Monthly Drill)
```bash
pg_restore --clean --if-exists --no-owner --no-acl -d "$STAGING_DIRECT_URL" lostlink-backup-YYYY-MM-DD.dump
DATABASE_URL="$STAGING_DIRECT_URL" DIRECT_URL="$STAGING_DIRECT_URL" npm run doctor -- --json
```

### Emergency Production Restore
1. Temporarily pause student registration in `/platform-admin` (or enable maintenance notice) so in-flight writes do not get lost.
2. Take a snapshot of the current broken state before overwriting (`pg_dump ... -f lostlink-pre-restore.dump`).
3. Restore the verified backup into `DIRECT_URL` using `pg_restore`, then re-apply `prisma/supabase-rls.sql` if needed and verify with `npm run doctor -- --json`.
4. Verify `/api/health/ready`, `/api/config/public`, and administrator login before resuming normal campus access.
