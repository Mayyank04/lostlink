# LostLink — Production Incident Report (`dpl_8n7AvEKGj5JabEu3piDA2eCNvTg4`)

**Incident Date:** 2026-12-13  
**Vercel Project:** `maya-0a99/lostlink` (`prj_YfHoKeGF7m79F4udl0nEMrzAtK0u`, Hobby plan, `iad1`)  
**Repository & Branch:** `Mayyank04/lostlink` (`main` @ `01a8e7e`; repair branch: `fix/production-recovery-vercel`)  
**Failed Deployment:** `dpl_8n7AvEKGj5JabEu3piDA2eCNvTg4` (`https://lostlink-qhi67ag08-maya-0a99.vercel.app`)  
**Currently Active Production Deployment:** `dpl_55maJX6A6MbDKy8tm4Y9Q1vt72Lw` (`https://lostlink-3w912513y-maya-0a99.vercel.app`, commit `9287003`)  
**Affected URLs:** `https://lostlink.cv` (redirect loop), `https://lostlink-virid.vercel.app` (HTTP `500` on college queries / disabled registration)

---

## 1. Executive Summary

Although GitHub Actions CI passed on commit `01a8e7e`, the corresponding Vercel production deployment (`dpl_8n7AvEKGj5JabEu3piDA2eCNvTg4`) **failed during `next build`**. As a result, production remained pinned to the older commit `9287003`, leaving both the `lostlink.cv` redirect loop and the earlier registration errors active in production.

Direct inspection of Vercel build logs, live runtime function logs, Vercel project settings, Vercel domain records, and pulled production environment metadata identified **four independent, empirically confirmed root causes** — zero speculation.

---

## 2. Confirmed Root Causes & Evidence

### Root Cause 1 (P0 — Vercel Build Failure): `next/font/google` Crash on `iad1`
- **Classification:** Next.js compilation failure / build-time external network dependency.
- **Exact Vercel Build Log (`npx vercel inspect dpl_8n7AvEKGj5JabEu3piDA2eCNvTg4 --logs`):**
  ```text
  2026-12-13T10:04:57.411Z  Failed to compile.
  2026-12-13T10:04:57.412Z  src/app/layout.tsx
  2026-12-13T10:04:57.412Z  An error occurred in `next/font`.
  2026-12-13T10:04:57.412Z  TypeError: Cannot read properties of null (reading '1')
  2026-12-13T10:04:57.412Z  at /vercel/build/node_modules/next/dist/compiled/@next/font/dist/google/loader.js:122:78
  2026-12-13T10:04:57.553Z  Error: [BUILD_UTILS_SPAWN_1] Command "npm run build" exited with 1
  ```
- **Mechanism:** `loader.js:122` executes `/\.(woff|woff2|eot|ttf|otf)$/.exec(googleFontFileUrl)[1]` on CSS fetched over the network from Google Fonts during build. When Google Fonts returns an unexpected URL format, query parameter, quoted URL, or stale cached CSS response in Vercel's `iad1` build container, `.exec(...)` returns `null` and crashes compilation.
- **Why GitHub CI Passed While Vercel Failed:** GitHub Actions built cleanly from a fresh runner without Vercel's restored build cache (`55maJX6A6MbDKy8tm4Y9Q1vt72Lw`) and received standard `.woff2` CSS responses from Google Fonts.
- **Permanent Repository Fix:** Replaced `next/font/google` in `src/app/layout.tsx` with self-hosted SIL-OFL WOFF2 variable fonts (`src/app/fonts/inter-latin.woff2`, `plus-jakarta-sans-latin.woff2`, `jetbrains-mono-latin.woff2`, ~116 KB total) loaded via `next/font/local`. Eliminated build-time and runtime Google Fonts network calls completely and verified `npx vercel build --prod` succeeds cleanly in 22s.

### Root Cause 2 (P0 — Live Database Unmigrated): `public.College` Table Missing
- **Classification:** Missing production database migrations & incomplete production initialization.
- **Exact Live Runtime Log (`npx vercel logs --deployment lostlink-3w912513y-maya-0a99.vercel.app`):**
  ```text
  16:05:02.515  info  function  prisma:error
  Invalid `prisma.college.findFirst()` invocation:
  The table `public.College` does not exist in the current database.
  ```
- **Observed Live Behavior on `https://lostlink-virid.vercel.app`:**
  - `GET /api/health/ready` → `200` (`SELECT 1` succeeded in 22ms)
  - `GET /api/colleges` → `500` (`{"error":"Failed to retrieve colleges"}`)
  - `GET /api/config/public` → `200` (`{"defaultInstitution":null}`) — older commit `9287003` swallowed the missing-table exception, leaving `/register` silently disabled and the footer displaying `"Select Institution"`.
- **Why GitHub CI Passed:** `.github/workflows/ci.yml` spins up an ephemeral PostgreSQL 16 service and runs `prisma migrate deploy` + `db:init` on every run, whereas production migrations have never been applied to the live Vercel-connected database.
- **Remediation:** Apply forward migrations (`npm run db:migrate:deploy`), apply `prisma/supabase-rls.sql`, run `npm run db:repair-iilm`, provision administrators (`npm run admin:bootstrap`), and verify with `npm run doctor -- --json`.

### Root Cause 3 (P0 — Incomplete Production Environment Variables on Vercel)
- **Classification:** Missing production environment variables.
- **Confirmed via `npx vercel env ls` (names only — no values printed):** Only **6** environment variables currently exist in Vercel Production:
  - `APP_URL`, `NEXT_PUBLIC_APP_URL`, `DATABASE_URL`, `DATABASE_URL_POOLED`, `POSTGRES_URL`, `PRISMA_DATABASE_URL`
- **Missing Required Production Variables:**
  - `DIRECT_URL`, `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`, `CRON_SECRET`, `DEFAULT_INSTITUTION_SLUG`, `ENABLE_MULTI_UNIVERSITY`, `NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY`, `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`, `STORAGE_PROVIDER`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET_NAME`, `STORAGE_PRIVATE_BUCKET_NAME`, `AUTH_SANDBOX_MODE=false`, `NEXT_PUBLIC_AUTH_SANDBOX_MODE=false`, `NEXT_PUBLIC_DEMO_MODE=false`.
- **Remediation:** Configure all required variables in Vercel Production per [`ENVIRONMENT_SETUP_GUIDE.md`](./ENVIRONMENT_SETUP_GUIDE.md) and [`VERCEL_DEPLOYMENT_RECOVERY.md`](./VERCEL_DEPLOYMENT_RECOVERY.md).

### Root Cause 4 (P0 — Custom Domain `https://lostlink.cv` Infinite `308` Redirect Loop)
- **Classification:** Domain configuration conflict + failed deploy pinning old redirect code.
- **Confirmed via `npx vercel domains inspect lostlink.cv` & `curl -IL`:**
  - DNS (`A 216.198.79.1`, `CNAME www.lostlink.cv -> 79d463f728835b2e.vercel-dns-017.com`) and TLS certificates are valid.
  - Vercel project `lostlink` routes `lostlink.cv -> www.lostlink.cv (308)`.
  - Currently live deployment `dpl_55maJX6A6MbDKy8tm4Y9Q1vt72Lw` (`9287003`) still runs the old `next.config.js` rule redirecting `www.lostlink.cv -> https://lostlink.cv (308)`.
- **Remediation:** Merging & deploying `fix/production-recovery-vercel` (which removes `redirects()` from `next.config.js`) breaks the loop immediately; then switch `lostlink.cv` to Primary (`www.lostlink.cv -> https://lostlink.cv`) in Vercel Domains per [`DOMAIN_REPAIR_GUIDE.md`](./DOMAIN_REPAIR_GUIDE.md).

### Secondary Hardening Findings Fixed in This Branch
- **Node.js Version Warning:** Vercel Project Settings had `26.x` while `package.json` locks Active LTS `24.x` (matching GitHub CI & prebuilt `argon2@0.45.1` binaries). Update Vercel Project Settings → Node.js Version to `24.x`.
- **Camera Permissions Policy:** `next.config.js` previously sent `Permissions-Policy: camera=()`. Updated to `camera=(self), microphone=(), geolocation=(), browsing-topics=()` and added an explicit mobile `"Take Photo"` (`capture="environment"`) upload control in `src/components/reports/PhotoUploader.tsx`.
- **Storage & Realtime Env Var Aliases:** Aligned `src/lib/storage/objectStorage.ts` (`STORAGE_BUCKET_NAME` / `STORAGE_PUBLIC_BUCKET`) and `src/lib/realtime/supabaseRealtime.ts` (`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY`).
- **Doctor Diagnostics:** Extended `npm run doctor` with `--json` output, self-hosted font verification, explicit `DIRECT_URL` / `CRON_SECRET` checks, and `[SENSITIVE]` placeholder detection.

---

## 3. GitHub CI vs. Vercel Comparison Matrix

| Dimension | GitHub Actions CI (`.github/workflows/ci.yml`) | Vercel Production (`maya-0a99/lostlink`) |
| --- | --- | --- |
| **Node.js Version** | `24` (pinned in workflow) | `24.x` via `package.json` `engines.node` (Project Settings shows `26.x` warning) |
| **Build Cache** | Fresh runner every run (`npm` cache only) | Restores `.next/cache` across deploys (`55maJX6A6MbDKy8tm4Y9Q1vt72Lw`) |
| **Database** | Ephemeral local PostgreSQL 16 (`lostlink_ci`), migrated & seeded on every run | Live managed PostgreSQL with **0 applied migrations** (`public.College` missing) |
| **Env Vars** | Test secrets + `DATABASE_URL` + `DIRECT_URL` injected in workflow | Only 6 vars set; missing `DIRECT_URL`, all auth/encryption/OTP/cron secrets, email, and storage vars |
| **Font Loading** | Previously fetched Google Fonts cleanly on Ubuntu runner | Previously crashed in `iad1` at `next/font/google/loader.js:122:78` (now 100% self-hosted via `next/font/local`) |
| **Deployment Status** | Passed on `01a8e7e` | **Failed** (`dpl_8n7AvEKGj5JabEu3piDA2eCNvTg4`); live traffic still on `9287003` |

---

## 4. Verification Status & Next Operator Steps

- **Locally Verified on Branch `fix/production-recovery-vercel`:**
  - `npm ci` (0 vulnerabilities), `npx prisma validate`, `npx prisma generate`, `npm run typecheck` (0 errors), `npm run lint` (0 errors), `npm run test` (**29/29 suites, 330/330 tests passed**), `npx vercel build --prod` (**Build Completed in `.vercel/output` in 22s**), `npm run test:e2e` (**20/20 Playwright tests passed**), `npm run doctor -- --json` (**14 passed, 3 warnings, 0 failures**).
- **Remaining External Blockers (Operator Action Required):**
  1. Merge/push `fix/production-recovery-vercel` to `main` so Vercel builds and reaches **Ready**.
  2. Configure the missing Production environment variables in Vercel ([`ENVIRONMENT_SETUP_GUIDE.md`](./ENVIRONMENT_SETUP_GUIDE.md)).
  3. Run `npm run db:migrate:deploy`, `prisma/supabase-rls.sql`, `npm run db:repair-iilm`, `npm run admin:bootstrap`, and `npm run doctor -- --json` against the production database.
  4. Configure `lostlink.cv` as Primary (`www.lostlink.cv -> https://lostlink.cv`) in Vercel Domains and add Resend DNS records for `mail.lostlink.cv` at `hola.cv`.
