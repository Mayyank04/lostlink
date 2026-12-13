# LostLink Verification & Test Results

**Updated:** 2026-12-13  
This report documents the **exact commands actually executed**, real observed outcomes (including live read-only diagnostics against `https://lostlink-virid.vercel.app` and `https://lostlink.cv`), defects caught and fixed during verification, and items that remain unverified locally because they require live external credentials, Vercel redeployment, or physical mobile devices. No results are fabricated.

---

## 1. Local Test Environment

- **Host Runtime:** macOS ARM64, Node.js `v26.13.0` / `v26.15.0` (`package.json` declares `engines.node: "24.x"` for Vercel Serverless Runtime), npm `11.20.0`, Next.js `15.5.29`, Prisma `6.12.0`, Vitest `4.1.12`, Playwright `1.66.0` (System Chrome channel)
- **Local Isolated PostgreSQL 16 (`127.0.0.1:5439`):**
  - `lostlink_test` — all 29 Vitest unit & integration test suites
  - `lostlink_e2e` — fresh empty database initialized end-to-end with forward migrations, `npm run db:repair-iilm`, `npm run admin:bootstrap`, `npm run admin:college`, `npm run doctor`, and live local `next start` Playwright E2E + visual screenshot QA

---

## 2. Live Production Read-Only Diagnostics Executed (Pre-Redeploy Snapshot)

Executed read-only HTTP, DNS (`dns.promises`), and TLS (`tls.connect`) probes against the deployed URLs before local fixes were pushed:

| Target | Observed Live Result | Confirmed Root Cause |
| --- | --- | --- |
| `DNS lostlink.cv` | `NS: ns1.hola.cv, ns2.hola.cv`; `A: 216.198.79.1`; `CNAME www.lostlink.cv -> 79d463f728835b2e.vercel-dns-017.com` | DNS routing to Vercel is healthy. |
| `TLS lostlink.cv` & `www.lostlink.cv` | Valid Let's Encrypt certificates for both hostnames (valid until Mar 12, 2027) | TLS is healthy. |
| `GET https://lostlink.cv/` & `GET https://www.lostlink.cv/` | `https://lostlink.cv/` returned `308 -> https://www.lostlink.cv/`; `https://www.lostlink.cv/` returned `308 -> https://lostlink.cv/` | **Confirmed `ERR_TOO_MANY_REDIRECTS` loop** caused by Vercel Domains redirecting apex->www while old `next.config.js` redirected www->apex. Fixed locally by removing the `next.config.js` redirect. |
| `DNS TXT mail.lostlink.cv` | `ENOTFOUND` | Resend sending subdomain DNS records have not yet been added at `hola.cv`. |
| `GET https://lostlink-virid.vercel.app/api/health` & `/api/health/ready` | `200 OK` (`SELECT 1` passed in 10–18ms) | Basic DB ping succeeded, masking missing schema/institution readiness. |
| `GET https://lostlink-virid.vercel.app/api/colleges` & `/api/auth/resolve-college` | `500 Internal Server Error` | Production DB missing migrations and/or Supabase pooler `:6543` missing `pgbouncer=true`. |
| `GET https://lostlink-virid.vercel.app/api/config/public` | `200 OK` with `{"defaultInstitution":null,"turnstileEnabled":false,"googleOAuthEnabled":false}` | Old route caught DB exception and returned `null`, silently disabling `/register` submit button and showing `"Select Institution"` in footer. |
| `GET https://lostlink-virid.vercel.app/robots.txt`, `/sitemap.xml`, `/manifest.webmanifest`, `/sw.js` | `200 OK` (`sitemap.xml` references `https://lostlink.cv/*`) | Search metadata routes are healthy and ready once `lostlink.cv` stops looping. |

---

## 3. Executed Local Verification Commands & Observed Outcomes

| Check | Exact Command Executed | Result | Details |
| --- | --- | --- | --- |
| **Clean Lockfile Install** | `npm ci` | **PASSED** | `added 512 packages, audited 513 packages`, **0 vulnerabilities** |
| **Production Dependency Audit** | `npm audit --omit=dev` | **PASSED** | `found 0 vulnerabilities` |
| **Prisma Schema Validation** | `npx prisma validate` | **PASSED** | `The schema at prisma/schema.prisma is valid` |
| **Prisma Client Generation** | `npx prisma generate` | **PASSED** | Generated Prisma Client `v6.12.0` cleanly |
| **Fresh Forward Migrations** | `npm run db:migrate:deploy && npm run db:migrate:status` | **PASSED** | All 3 migrations applied cleanly on fresh `lostlink_e2e`; `Database schema is up to date!` |
| **IILM Idempotent Init** | `APPROVE_IILM_DOMAINS=true npm run db:repair-iilm` | **PASSED** | Created `IILM University, Greater Noida` (`iilm-greater-noida`), 1 campus, 10 location categories, 0 fake users/reports |
| **Platform & College Admin CLIs** | `npm run admin:bootstrap -- --email qa.platform@lostlink.cv --create --yes` & `npm run admin:college -- --email qa.college@iilm.edu --college iilm-greater-noida --create --yes` | **PASSED** | Created both accounts with Argon2id hashes, verified IILM membership, and audit logs |
| **Read-Only Doctor Diagnostic** | `npm run doctor` | **PASSED** | `11 passed, 4 warning(s) (expected local test providers), 0 failure(s)` |
| **TypeScript Compilation** | `npm run typecheck` (`tsc --noEmit`) | **PASSED** | `0` errors |
| **ESLint Static Analysis** | `npm run lint` (`next lint`) | **PASSED** | `0` errors (only pre-existing `react-hooks/exhaustive-deps` warnings) |
| **Vitest Unit & Integration Suites** | `npm run test` (against `lostlink_test`) | **PASSED** | **29 / 29 test files passed — 326 / 326 tests passed** (6.90s), including 8 new tests in `src/tests/production-recovery-regression.test.ts` |
| **Production Build** | `npm run build` (`prisma generate && next build`) | **PASSED** | `40/40` static pages + all API routes + middleware (`40.2 kB`); First Load JS shared: `103 kB` |
| **Playwright Browser E2E (Desktop + Mobile Chrome)** | `PLAYWRIGHT_BASE_URL=http://localhost:3000 E2E_STUDENT_EMAIL=qa.student@iilm.edu E2E_STUDENT_PASSWORD=... npm run test:e2e` | **PASSED** | **20 / 20 tests passed** (10 Desktop Chrome + 10 Mobile Chrome in 8.4s), covering landing page, health endpoints, auth redirects, `lostlink-static-v2` SW + `/_next/` bypass, zero `"Select Institution"` in footer, `/register` `#register-disabled-reason` & Method B switching, admin login portals, zero horizontal overflow (`320px`–`1440px`), WCAG landmarks, unauthenticated `401` APIs, and full authenticated student workflow |

---

## 4. Visual Inspection & Real Bugs Caught During QA

Actual rendered screenshots from the local production server (`next start`) were captured and visually inspected across:
- Footer on `/` (`1440×900`) — verified `IILM University, Greater Noida, India.` with zero `"Select Institution"`.
- `/register` (`1440×900` Method A & Method B + `390×844` Mobile) — verified IILM banner, instant approved-domain switch hint in Method B, 4-bar password strength meter, live match indicator, `#register-disabled-reason`, and zero horizontal overflow.
- `/college-admin/login` -> authenticated `/college-admin` (`1440×900`) — verified real login as `qa.college@iilm.edu` with zero redirect loops and zero console errors.
- `/platform-admin/login` -> authenticated `/platform-admin` (`1440×900`) — verified real login as `qa.platform@lostlink.cv` with zero redirect loops and zero console errors.

### Concrete Defects Caught & Fixed by This QA Pass
1. **First-Visit Service Worker Reload Bug (`src/components/pwa/PwaManager.tsx`):** Caught directly by Mobile Chrome Playwright E2E (`net::ERR_ABORTED` and form reset on `/login`). Calling `window.location.reload()` unconditionally on `controllerchange` reloaded the page during first-visit SW installation (`clients.claim()`). Fixed by capturing `hadController = Boolean(navigator.serviceWorker.controller)` prior to registration so reloads only happen when upgrading an existing active SW. All 20/20 E2E tests passed immediately after the fix.
2. **Duplicate Pending Registration Status Code (`src/app/api/auth/register/route.ts`):** Caught by `master-implementation.test.ts` — pending-account auto-recovery now returns `409 PENDING_VERIFICATION_EXISTS` (with `recoveryUrl`) whenever an active unexpired OTP already exists, and only re-issues automatically when the prior OTP has expired or failed to deliver.
3. **Registration Form Typography & Method B Hint Latency (`src/app/auth/register/page.tsx`):** Caught by inspecting rendered `/register` screenshots — aligned password/confirm-password labels and input heights with `Input.tsx` and made Method B detect `defaultInstitution.emailDomains` synchronously for zero-delay switch suggestions.
4. **Test Quota Isolation (`src/tests/student-auth-onboarding-campus.test.ts`):** Cleaned leftover test items for fixture accounts in `beforeAll` so repeated runs against a persistent local test database do not accumulate past `MAX_ACTIVE_REPORTS_PER_USER=10`.

---

## 5. Explicitly Unverified Scope (Requires Live Credentials, Redeployment, or Physical Devices)

The following items cannot be verified locally without external account access and must be executed by the operator during recovery:
- **Live Vercel Redeployment & `https://lostlink.cv` Post-Fix Verification:** `https://lostlink.cv` will remain in a `308` redirect loop until this repository is pushed, Vercel redeploys the updated `next.config.js`, and **Vercel -> Project Settings -> Domains** is configured with `lostlink.cv` as Primary (`www.lostlink.cv` redirecting to `lostlink.cv`).
- **Live Production Supabase Database Migration & Initialization:** `npm run db:migrate:deploy`, `prisma/supabase-rls.sql`, `npm run db:repair-iilm`, `npm run admin:bootstrap`, and `npm run doctor` must be run against your live production Supabase credentials.
- **Live Resend Email Delivery (`mail.lostlink.cv`):** DNS records for `mail.lostlink.cv` currently return `ENOTFOUND`; live OTP, password reset, and admin invite emails must be tested to an authorized inbox after DNS verification in Resend.
- **Live Supabase Storage Uploads & Cloudflare Turnstile Siteverify:** Require live production credentials on `https://lostlink.cv`.
- **Firefox / WebKit Playwright Engines & Physical Mobile Devices:** Playwright ran with system Chrome locally (`channel: 'chrome'`). Verify iOS Safari (Add to Home Screen, HEIC camera photos, safe-area insets) and Android Chrome on physical devices once `https://lostlink.cv` is live.
