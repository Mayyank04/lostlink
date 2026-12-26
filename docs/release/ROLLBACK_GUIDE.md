# LostLink Production Rollback Guide

This guide defines how to roll back a faulty LostLink deployment rapidly without losing student reports, custody records, or audit history.

## Record this snapshot before every production release

Before promoting any commit to production, note these four values in your release log:

1. **Previous healthy Vercel deployment URL and ID:** Run `npx vercel ls lostlink` (as of `2026-12-27`, the current live Production deployment is `dpl_6HXWZGWWkzKuNCqVstKiKgxYUxrJ` / `https://lostlink-g8aqxgbm5-maya-0a99.vercel.app`).
2. **Previous healthy Git commit SHA on `main`:** Run `git rev-parse origin/main`.
3. **Current Prisma migration count:** Run `npm run db:migrate:status` (`7/7` migrations on `v3.0.0`).
4. **Verified pre-release backup archive path:** Output of `npm run db:backup` verified with `gzip -t`.

## Tier 1: Sub-minute Vercel Instant Rollback (fastest recovery)

Use this first whenever a newly deployed build causes runtime `5xx` errors, broken authentication, or UI regressions.

### Via Vercel Dashboard

1. Open **Vercel Dashboard -> `maya-0a99/lostlink` -> Deployments**.
2. Filter to **Production** and locate the previous deployment with status **Ready**.
3. Open the overflow menu (`...`) on that deployment and click **Instant Rollback**.
4. Confirm rollback. Vercel switches `lostlink.cv` back to the prior immutable build immediately without waiting for a rebuild.

### Via Vercel CLI

```bash
# List recent production deployments to confirm the target URL
npx vercel ls lostlink

# Roll back immediately to the last verified healthy deployment
npx vercel rollback <healthy-deployment-url>
```

Verify recovery immediately:

```bash
curl -fsS https://lostlink.cv/api/health
curl -fsS https://lostlink.cv/api/health/ready
```

## Tier 2: Git forward revert (permanent source-control rollback)

After production traffic is stabilized via Tier 1, revert the bad merge cleanly on `main` so future deployments do not reintroduce the defect. Never force-push or rewrite protected `main`.

```bash
git fetch origin
git checkout main && git pull --ff-only origin main
git checkout -b fix/revert-bad-release

# For a merge commit (use -m 1 to keep mainline parent)
git revert -m 1 <bad-merge-sha>

# Or for a single squash commit
# git revert <bad-commit-sha>

git push -u origin fix/revert-bad-release
```

Open a pull request into `main`, confirm GitHub Actions CI passes, and merge through the normal workflow.

## Tier 3: Database schema compatibility matrix (all 7 migrations)

Never run `prisma migrate reset` or `prisma db push --force-reset` against production. Those commands drop tables and permanently destroy student accounts, custody records, and audit logs.

All LostLink 3.0 migrations are strictly additive and forward-compatible with earlier application builds:

| # | Migration directory | DDL changes | Safe to keep during app rollback? |
| --- | --- | --- | --- |
| 1 | `20261105000000_init` | Core initial schema tables and relations. | Baseline schema. |
| 2 | `20261212000000_production_serverless_sync` | Adds `CollegeEmailDomain`, `StudentProfile`, `RateLimitBucket`, and serverless indexes. | Yes (additive). |
| 3 | `20261213000000_university_first_pwa_mfa_custody` | Adds MFA fields, custody statuses, push subscriptions, and `pg_trgm` search indexes. | Yes (additive). |
| 4 | `20261226000000_phase01_db_integrity_indexes_rls_sync` | Adds FK/expiry indexes, partial unique active-claim indexes, CHECK constraints, and 35-table forced RLS. | Yes (additive; improves safety even for older builds). |
| 5 | `20261226120000_phase06_handover_attempt_lockout` | Adds `HandoverChallenge.attempts` (default `0`) and `maxAttempts` (default `5`). | Yes (additive columns with defaults). |
| 6 | `20261226180000_phase07_messaging_attachments_notifications` | Adds nullable `Message` attachment/`clientMessageId` columns, `StoredFile` conversation/message columns, `Notification.collegeId`, and `NotificationPreference` flags with defaults. | Yes (additive columns with safe defaults). |
| 7 | `20261226210000_phase08_membership_scoped_roles` | Adds nullable `CollegeMembership.role`, composite `[collegeId, role]` index, and single-college role backfill. | Yes (additive column and index). |

Because every Phase 01 through Phase 08 migration only adds tables, columns with defaults, indexes, or RLS protections without dropping or renaming columns read by older releases, rolling back Next.js application code does not require undoing database migrations.

If a future incident ever corrupts database rows and cannot be repaired safely via a forward corrective migration, freeze student writes (`maintenanceMode = true`) and restore the verified pre-release backup following [`DATABASE_RECOVERY_GUIDE.md`](./DATABASE_RECOVERY_GUIDE.md).

## Tier 4: Service Worker cache recovery

LostLink's Service Worker (`public/sw.js`) caches only static icons, fonts, and `/offline.html` under a versioned key (`lostlink-static-v3`) and never caches `/api/*`, `/_next/*`, or authenticated HTML. If an offline fallback asset ever requires forced eviction across student browsers:

1. Bump `CACHE_VERSION` in `public/sw.js` (for example from `lostlink-static-v3` to `lostlink-static-v4`).
2. Deploy the change; `PwaManager` notifies active browsers cleanly without interrupting open reporting forms, and the Service Worker `activate` handler deletes older caches automatically.
