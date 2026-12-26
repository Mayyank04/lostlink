# LostLink 3.0 — Phase 00 Reconciled Baseline Audit (`final/00-baseline-audit`)

- **Audit Date:** 2026-12-26 (executed `12:41Z`–`12:48Z`)
- **Repository:** `https://github.com/Mayyank04/lostlink.git`
- **Approved Integration Baseline (`origin/main`):** `6ff886ded3831581c579ab62baebcbd4b009da1d` (`Merge pull request #5 from Mayyank04/upgrade/02b-homepage-auth`)
- **Audit Branch:** `final/00-baseline-audit` (branched directly from `origin/main` `6ff886d`)
- **Target Launch Institution:** IILM University, Greater Noida, Uttar Pradesh, India (`DEFAULT_INSTITUTION_SLUG=iilm-greater-noida`, `ENABLE_MULTI_UNIVERSITY=false`)
- **Methodology:** Direct read-only inspection of all `592` tracked files on `origin/main` (`6ff886d`), live DNS/HTTPS inspection of `lostlink.cv`, `www.lostlink.cv`, and `lostlink-virid.vercel.app`, and freshly executed clean install, audit, Prisma validation, typecheck, lint, full Vitest suite, production build, and Playwright E2E run. Zero historical test results are reported as new runs.

---

## 1. GitHub Repository, PR History & Prior Phase Verification

Prior archive work covering original Phases `00`, `01`, `02a`, and `02b` was verified directly against `origin/main` (`6ff886d`) so completed engineering is preserved rather than repeated:

| PR / Branch | Merge / Head SHA | State on GitHub | Verified Scope Actually Present on `origin/main` (`6ff886d`) | Remaining Unfinished Scope |
| --- | --- | --- | --- | --- |
| **PR #1** `fix/production-recovery-vercel` | `48f742d` → merged `79a20e1` | **MERGED** | Self-hosted WOFF2 fonts initial fix, same-origin CSP scripts, Vercel build & cron recovery. | Live Supabase migrations & Resend DNS still pending operator execution. |
| **PR #2** `upgrade/00-repository-audit` | `f30e069` → merged `c0cc6e3` | **MERGED** | Initial v2 baseline audit docs written against `79a20e1`. | Superseded and reconciled by this `final/00-baseline-audit` branch (`6ff886d`). |
| **PR #3** `upgrade/01-architecture` | `ef3ec86` → merged `5e3d3d7` | **MERGED** | Pruned 6 zero-reference dead files (`AnalyticsCharts.tsx`, `SearchableCollegeSelector.tsx`, `lib/auth/college-resolution.ts`, `lib/api/response.ts`, `lib/validation/schemas.ts`, `src/scripts/verify-all.ts`); added `src/lib/api/serviceStatus.ts` (`X-Request-Id`, student-safe `userMessage`, `emailConfigured`) wired into `/api/config/public` & `/api/health/ready`; updated `DESIGN.md` & created `DESIGN_DIRECTION.md`, `COMPONENT_MANIFEST.md`. | Did **not** adopt `(public)/(auth)/(student)/(college-admin)/(platform-admin)` route groups, remove remaining dead modules/mock data (`A-14`, `A-15`), or replace deprecated Zod v3 `.nativeEnum()`/`.flatten()` calls. |
| **PR #4** `upgrade/02a-brand-system` | `48174d9` → merged `61c3489` | **MERGED** | Created original `lostlink.` linked-loop mark (`LostLinkLogo`, SVG/PNG/PWA/OG icons in `public/brand/` & `public/icons/`); implemented Warm Forest (`#163D30`) & Lime (`#DAF69A`) CSS tokens + Light/Dark/System theme (`tokens.css`, `ThemeContext.tsx`, no-FOUC layout script); self-hosted Manrope, Inter & Geist Mono WOFF2 fonts (`public/fonts/`); produced bespoke WebP campus photography (`public/images/`); built `OtpInput`, `PasswordInput`, `ThemeToggle`, `ServiceStatusNotice`, `AuthSplitShell`; fixed `A-12` (`Modal` & `MobileBottomNav` focus traps/Escape/scroll lock) and `A-17` (mobile `<Footer />` clearance `pb-24 md:pb-0`). | Legacy v2 components (`Navbar`, `ItemCard`, `MultiStepReportForm`, `MatchComparison`, `ClaimForm`, `HandoverModal`, admin tables) still need migration to LostLink 3.0 tokens/primitives in Phases 04–11. |
| **PR #5** `upgrade/02b-homepage-auth` | `794222a` → merged `6ff886d` | **MERGED** | Redesigned `/` editorial homepage (*"Lost doesn't mean gone."*), moved deterministic matching weights off `/` to `/help#matching`; rebuilt all 9 auth/admin login pages inside `AuthSplitShell` with 6-slot `OtpInput` and calm `ServiceStatusNotice` on `503`; remediated **`H-1`**, **`H-2`**, **`H-4` (part 1: `CAMPUS_SECURITY` OTP block)**, **`H-7`**, and **`M-2`**; added `src/tests/phase03-auth-otp-security.test.ts` (5 tests on `main`); fixed `Scenario M` fresh-DB test flake (`B-5`). | Remaining pages (`/about`, `/faq`, `/contact`, `/privacy`, `/terms`, student workspace, admin consoles) and remaining Phase 03 auth findings (`H-3`, rest of `H-4`, `M-3`, `M-8`, `M-9`, `M-10`, `L-1`, `L-2`) remain open on `main`. |
| *(Unmerged)* `origin/upgrade/03-auth-otp` | `b40f443` | **UNMERGED** (`READY_FOR_REVIEW`, no PR opened yet) | Contains verified staged fixes for `H-3`, rest of `H-4` (staff OAuth block + mandatory Admin MFA), `M-3`, `M-8`, `M-9`, `M-10`, `L-1`, `L-2` (session rotation & MFA sibling revocation), `B-7`, and 4 additional security tests (`339` total). | Not merged into `origin/main` (`6ff886d`); integrate/cherry-pick cleanly during Phase 03 rather than rewriting from scratch. |
| *(Historical)* `phase-2-backend` .. `phase-5-hybrid-cloud` | Legacy pre-3.0 | **HISTORICAL** | Preserved untouched for academic/project history. | None (do not delete). |

- **GitHub CLI (`gh`):** `gh not found` on this workstation. Git HTTPS remote authentication works (`git fetch`, `git push`, `git ls-remote` verified); PR creation uses the GitHub web URL printed on push unless `gh` is installed locally.
- **Node.js Runtime Note:** `/usr/local/bin/node` (`v26.15.0`, `npm 11.21.3`) works cleanly; `/opt/homebrew/bin/node` fails on this host due to a `libllhttp.9.4.dylib` library mismatch. `package.json` pins `engines.node: "24.x"` (used by Vercel and GitHub Actions CI).

---

## 2. Newly Executed Baseline Verification (`2026-12-26` on `final/00-baseline-audit`, Commit `6ff886d`)

All checks below were freshly executed on `2026-12-26` against `final/00-baseline-audit` (`6ff886d`) using isolated disposable PostgreSQL 16 databases (`127.0.0.1:5439/lostlink_test` and `127.0.0.1:5439/lostlink_e2e`):

| Check | Command Executed | Outcome | Newly Observed Evidence (`2026-12-26`) |
| --- | --- | --- | --- |
| Clean Lockfile Install | `npm ci` | **PASS** (with warnings) | `added 512 packages, and audited 513 packages in 21s`; `postinstall` ran `prisma generate` (Prisma `6.12.0` in `76ms`); `EBADENGINE` (`24.x` vs `v26.15.0`) and `eslint@9.39.5` deprecation notice |
| Prod Dependency Audit | `npm audit --omit=dev` | **PASS** | `found 0 vulnerabilities` |
| Full Dependency Audit | `npm audit` | **2 MODERATE (dev)** | `postcss-selector-parser` (`4.0.0-rc.0 - 6.1.5`, `GHSA-67xj-gfww-g738`); `semver` (`6.0.0 - 6.3.1`, `GHSA-rfgr-cjwv-66j6` under `eslint-plugin-import`, `eslint-plugin-react`, `node-exports-info`) |
| Prisma Schema Validation | `npm run prisma:validate` | **PASS** | `The schema at prisma/schema.prisma is valid` (requires `DIRECT_URL` env var) |
| TypeScript Typecheck | `npm run typecheck` | **PASS** | `tsc --noEmit` exited `0` with `0` compiler errors |
| Static Linting | `npm run lint` | **PASS** (warnings) | `0` errors; `15` `react-hooks/exhaustive-deps` warnings across legacy pages/admin components; `next lint` deprecation notice |
| Vitest Unit & Integration Suite | `npm run test` (isolated Postgres 16 `lostlink_test`, 3 migrations + seed) | **PASS** | **`30 / 30` test files, `335 / 335` tests passed in `8.95s`** (includes `5 / 5` in `phase03-auth-otp-security.test.ts` merged on `main`) |
| Production Build | `npm run build` | **PASS** | Next.js `15.5.29` compiled in `4.3s`; `40 / 40` static pages generated; `103 kB` shared First Load JS; `40.2 kB` Edge Middleware |
| Playwright E2E Suite | `PLAYWRIGHT_BASE_URL=http://127.0.0.1:3000 npx playwright test e2e/lostlink.spec.ts --reporter=list` (against `next start` + `lostlink_e2e` with `INIT_COLLEGES="iilm"`) | **PASS** (2 env-gated skips) | **`18` active tests passed, `2` skipped** (Desktop Chrome & Mobile Chrome authenticated flow skipped because `E2E_STUDENT_EMAIL` / `E2E_STUDENT_PASSWORD` are unset) in `9.8s` |

---

## 3. Complete 17-Domain Baseline Audit Findings (`origin/main` `6ff886d`)

### 3.1 Application Routes (`43` App Router non-API files)
- **Exact Count:** `36` `page.tsx` routes + `7` framework/SEO files (`layout.tsx`, `error.tsx`, `global-error.tsx`, `not-found.tsx`, `manifest.ts`, `robots.ts`, `sitemap.ts`). Full inventory in [`ROUTE_INVENTORY.md`](./ROUTE_INVENTORY.md).
- **LostLink 3.0 Visual System Adopted (`12` pages):** `/`, `/help` (includes `#matching`), `/login`, `/auth/login`, `/register`, `/auth/register`, `/auth/verify-college`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/accept-invite`, `/college-admin/login`, `/platform-admin/login`.
- **Legacy v2 Visual System Remaining (`24` pages):** Public info pages (`/about`, `/faq`, `/contact`, `/privacy`, `/terms`, `/colleges`, `/offline`), student workspace (`/onboarding/student`, `/dashboard`, `/campus/[slug]/dashboard`, `/discover`, `/report/lost`, `/report/found`, `/items/[id]`, `/matches`, `/claims`, `/claims/[id]`, `/messages`, `/notifications`, `/profile`, `/settings`), and admin consoles (`/admin`, `/college-admin`, `/platform-admin`).
- **Route Duplication:** `/dashboard` vs divergent `/campus/[slug]/dashboard` (`A-19`); thin alias pairs `/login`↔`/auth/login`, `/register`↔`/auth/register`, `/admin`→`/college-admin`, `/settings`→`/profile`.

### 3.2 API Endpoints (`107` route files / `136` HTTP method handlers)
- **Method Breakdown:** `62 GET`, `53 POST`, `18 PATCH`, `3 DELETE`.
- **Group Breakdown:** Auth & Onboarding (`20`), Users/Items/Matches/Claims/Handovers (`19`), Messaging/Notifications/Uploads/Dashboard (`15`), Public/Health/Cron/Hybrid (`16`), Legacy `/api/admin/*` + `/api/college-admin/*` (`17`), `/api/platform-admin/*` (`20`).
- **Critical/High API Defects on `main`:** `C-1` private evidence exfiltration via `ItemImage.objectKey`, `C-2` cross-tenant `User.role` mutation, `A-2` `GET /api/college-admin/claims/[id]` guaranteed `500`, `A-6` `retryFailed` `errorMessage` crash, `H-3` unprotected `mfa/setup`, `H-4` non-MFA staff OAuth & optional admin MFA, `H-5` raceable claim/handover transitions, `H-6` cross-tenant reported-message leak, `B-9` missing `PATCH /api/matches/[id]` (`405`).

### 3.3 Database Schema, Migrations & RLS
- **Migrations:** 3 sequential forward migrations (`20261105000000_init`, `20261212000000_production_serverless_sync`, `20261213000000_university_first_pwa_mfa_custody`) apply cleanly to a fresh PostgreSQL 16 database.
- **Confirmed Schema/Migration Drift & Gaps:**
  - **`C-3` (CRITICAL):** `prisma/supabase-rls.sql` omits `"OutboxEvent"` from `sensitive_tables[]`.
  - **`H-5` (HIGH):** Missing partial unique indexes enforcing at most one `APPROVED` claim per item / active handover challenge and missing persistent `attempts`/`maxAttempts` columns on `HandoverChallenge`.
  - **`A-16` (MEDIUM):** Migration `20261213000000` creates 4 indexes (`Item_custodyStatus_idx`, `Item_expiresAt_idx`, `Item_name_trgm_idx`, `Item_description_trgm_idx`) undeclared in `prisma/schema.prisma`; `prisma/init-production.ts:217` sets `domainVerificationStatus: 'PENDING_VERIFICATION'` whereas `schema.prisma:106` defaults to `'PENDING'`.
  - **Live Production DB State:** `GET https://www.lostlink.cv/api/health` confirms Supabase PostgreSQL TCP/auth connectivity (`20ms` latency), while `/api/config/public` returns `503` `schema_not_migrated` because migrations and `db:repair-iilm` have not yet been run against production Supabase (`OPERATOR_ACTIONS.md`).

### 3.4 Authentication
- **Merged & Verified on `main` (`6ff886d`):** Argon2id password hashing, HttpOnly/Secure/SameSite=Lax DB-backed sessions, HMAC-SHA256 6-digit OTPs with mandatory `purpose` binding (`H-1`), PostgreSQL `pg_advisory_xact_lock` atomic OTP attempts & single-challenge issuance (`H-2`), 5-minute OTP TTL & mandatory active challenge even in sandbox mode (`M-2`), `CAMPUS_SECURITY` blocked from passwordless OTP login (`H-4` part 1), HMAC-signed `mfaChallengeToken` preventing Turnstile bypass (`H-7`), and 6-slot accessible `OtpInput` UI.
- **Still Open on `main` (`6ff886d`):** `H-3` (`POST /api/auth/mfa/setup` overwrites active MFA), remainder of `H-4` (non-MFA staff Google OAuth + mandatory Admin MFA in production), `M-3` (standalone IP/email RL on `resend-otp`/`verify-college`/`register` + enumeration responses), `M-7` (plaintext invite tokens), `M-8` (Google OAuth ignores `openRegistration`), `M-9` (production CSRF absent-header fallback & unconditional `x-forwarded-host`), `M-10` (TOTP 30s replay & non-atomic recovery codes), `M-12` (unauthenticated self-delete), `L-1` (middleware secret fragments & `/\` redirect), `L-2` (session rotation on login & sibling session revocation on MFA changes; `mustChangePassword` & `maintenanceMode`). *(Staged fixes for `H-3`, `H-4`, `M-3`, `M-8`, `M-9`, `M-10`, `L-1`, `L-2` session/MFA, and `B-7` exist on unmerged `origin/upgrade/03-auth-otp` `b40f443`.)*

### 3.5 Institutional Membership (IILM University, Greater Noida)
- Single-institution mode (`DEFAULT_INSTITUTION_SLUG=iilm-greater-noida`, `ENABLE_MULTI_UNIVERSITY=false`) removes college-picker friction on `/register` and hides `/colleges` navigation.
- Candidate domain `iilm.edu` is held as unverified until authorized institutional confirmation; manual enrollment-number approval workflow exists for students without an approved institutional email.
- **Gaps:** `A-16` (`domainVerificationStatus` string mismatch), no `PATCH`/`DELETE` endpoints for college admins to edit/remove campuses or campus locations, `M-4` (newly registered `PENDING` users receive a live session cookie allowing `shared/` uploads & direct messages to `PLATFORM_ADMIN`, and suspended users retain owner/participant access on some item/claim mutations), and onboarding lacks a dedicated `program` field / roster verification workflow.

### 3.6 Student-Facing Features
- **Working Core:** Public landing & `/help#matching`, student auth/register UI, basic lost/found report creation, basic keyword search & item detail viewing, text messaging & metadata-only Realtime ping, in-app notification feed, profile data export.
- **Confirmed Broken / Defective Features on `main`:**
  - `/matches` crashes via `MatchComparison.tsx:35-42,167` reading undefined `breakdown.timePlausibility` (`A-1`); confidence filter checks `high`/`medium` instead of `strong`/`possible`/`low`; `dismissMatch` sends `PATCH /api/matches/[id]` (`405`, `B-9`); `recalculate` reads `matchesFound` instead of `matchesCreated` (`B-9`).
  - `/claims/[id]` `HandoverModal.tsx:53` fails to display generated OTP because `claims.client.ts:251-255` reads `data.handoverCode` instead of `data.handover.exchangeOtp` (`A-3`); cancel/dispute/evidence/request-evidence/regenerate backend endpoints are unwired in UI (`B-10`); `ClaimForm` ignores `finderQuestions` (`A-10`).
  - `/report/lost` & `/report/found` silently drop `secondaryColor`, `locationRoomOrSpecifics`, `timeOccurred`, `officeLocationNotes` on `POST /api/items` (`A-10`), leave `localStorage` drafts unscoped by `userId`, and omit the `CampusLocation` picker (`B-10`).
  - `/discover` reads wrong pagination total count (`items.client.ts:110`, `B-9`), sorts only page 1 client-side, sends invalid `status=MATCHED` for `"Potential Match"` (`B-9`), and `/items/[id]` lacks owner Edit/Custody/Resolve UI and posts flags to `/api/support/contact` (`B-9`).
  - `/messages` truncates threads permanently after 50 messages (`A-18`), ignores `?conversationId=` notification deep-links, and renders wrong blocked-party copy.

### 3.7 Administrator Features
- `/college-admin`: `CAMPUS_SECURITY` is routed into `/college-admin` where 8 GET endpoints return `403` (`A-4`); `GET /api/college-admin/claims/[id]` crashes with `500` on invalid Prisma select fields (`A-2`); reported-message count always shows `0` (`OPEN` vs `PENDING`, `A-7`); `COLLEGE_MODERATOR` holds full admin privileges (`M-1`); `COLLEGE_ADMIN` can escalate/demote users globally across tenants (`C-2`); reported-message query leaks cross-tenant reports (`H-6`); `website`/`logoUrl` allow `javascript:` URIs (`M-6`).
- `/platform-admin`: `retryFailed` crashes on `MatchingJob.errorMessage` (`A-6`); `StudentsSection` shows `0` items and crashes `500` on invalid `PENDING_VERIFICATION` status (`A-8`); `SettingsSection` uses `0.1–1.0` scale for integer `25–95` `defaultMatchThreshold` (`A-9`); 8+ admin tables lack pagination controls; `SecuritySection` is static.

### 3.8 Existing UI Components (`src/components/**`)
- **LostLink 3.0 Components (verified):** `brand/LostLinkLogo.tsx`, `auth/AuthSplitShell.tsx`, `auth/StudentLoginForm.tsx`, `ui/OtpInput.tsx`, `ui/PasswordInput.tsx`, `ui/ThemeToggle.tsx`, `feedback/ServiceStatusNotice.tsx`, focus-trapped `ui/Modal.tsx` & `common/MobileBottomNav.tsx` (`A-12`), updated `common/Footer.tsx` (`A-17`).
- **Legacy v2 Components Pending Redesign:** `common/Navbar.tsx`, `common/RoleSwitcher.tsx`, `items/ItemCard.tsx`, `reports/MultiStepReportForm.tsx`, `matching/MatchComparison.tsx`, `claims/ClaimForm.tsx`, `claims/HandoverModal.tsx`, `colleges/RequestCollegeModal.tsx`, and all `platform-admin/*` / `college-admin/*` views.
- **Unused UI Components:** `src/components/ui/Badge.tsx`, `src/components/ui/Card.tsx`, `src/components/common/Pagination.tsx`.

### 3.9 Mobile Layouts & PWA
- **Verified Working:** Zero horizontal overflow verified across `320px`–`1440px` on `/` and auth pages; `Modal` & `MobileBottomNav` focus traps (`A-12`) and mobile footer bottom padding (`A-17`) fixed on `main`; `manifest.webmanifest` (`standalone`, icons) and `camera=(self)` permissions policy active.
- **Remaining Defects:** `/offline` is a `'use client'` page depending on uncached `/_next/static/*` CSS/JS chunks, breaking offline styling and retry (`A-11`); `public/sw.js:21` unconditional `self.skipWaiting()` races with `PwaManager`'s update prompt (`A-11`); legacy student/admin tables overflow or rely on sub-12px (`text-[9px]`/`text-[10px]`) badges (`A-19`); physical iOS Safari & Android Chrome end-to-end verification pending Phase 12.

### 3.10 Security Summary
- **27 Total Confirmed Findings (`SECURITY_FINDINGS.md`):**
  - **`COMPLETE` on `origin/main` (`6ff886d`):** `4` full + `1` partial — `H-1`, `H-2`, `H-7`, `M-2`, and `H-4` part 1 (`CAMPUS_SECURITY` OTP block).
  - **Open on `origin/main` (`6ff886d`):** **`3 Critical`** (`C-1`, `C-2`, `C-3`), **`4 High`** (`H-3`, `H-4` remainder, `H-5`, `H-6`), **`11 Medium`** (`M-1`, `M-3`–`M-12`), **`5 Low`** (`L-1`–`L-5`). *(Of these, `H-3`, `H-4` remainder, `M-3`, `M-8`, `M-9`, `M-10`, `L-1`, and `L-2` session/MFA rotation have staged fixes ready on unmerged `origin/upgrade/03-auth-otp` `b40f443`.)*

### 3.11 Dependencies (`package.json` & `package-lock.json`)
| Package | Installed | Status & Audit Notes | Assigned Phase |
| --- | --- | --- | --- |
| `next` / `eslint-config-next` | `15.5.29` | Stable with React 18.3.1; `next lint` deprecated (migrate to ESLint CLI). | Phase 01 / 14 |
| `react` / `react-dom` | `18.3.1` | Clean match with `@types/react@18.3.12`. Retain on React 18. | Retain |
| `prisma` / `@prisma/client` | `6.12.0` | Stable; requires `DIRECT_URL` even for `prisma validate`. | Retain / Phase 15 |
| `argon2` | `0.45.1` | Properly declared in `serverExternalPackages` (`next.config.js`). | Retain |
| `typescript` | `6.0.3` | Compiles cleanly with `tsc --noEmit` (0 errors); ahead of official Next 15 TS 5.x matrix. | Monitor |
| `eslint` | `9.39.5` | EOL deprecation notice on `npm ci`; pulls `semver@6.x` moderate dev advisory (`L-5`). | Phase 13 / 14 |
| `zod` | `4.6.7` | Works, but 10+ API handlers still call deprecated v3 `z.nativeEnum()` / `error.flatten()`. | Phase 01 / 07 |
| `recharts` | `3.10.1` | **Unused in production** since `AnalyticsCharts.tsx` was deleted in PR #3 (`ef3ec86`). | Phase 01 / 11 |
| `react-hook-form` / `@hookform/resolvers` | `7.91.0` / `7.0.1` | **0 production imports** anywhere in `src/`. | Phase 01 / 07 |
| `vitest` / `@playwright/test` | `4.1.12` / `1.66.0` | Both verified working locally; Playwright E2E not yet added to `.github/workflows/ci.yml`. | Phase 14 |

### 3.12 Deployment Configuration & Live Production Diagnostics (`2026-12-26`)
- **Live Domains Verified (Read-Only):**
  - `https://lostlink.cv` (`A 216.198.79.1`, NS `ns1.hola.cv`/`ns2.hola.cv`) → `HTTP/2 308` → `https://www.lostlink.cv/` (`CNAME 79d463f728835b2e.vercel-dns-017.com.`) → **`HTTP/2 200`** on Vercel with strict `CSP`, `HSTS`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Permissions-Policy: camera=(self)`.
  - `https://lostlink-virid.vercel.app` → **`HTTP/2 200`** on `/` and `/api/health`.
  - `GET https://www.lostlink.cv/api/health` → **`HTTP/2 200`** `{"status":"healthy","database":{"status":"connected","latencyMs":20}}`.
  - `GET https://www.lostlink.cv/api/config/public` & `https://lostlink-virid.vercel.app/api/config/public` → **`HTTP/2 503`** (`status: "schema_not_migrated"`, `X-Request-Id`, `userMessage: "We're getting things ready. Please try again shortly."`, `googleOAuthEnabled: false`, `turnstileEnabled: false`, `webPushEnabled: false`).
- **Canonical Origin Mismatch (`B-8`):** Vercel redirects `https://lostlink.cv` → `308` → `https://www.lostlink.cv`, while `robots.txt` (`Sitemap: https://lostlink.cv/sitemap.xml`) and `APP_URL` point to apex `https://lostlink.cv`. Operator should set `lostlink.cv` as Vercel's primary domain (`www` → `308` → apex) or align `APP_URL` to `https://www.lostlink.cv` (`OPERATOR_ACTIONS.md`).
- **Email DNS (`dig` verified `2026-12-26`):** `TXT lostlink.cv`, `TXT _dmarc.lostlink.cv`, `TXT resend._domainkey.*`, `MX mail.lostlink.cv`, and `TXT send.*` are all **empty** — Resend sending domain DNS has not been configured yet.
- **CI/CD & Optional Workers:** `.github/workflows/ci.yml` passes cleanly on `6ff886d`; legacy `.github/workflows/production-deploy.yml` and `staging-deploy.yml` are broken (`A-13`); optional legacy workers (`worker/index.ts`, `worker/campusWorker.ts`) omit `type` & `locationBuilding` when calling `evaluateItemMatch()` (`A-5`).

### 3.13 Test Coverage
- **Present on `main` (`6ff886d`):** `30` Vitest suites (`29` in `src/tests/*.test.ts` + `1` legacy unit test `src/lib/matching/engine.test.ts` testing unused `engine.ts` — `B-11`) totaling `335` tests, plus `e2e/lostlink.spec.ts` (`18` active + `2` credential-gated cases).
- **Critical Untested Gaps:**
  - Zero CI execution of Playwright E2E (`ci.yml` runs Vitest only).
  - Zero automated tests covering `/matches` rendering (`A-1`), `HandoverModal` OTP generation (`A-3`), `GET /api/college-admin/claims/[id]` (`A-2`), `CAMPUS_SECURITY` portal access (`A-4`), `C-1` forged `ItemImage.objectKey`, `C-2` cross-tenant `User.role` mutation, `C-3` schema-vs-RLS parity, `H-5` concurrent claim approval races, `H-6` cross-tenant message reports, or offline service-worker rendering (`A-11`).

### 3.14 Existing Documentation (`130` tracked Markdown files)
- **40 root-level `*.md` historical reports** (v1/v2 incident, audit, and recovery logs), **78 `docs/{api,architecture,database,deployment,development,phase6*,submission}/*.md`** project/hybrid-cloud documents, and **12 `docs/upgrade/*.md`** files.
- **Confirmed Documentation Drift (`B-11`):**
  - Prior to this branch, `docs/upgrade/{BASELINE_AUDIT,ROUTE_INVENTORY,FEATURE_MATRIX,SECURITY_FINDINGS,IMPLEMENTATION_TRACKER}.md` on `origin/main` still reflected pre-Phase-01 `79a20e1` instead of `6ff886d`.
  - Root `IILM_LAUNCH_GUIDE.md` & historical reports reference outdated commands/design tokens (e.g., University Blue `#2563EB`) that conflict with the current LostLink 3.0 Warm Forest & Lime system (`DESIGN.md`, `DESIGN_DIRECTION.md`) and `package.json` scripts.

### 3.15 Dead Code Inventory (`origin/main` `6ff886d`)
- **Already Removed in PR #3 (`ef3ec86`):** `AnalyticsCharts.tsx`, `SearchableCollegeSelector.tsx`, `lib/auth/college-resolution.ts`, `lib/api/response.ts`, `lib/validation/schemas.ts`, `src/scripts/verify-all.ts`.
- **Remaining Dead / Unused / Legacy Modules on `origin/main` (`6ff886d`):**
  1. Zero-reference UI components: `src/components/common/Pagination.tsx`, `src/components/ui/Badge.tsx`, `src/components/ui/Card.tsx`.
  2. Zero-reference / duplicate barrels & clients: `src/lib/services/index.ts` (0 importers), `src/lib/services/analytics.client.ts` (`AnalyticsService` has 0 callers anywhere).
  3. Zero-reference server layers: `src/server/repositories/index.ts`, `src/server/repositories/user.repository.ts`, `src/server/services/index.ts`, `src/server/services/handover.service.ts`; test-only `src/server/services/college.service.ts` (imported only by `src/tests/multi-college-identity.test.ts`).
  4. Superseded matching engine: `src/lib/matching/engine.ts` (imported only as a dead fallback by `matches.client.ts`) and `src/lib/matching/engine.test.ts` (`B-11`).
  5. Client-bundled demo data (`A-14`): `src/data/colleges.ts` (642 lines), `src/data/mockData.ts` (484 lines), `src/lib/storage/localStore.ts`, `src/components/common/RoleSwitcher.tsx`.
  6. Unused legacy API duplicates: `/api/dashboard/stats`, `/api/dashboard/activity`, `/api/admin/{claims,memberships,reports,stats}`, `/api/auth/send-registration-otp`.
  7. Duplicate infrastructure manifests: `Dockerfile` vs `docker/Dockerfile.web`, `k8s/base/web-hpa.yaml` vs `k8s/autoscaling/web-hpa.yaml`.

### 3.16 Broken Links & Frontend-to-API Contract Mismatches
- **Internal Page Links & Hash Anchors:** Automated scan of all `src/**/*.{ts,tsx}` on `origin/main` (`6ff886d`) found **`0` broken internal page links** (`href`, `router.push`, `router.replace`) and confirmed both hash anchors (`/help#matching` → `id="matching"`, `/#how-it-works` → `id="how-it-works"`) resolve to real DOM targets.
- **Confirmed Broken Frontend → API Contracts (`B-9`, `A-3`):**
  1. `src/lib/services/matches.client.ts:89` sends `PATCH /api/matches/${matchId}`, which fails with **`405 Method Not Allowed`** because `src/app/api/matches/[id]/route.ts` exports `GET` only (`POST /api/matches/[id]/dismiss` is the real dismiss endpoint).
  2. `src/lib/services/matches.client.ts` / `src/app/matches/page.tsx` reads `matchesFound`, whereas `POST /api/matches/recalculate` returns `matchesCreated`.
  3. `src/lib/services/claims.client.ts:251-255` reads `data.handoverCode`, whereas `POST /api/handovers` returns `data.handover.exchangeOtp` (`A-3`).
  4. `src/lib/services/items.client.ts:110` reads the wrong total-count property from `/api/items`.
  5. `src/app/discover/page.tsx` sends invalid `status=MATCHED` for `"Potential Match"` (`ItemStatus` enum uses `POTENTIAL_MATCH`).
  6. `src/app/items/[id]/page.tsx` routes listing flag reports to `/api/support/contact` instead of a moderation record.
  7. Live SEO redirect mismatch (`B-8`): `robots.txt` / `sitemap.xml` advertise `https://lostlink.cv/...` while Vercel 308-redirects apex to `https://www.lostlink.cv/...`.

### 3.17 Missing Integrations (`B-10` & External Operator Dependencies)
- **External / Unconfigured in Production (Operator Actions):**
  1. Supabase schema migrations (`npm run db:migrate:deploy`), RLS SQL (`prisma/supabase-rls.sql`), and IILM initialization (`npm run db:repair-iilm`).
  2. Resend sending domain DNS (`mail.lostlink.cv` SPF/DKIM/DMARC currently empty) and live OTP email delivery test.
  3. Written IILM University pilot authorization and official student email domain verification (`iilm.edu` unconfirmed candidate).
  4. Optional/recommended live keys: Cloudflare Turnstile (`turnstileEnabled: false`), Google OAuth (`googleOAuthEnabled: false`), Web Push VAPID (`webPushEnabled: false`).
- **Unwired Code-Level Integrations (`B-10`):**
  1. Notification email preferences (`/api/notifications/preferences`) and Web Push subscriptions (`/api/notifications/push`) are persisted in PostgreSQL, but no backend service ever sends notification emails or Web Push payloads (`web-push` not installed).
  2. `/api/campuses/[id]/locations` is never fetched by `MultiStepReportForm.tsx`.
  3. `Item.finderQuestions` is saved on Found items but never rendered or submitted in `ClaimForm.tsx`.
  4. Implemented claim/handover endpoints (`POST /api/claims/[id]/{cancel,dispute,evidence,request-evidence}` and `POST /api/handovers/[id]/regenerate`) have no wired UI controls in `/claims/[id]`.
  5. `/api/cron/maintenance` cleans expired sessions/OTPs/rate-limit buckets but never archives/expires items past `Item.expiresAt`.
