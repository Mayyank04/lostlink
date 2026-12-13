# LostLink — Production Readiness Report

**Date**: 2026-12-13  
**Canonical Target Domain**: `https://lostlink.cv` (current Vercel preview/alias: `https://lostlink-virid.vercel.app`)  
**Initial Launch Institution**: IILM University, Greater Noida, India (`DEFAULT_INSTITUTION_SLUG=iilm-greater-noida`, `ENABLE_MULTI_UNIVERSITY=false`)  
**Target Architecture**: Next.js `15.5.29` (App Router, Node.js `24.x`) on Vercel Functions + Supabase PostgreSQL (`Prisma 6.12.0` + deny-by-default RLS) + Supabase Storage (S3/R2 adapter retained) + Resend Email (`mail.lostlink.cv`) + Optional Cloudflare Turnstile

---

## 1. Executive Summary

LostLink has undergone full serverless migration, university-first IILM launch alignment, and critical live-production recovery. Every locally reproducible failure — including the live `https://lostlink.cv` `308` redirect loop, disabled `/register` button without explanation, `"Select Institution"` footer fallback, silent `/api/config/public` database error masking, Supabase Transaction Pooler prepared-statement errors, registration mode override bugs, partial registration email failures, administrator CLI documentation/masking defects, and first-visit service-worker reload interruptions — has been diagnosed and repaired directly in the repository.

All locally verifiable build, clean-install (`npm ci`), schema migration, read-only `npm run doctor`, TypeScript, ESLint, unit/integration test (**29/29 suites, 326/326 tests**), Playwright browser E2E (**20/20 tests** across Desktop & Mobile Chrome), and multi-viewport screenshot checks pass cleanly.

Live production recovery on Vercel & `https://lostlink.cv` requires pushing this commit, updating Vercel Domains & production environment variables, running `npm run db:migrate:deploy`, `npm run db:repair-iilm`, `npm run admin:bootstrap`, and configuring Resend DNS records per [`PRODUCTION_RECOVERY_GUIDE.md`](./PRODUCTION_RECOVERY_GUIDE.md) and [`DOMAIN_REPAIR_GUIDE.md`](./DOMAIN_REPAIR_GUIDE.md).

---

## 2. Live Production Failures Reproduced & Repaired (Dec 2026 Recovery)

| # | Observed Production Failure | Confirmed Root Cause | Implemented Repair |
| --- | --- | --- | --- |
| 1 | `https://lostlink.cv` inaccessible (`ERR_TOO_MANY_REDIRECTS`) | Live diagnostics confirmed healthy DNS (`A 216.198.79.1`, `CNAME` to Vercel) and valid Let's Encrypt TLS, **but** Vercel Domains redirected `lostlink.cv -> www.lostlink.cv` (`308`) while `next.config.js` redirected `www.lostlink.cv -> lostlink.cv` (`308`). | Removed the colliding `www.lostlink.cv` redirect from `next.config.js` so canonical routing is owned solely by Vercel Project Settings -> Domains. Documented exact Vercel Domains & Google Search Console steps in [`DOMAIN_REPAIR_GUIDE.md`](./DOMAIN_REPAIR_GUIDE.md). |
| 2 | Student registration button stayed disabled with no explanation | `GET /api/config/public` caught DB errors and returned `{ defaultInstitution: null }` with HTTP `200`, while `src/app/auth/register/page.tsx` ignored fetch failures with `.catch(() => {})` and disabled submit silently. Live Vercel `/api/colleges` returned `500` even though `/api/health` returned `200`. | Rebuilt `/api/config/public` and `/api/health/ready` to return structured, sanitized error states (`ready`, `institution_not_initialized`, `schema_not_migrated`, `database_unavailable`, `registration_closed`) with HTTP `503` on DB/schema failures. Rewrote `/register` with explicit alert banners, a **Retry** button, and `#register-disabled-reason` explaining every disabled condition. |
| 3 | Supabase Pooler `:6543` query failures (`42P05`) | Serverless `DATABASE_URL` URIs pointing to Supabase Transaction Pooler (`:6543`) without `?pgbouncer=true` trigger Prisma prepared-statement collisions across pooled connections. | Added `normalizeDatabaseUrl()` in `src/lib/db.ts` to auto-append `pgbouncer=true` (and `connection_limit=1` on Vercel) whenever a `:6543` / `pooler.supabase.com` URI omits them. |
| 4 | Wrong college fallback & `"Select Institution"` footer | `src/lib/config/institution.ts` fell back to the first active college even in single-university mode; `AuthContext` defaulted `activeCollege.name` to `"Select Institution"`. | Removed unrelated-college fallback in single-university mode (strictly requires `DEFAULT_INSTITUTION_SLUG=iilm-greater-noida`). Cleared placeholder `"Select Institution"` from `AuthContext`, `Footer`, and `Navbar` — displays real DB institution name or a clear configuration-unavailable state. |
| 5 | Registration mode mismatch & unrecoverable email failures | `POST /api/auth/register` ran domain resolution before checking user-selected manual mode, and created users before email dispatch without structured recovery. | Enforced explicit `registrationMode` (`university_email` vs `manual_review`), blocked approved university emails in manual mode with `400 USE_UNIVERSITY_EMAIL_MODE` + instant UI switch hint, handled `P2002` duplicate races, decoupled email delivery so failures return `201` with `emailDispatched: false` + `/auth/verify-college?emailFailed=1` recovery, and allowed safe pending-account recovery only when prior OTP expired. |
| 6 | Administrator accounts inaccessible & wrong CLI docs | Docs referenced nonexistent `npm run bootstrap:admin` instead of `npm run admin:bootstrap`; scripts did not load `.env.local` automatically; interactive password entry lacked true raw-TTY masking; no CLI fallback existed for University Admins. | Added `scripts/load-env.ts` for all CLIs, hardened `scripts/bootstrap-super-admin.ts` (raw-TTY masked password, DB target confirmation, refuses `SUSPENDED` promotion, `--reset-password`, `--revoke-sessions`), created `scripts/provision-college-admin.ts` (`npm run admin:college`), created read-only `scripts/doctor.ts` (`npm run doctor`), hardened `invite-admin` & admin login portals with MFA + Turnstile, and fixed all docs. |
| 7 | Non-idempotent IILM slug drift & premature domain approval | `prisma/init-production.ts` skipped initialization without `INIT_COLLEGES`, did not reconcile `iilm-university` vs `iilm-greater-noida`, and auto-verified `iilm.edu`. | Added `npm run db:repair-iilm`, safe alias reconciliation without duplicates, `PENDING_VERIFICATION` default for `iilm.edu` (requiring explicit `APPROVE_IILM_DOMAINS=true` or Platform Admin approval after IILM IT verification), and `hasDesk: false` on starter categories. |
| 8 | Stale PWA caches & first-visit SW reload bug | `public/sw.js` cached `/_next/static/*` chunks (risking stale-chunk breakage after Vercel deploys), and `PwaManager.tsx` reloaded on first-visit `controllerchange` (caught by Mobile Chrome E2E). | Bumped `public/sw.js` to `lostlink-static-v2`, excluded `/_next/*` from SW cache (caching only `/icons/*` and `/offline`), set `updateViaCache: 'none'`, and guarded `controllerchange` reload with `hadController === true` so initial SW installs never interrupt navigation or forms. |

---

## 3. Executed Verification Summary (2026-12-13)

| Verification Gate | Command | Result |
| --- | --- | --- |
| Clean Lockfile Install | `npm ci` | **PASSED** — 512 packages installed, **0 vulnerabilities** |
| Production Dependency Audit | `npm audit --omit=dev` | **PASSED** — **0 vulnerabilities** |
| Prisma Schema & Client | `npx prisma validate && npx prisma generate` | **PASSED** — schema valid, Client `v6.12.0` generated |
| Clean Forward Migrations | `npm run db:migrate:deploy && npm run db:migrate:status` | **PASSED** — 3/3 migrations applied cleanly on fresh `lostlink_e2e` |
| IILM Safe Init & Doctor | `APPROVE_IILM_DOMAINS=true npm run db:repair-iilm && npm run admin:bootstrap ... && npm run admin:college ... && npm run doctor` | **PASSED** — `11 passed, 4 warnings (local test env), 0 failures` |
| TypeScript & ESLint | `npm run typecheck && npm run lint` | **PASSED** — **0 TypeScript errors**, **0 ESLint errors** |
| Unit & Integration Suites | `npm run test` (Vitest 4.1.12) | **PASSED** — **29 / 29 test files, 326 / 326 tests passed** |
| Production Build | `npm run build` | **PASSED** — Next.js `15.5.29`, 40/40 static pages + API routes + middleware |
| Browser E2E (Desktop + Mobile) | `npm run test:e2e` (Playwright 1.66 + Chrome) | **PASSED** — **20 / 20 tests passed** (Desktop `1440×900` + Mobile `390×844`) |
| Visual & Admin Portal QA | Playwright screenshots inspected across `/`, `/register` (desktop & mobile 390px), `/college-admin/login`, `/college-admin`, `/platform-admin/login`, `/platform-admin` | **PASSED** — 0 browser errors, 0 horizontal overflow, verified IILM branding and zero `"Select Institution"` |

Full command logs and unverified external scope are detailed in [`TEST_RESULTS.md`](./TEST_RESULTS.md).

---

## 4. Remaining External Actions (Operator Required)

These require your live Vercel, Supabase, Resend, Cloudflare, and domain registrar credentials:
1. Push this repaired repository to GitHub and wait for Vercel Production deployment to finish.
2. Verify Vercel Production environment variables (`DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`, `APP_URL=https://lostlink.cv`, `NEXT_PUBLIC_APP_URL=https://lostlink.cv`, `DEFAULT_INSTITUTION_SLUG=iilm-greater-noida`, `ENABLE_MULTI_UNIVERSITY=false`, `NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY=false`, `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM`, `STORAGE_PROVIDER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET_NAME`, `STORAGE_PRIVATE_BUCKET_NAME`, and consistent Turnstile keys if enabled).
3. Run `npm run db:migrate:deploy`, apply `prisma/supabase-rls.sql`, run `npm run db:repair-iilm`, run `npm run admin:bootstrap`, and verify `npm run doctor` against your live Supabase database.
4. In **Vercel -> Project Settings -> Domains**, make `lostlink.cv` Primary and redirect `www.lostlink.cv -> https://lostlink.cv` (`308`).
5. Add Resend SPF/DKIM/DMARC records for `mail.lostlink.cv` at your DNS registrar (`hola.cv`) and verify live OTP delivery to an authorized test inbox.
6. Verify `lostlink.cv` in Google Search Console and submit `https://lostlink.cv/sitemap.xml` once `https://lostlink.cv` returns HTTP `200`.
