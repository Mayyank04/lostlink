# LostLink 3.0 — Master Implementation Tracker (`final/12-release-preparation`)

- **Repository:** `https://github.com/Mayyank04/lostlink`
- **Live Deployments Verified (`2026-12-27`, Read-Only):** `https://lostlink.cv` (`308` → `https://www.lostlink.cv/`) and `https://lostlink-virid.vercel.app`
- **Launch Institution:** IILM University, Greater Noida, Uttar Pradesh, India
- **Approved Integration Baseline (`origin/main`):** `975b2f9` (Merged PRs #1–#12 covering `final/00` through `final/10`; GitHub Actions CI: **SUCCESS**)
- **Active Phase Branch:** `final/12-release-preparation` (branched cleanly from `final/11-final-qa` `859ce5f` and merged with `origin/main` `975b2f9`)
- **Allowed Status Values:** `PENDING` | `IN_PROGRESS` | `AUDITING` | `TESTING` | `BLOCKED` | `READY_FOR_REVIEW` | `COMPLETE`

---

## Companion Persistent Engineering Trackers

| Document | Purpose |
| --- | --- |
| [`BASELINE_AUDIT.md`](./BASELINE_AUDIT.md) | 17-domain baseline audit of `origin/main` (`6ff886d`) + freshly executed `2026-12-26` verification |
| [`ROUTE_INVENTORY.md`](./ROUTE_INVENTORY.md) | Full inventory of 43 App Router files (36 pages + 7 framework/SEO) and 107 API routes (136 handlers) |
| [`FEATURE_MATRIX.md`](./FEATURE_MATRIX.md) | Feature classification (`FUNCTIONAL`, `PARTIALLY_IMPLEMENTED`, `UNVERIFIED`, `BLOCKED`) |
| [`BUG_TRACKER.md`](./BUG_TRACKER.md) | Prioritized non-security bug ledger (`A-1`–`A-19`, `B-1`–`B-11`) with file paths, evidence & phases |
| [`SECURITY_FINDINGS.md`](./SECURITY_FINDINGS.md) | Complete 27-finding security register reconciled against `origin/main` (`6ff886d`) |
| [`PRODUCTION_READINESS.md`](./PRODUCTION_READINESS.md) | 16-milestone launch readiness gate & live `lostlink.cv` / Vercel diagnostic snapshot |
| [`PHASE_REPORTS.md`](./PHASE_REPORTS.md) | Section 6 phase reports for completed historical phases + active `final/00-baseline-audit` |
| [`OPERATOR_ACTIONS.md`](./OPERATOR_ACTIONS.md) | Manual operator runbook (Supabase migrations/RLS, Vercel domain/env, Resend DNS, IILM approvals) |

---

## 1. Historical Merged Baseline & Unmerged Branch Reconciliation

Verified directly against `origin` on `2026-12-26` so previously completed work is **not repeated**:

| Series / Phase | Branch Name | Status | Commit / Merge SHA | Pull Request URL | Notes |
| --- | --- | --- | --- | --- | --- |
| **Pre-3.0** | `fix/production-recovery-vercel` | `COMPLETE` | `48f742d` → merged `79a20e1` | https://github.com/Mayyank04/lostlink/pull/1 | Self-hosted font fix, CSP, Vercel build recovery |
| **Orig. Phase 00** | `upgrade/00-repository-audit` | `COMPLETE` | `f30e069` → merged `c0cc6e3` | https://github.com/Mayyank04/lostlink/pull/2 | Initial audit of `79a20e1`; reconciled by `final/00-baseline-audit` |
| **Orig. Phase 01** | `upgrade/01-architecture` | `COMPLETE` | `ef3ec86` → merged `5e3d3d7` | https://github.com/Mayyank04/lostlink/pull/3 | Pruned 6 dead files, added `serviceStatus.ts`, updated `DESIGN.md` & `DESIGN_DIRECTION.md` |
| **Orig. Phase 02a** | `upgrade/02a-brand-system` | `COMPLETE` | `48174d9` → merged `61c3489` | https://github.com/Mayyank04/lostlink/pull/4 | `lostlink.` brand, Warm Forest/Lime tokens, WOFF2 fonts, photos, primitives, `A-12`, `A-17` |
| **Orig. Phase 02b** | `upgrade/02b-homepage-auth` | `COMPLETE` | `794222a` → merged `6ff886d` | https://github.com/Mayyank04/lostlink/pull/5 | Editorial `/` + `/help#matching`, 9 `AuthSplitShell` pages, `H-1`, `H-2`, `H-4` (part 1), `H-7`, `M-2`, `B-1`–`B-6` |
| **Staged Auth** | `upgrade/03-auth-otp` | `READY_FOR_REVIEW` *(unmerged)* | `b40f443` | https://github.com/Mayyank04/lostlink/pull/new/upgrade/03-auth-otp | Contains verified staged fixes for `H-3`, `H-4` rem., `M-3`, `M-8`, `M-9`, `M-10`, `L-1`, `L-2` (session/MFA), `B-7` — reuse cleanly in Phase 03 instead of rewriting |

*(Legacy pre-3.0 remote branches `phase-2-backend`, `phase-3-recovery`, `phase-4-cloud-native`, `phase-5-hybrid-cloud` remain preserved untouched.)*

---

## 2. Master Controller Sequential Phase Matrix (`final/*`)

| Phase ID | Branch Name | Status | Commit Hash | Pull Request URL |
| --- | --- | --- | --- | --- |
| **Phase 00** | `final/00-baseline-audit` | `COMPLETE` | `4491bb5` → merged `f94c01a` | https://github.com/Mayyank04/lostlink/pull/6 |
| **Phase 01** | `final/01-database-infrastructure` | `COMPLETE` | `e1de574` → merged `3db5319` | https://github.com/Mayyank04/lostlink/pull/7 |
| **Phase 02** | `final/02-auth-institutional-verification` | `COMPLETE` | `3fa1d0f` → merged `a202c4e` | https://github.com/Mayyank04/lostlink/pull/8 |
| **Phase 03** | `final/03-design-system-shell` | `COMPLETE` | `ebd0ab1` → merged `65d6f23` | https://github.com/Mayyank04/lostlink/pull/9 |
| **Phase 04** | `final/04-public-auth-onboarding` | `COMPLETE` | `99d5c90` → merged `a6156ac` / `975b2f9` | https://github.com/Mayyank04/lostlink/pull/11 |
| **Phase 05** | `final/05-student-marketplace-experience` | `COMPLETE` | `cc2f53e` → merged `a6156ac` / `975b2f9` | https://github.com/Mayyank04/lostlink/pull/11 |
| **Phase 06** | `final/06-core-recovery-workflow` | `COMPLETE` | `a49dc7a` → merged `a6156ac` / `975b2f9` | https://github.com/Mayyank04/lostlink/pull/11 |
| **Phase 07** | `final/07-messaging-notifications` | `COMPLETE` | `f343c40` → merged `a6156ac` / `975b2f9` | https://github.com/Mayyank04/lostlink/pull/11 |
| **Phase 08** | `final/08-admin-portals` | `COMPLETE` | `d231383` → merged `a6156ac` / `975b2f9` | https://github.com/Mayyank04/lostlink/pull/11 |
| **Phase 09** | `final/09-mobile-pwa-offline` | `COMPLETE` | `c9351d9` → merged `a6156ac` | https://github.com/Mayyank04/lostlink/pull/11 |
| **Phase 10** | `final/10-security-audit` | `COMPLETE` | `59a156a` → merged `975b2f9` | https://github.com/Mayyank04/lostlink/pull/12 |
| **Phase 11** | `final/11-final-qa` | `READY_FOR_REVIEW` | `859ce5f` | https://github.com/Mayyank04/lostlink/pull/new/final/11-final-qa |
| **Phase 12** | `final/12-release-preparation` | `READY_FOR_REVIEW` | Branch HEAD (`final/12-release-preparation`) | https://github.com/Mayyank04/lostlink/pull/new/final/12-release-preparation |

---

## 3. Detailed Phase Ledger (All 13 Controller Fields)

### Phase 00 — Reconciled Baseline Audit (`final/00-baseline-audit`)
- **Phase ID:** `Phase 00`
- **Branch Name:** `final/00-baseline-audit`
- **Objective:** Inspect latest GitHub repository (`origin/main` `6ff886d`), verify already-merged Phases 00/01/02a/02b so no work is repeated, audit all 17 engineering domains & 16 launch milestones, run fresh baseline checks (`npm ci`, `audit`, `prisma:validate`, `typecheck`, `lint`, Vitest, `next build`, Playwright E2E), and reconcile all persistent engineering trackers.
- **Dependencies:** Merged `origin/main` (`6ff886ded3831581c579ab62baebcbd4b009da1d`, PRs #1–#5).
- **Implementation Requirements:** Read-only code/live-domain inspection; execute fresh baseline checks on `6ff886d`; update/create all 9 audit & tracker documents in `docs/upgrade/` without modifying application source code.
- **Acceptance Criteria:** Zero unverified or historical test numbers passed off as new; all 17 domains, 16 launch milestones, prioritized bug list, and 27 security findings accurately reconciled against `origin/main` (`6ff886d`); clean diff touching `docs/upgrade/*.md` only.
- **Test Results:** Freshly executed `2026-12-26` on `6ff886d`: `npm ci` PASS (512 pkgs, 21s); `npm audit --omit=dev` PASS (`0` vuln); `npm audit` 2 moderate dev advisories (`postcss-selector-parser`, `semver`); `prisma:validate` PASS; `typecheck` PASS (`0` errors); `lint` PASS (`0` errors, `15` hook warnings); Vitest `30/30` files (`335/335` tests, `8.95s`); `next build` PASS (`40/40` static pages, `4.3s`); Playwright E2E `18` active passed / `2` skipped (`9.8s`).
- **Security Findings:** Reconciled all 27 findings on `6ff886d`: `4` full + `1` partial `COMPLETE` on `main` (`H-1`, `H-2`, `H-7`, `M-2`, `H-4` part 1); `3` Critical + `4` High + `11` Medium + `5` Low open on `main` (with `8` auth/CSRF/MFA fixes staged on unmerged `origin/upgrade/03-auth-otp` `b40f443`).
- **Completion Status:** `READY_FOR_REVIEW`
- **Commit Hash:** Recorded on `origin/final/00-baseline-audit` (see final push output)
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/new/final/00-baseline-audit
- **Remaining Blockers:** Manual PR creation & merge required (`gh` CLI not installed locally; direct push to `main` prohibited).
- **Rollback Instructions:** Close PR before merge or `git revert -m 1 <merge-sha>` (documentation-only branch; zero code/DB mutations).

---

### Phase 01 — Database, Readiness Contract & Infrastructure Layer Repair (`final/01-database-infrastructure`)
- **Phase ID:** `Phase 01`
- **Branch Name:** `final/01-database-infrastructure`
- **Objective:** Audit and repair Supabase PostgreSQL pooling/direct URL topology, Prisma schema/migration sync (`A-16`), missing FK/expiry indexes & CHECK constraints, partial unique concurrency indexes & `FOR UPDATE` claim transaction locking (`H-5` DB layer), 100% Row-Level Security coverage including `OutboxEvent` & `_prisma_migrations` (`C-3`), the `/api/config/public` + `/api/health/ready` + `/register` readiness contract (`verification_unavailable`, `emailConfigured`, `storageConfigured`, `verificationMethods`, `registrationReady`), cron `Item.expiresAt` & invitation expiry (`B-10`), `scripts/doctor.ts` topology/RLS checks, and non-destructive `db:backup` / `db:restore:verify` scripts. *(Remaining UI dead-code cleanup folded cleanly into Phase 02.)*
- **Dependencies:** Phase 00 (`final/00-baseline-audit`, `4491bb5`).
- **Implementation Requirements:** Add additive forward migration `20261226000000_phase01_db_integrity_indexes_rls_sync`; update `schema.prisma`, `supabase-rls.sql`, `init-production.ts`, `src/lib/db.ts`, `src/lib/config/env.ts`, `.env.example`, `src/lib/config/institution.ts`, `src/lib/api/serviceStatus.ts`, `/api/config/public`, `/api/health/ready`, `/auth/register`, `claim.service.ts`, `/api/claims/[id]`, `/api/cron/maintenance`, `scripts/doctor.ts`, `scripts/backup-database.sh`, `scripts/restore-test.sh`, and `src/tests/phase01-database-infrastructure.test.ts`.
- **Acceptance Criteria:** Staging PostgreSQL connects; all 4 migrations apply cleanly (`db:migrate:status`); IILM init verified idempotently; `doctor -- --prod` passes on complete staging profile and fails cleanly on incomplete env without leaking secrets; non-destructive backup & restore drill passes; all 31 Vitest suites, `typecheck`, `lint`, `next build`, Playwright E2E, and `/register` visual inspection pass.
- **Test Results:** Freshly executed `2026-12-26`: `prisma:validate` PASS; `db:migrate:deploy` & `db:migrate:status` PASS (`4/4` migrations); idempotent `db:init` PASS (2×); live `anon` RLS denial PASS on `"User"` & `"OutboxEvent"`; `doctor -- --prod` PASS (`16 passed, 3 warnings, 0 failures`, `35/35` public tables RLS enabled) & incomplete-env check exits `1`; `db:backup` (`11K`, `gzip -t` valid) & `db:restore:verify` PASS (`Colleges: 1, Users: 1, Migrations: 4`); `typecheck` PASS (`0` errors); `lint` PASS (`0` errors, `0` warnings in changed files); Vitest **`31/31` suites (`347/347` tests in `6.92s`)**; `next build` PASS (`40/40` static pages, `4.8s`); Playwright E2E **`18` active passed / `2` skipped (`7.4s`)**; 4 desktop/mobile `/register` screenshots inspected (`verification_unavailable` & `ready`) with `0` console/page errors and `0` overflow.
- **Security Findings:** Closes **`C-3`** (35/35 public tables including `OutboxEvent` & `_prisma_migrations` protected by RLS with automated parity test), enforces **`H-5`** DB-level partial unique claim indexes + `FOR UPDATE` row locks, hardens `EMAIL_FROM` & pooling checks in `validateProductionEnv`/`doctor.ts`, and prevents unconfigured verification paths from masquerading as `ready`.
- **Completion Status:** `READY_FOR_REVIEW`
- **Commit Hash:** `e1de574`
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/new/final/01-database-infrastructure
- **Remaining Blockers:** Manual PR creation/merge (`gh` CLI unavailable); live production Supabase `db:migrate:deploy` + `db:repair-iilm`, Resend `mail.lostlink.cv` DNS + `RESEND_API_KEY`, Vercel canonical domain alignment (`B-8`), and live Supabase `pg_dump` backup require operator access (`OPERATOR_ACTIONS.md`).
- **Rollback Instructions:** Close PR before merge or `git revert -m 1 <merge-sha>`; migration `20261226000000` is strictly additive (zero dropped tables/columns) and reversible via `DROP INDEX IF EXISTS` / `DROP CONSTRAINT IF EXISTS` without data loss.

---

### Phase 02 — Authentication, MFA, OAuth, Invitations & Institutional Verification (`final/02-auth-institutional-verification`)
- **Phase ID:** `Phase 02`
- **Branch Name:** `final/02-auth-institutional-verification`
- **Objective:** Complete and harden all LostLink authentication, OTP, MFA, Google OAuth, admin invitation, session security, CSRF, rate limiting, and institutional membership verification workflows without assuming `iilm.edu` is an approved student domain or simulating external email delivery.
- **Dependencies:** Phase 01 (`final/01-database-infrastructure`, `e1de574`).
- **Implementation Requirements:** Preserve merged OTP protections (`H-1`, `H-2`, `H-7`, `M-2`); enforce strict OTP institution binding; block `SUSPENDED`/`REJECTED` memberships on `send-otp`/`login-otp`/`verify-college`; add standalone per-IP & per-email rate limits (`M-3`); remove hardcoded `name@iilm.edu` placeholders and auto-default `/register` to `No University Email` (`manual_review`) when `approvedDomainsCount === 0`; add `H-3` active-MFA guard, `M-10` monotonic TOTP anti-replay + advisory-locked atomic recovery codes (`src/lib/auth/mfaGuard.ts`), `H-4` mandatory production admin MFA + staff OAuth block + admin MFA banners, `M-7` SHA-256 hashed invitation tokens (`src/lib/auth/invitation.ts`) + active-college/suspended-user/`PLATFORM_ADMIN`-preservation guards, `M-8` OAuth `openRegistration` check, `M-9` production CSRF absent-origin rejection, `M-4`/`C-2` immediate session revocation on suspension + upload membership gating + staff mutation guard, `L-2` session rotation / MFA sibling revocation / `mustChangePassword` redirect, `L-1` middleware secret/redirect parity, and `B-7` OAuth login alert messages.
- **Acceptance Criteria:** Candidate domains (`PENDING_VERIFICATION`) rejected for auto-verified signup; unverified enrollment numbers stay `PENDING` post-OTP and receive `403` on `/api/items` & `/api/uploads*`; expired/invalid/replayed/cross-institution OTPs and concurrent 5-attempt lockouts pass; TOTP replay & 5-way recovery-code concurrency race pass; mandatory admin MFA, `H-3`, `M-7`, `M-8`, `M-9`, `L-1`, `L-2`, `M-3`, and production sandbox disablement pass; full Vitest, `typecheck`, `lint`, `next build`, Playwright E2E, and desktop/mobile visual screenshots pass.
- **Test Results:** Freshly executed `2026-12-26`: `typecheck` PASS (`0` errors); `lint` PASS (`0` errors, `0` warnings in modified/added files); Vitest on isolated PostgreSQL 16 `lostlink_test` **`32/32` suites, `354/354` tests passed** (including new 7-case `src/tests/phase02-auth-institutional-verification.test.ts`); `next build` PASS (`15.5.29`, exit `0`, middleware `40.2 kB`); Playwright E2E (`e2e/lostlink.spec.ts` against `next start` + `lostlink_e2e`) **`18` active tests passed, `2` skipped (`6.9s`)**; desktop (`1440×900`) & mobile (`390×844`) visual QA on `lostlink_e2e_unapproved` (`0` approved domains) verified `/register` auto-defaults to `No University Email`, `/register` `"University Email"` tab shows unconfirmed-domain notice with `name@university.edu` placeholder, and `/login?error=membership_declined` renders distinct amber alert with `name@university.edu` placeholder, `0` console/page errors, and `0` horizontal overflow.
- **Security Findings:** Remediates & regression-tests **`H-3`**, **`H-4`** (complete), **`M-3`** (rate limits), **`M-4`** (upload gating & immediate suspension session revocation), **`M-7`**, **`M-8`**, **`M-9`**, **`M-10`**, **`L-1`**, **`L-2`** (session rotation, MFA sibling revocation, `mustChangePassword`), and immediate **`C-2`** admin mutation guard on `college-admin/students/[id]`.
- **Completion Status:** `READY_FOR_REVIEW`
- **Commit Hash:** `3fa1d0f`
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/new/final/02-auth-institutional-verification
- **Remaining Blockers:** External live Resend OTP delivery requires operator `RESEND_API_KEY` + verified `mail.lostlink.cv` SPF/DKIM/DMARC DNS records (`dig` confirmed empty on `2026-12-26`); IILM official student email domain authorization requires written IILM IT confirmation; manual PR creation/merge (`gh` CLI unavailable).
- **Rollback Instructions:** Close PR before merge or `git revert -m 1 <merge-sha>` (zero destructive schema or data changes; invitation lookup maintains backward compatibility for any legacy pre-hash rows).

---

### Phase 03 — LostLink 3.0 Design System, Shared Primitives, Restrained Glass Navigation & Dev Showcase (`final/03-design-system-shell`)
- **Phase ID:** `Phase 03`
- **Branch Name:** `final/03-design-system-shell`
- **Objective:** Complete the LostLink 3.0 Warm Forest (`#163D30`), Lime (`#DAF69A`), Cream (`#F5F3EB`), Dark (`#111713` / `#1A231E`), Manrope + Inter design system across all 23 shared UI primitives, restrained glass navigation with solid fallbacks, Light/Dark/System themes, a development-only `/dev/design-system` workbook, and full dependency/license documentation without unnecessary library bloat.
- **Dependencies:** Phase 02 (`final/02-auth-institutional-verification`, `3fa1d0f`).
- **Implementation Requirements:** Expand `src/styles/tokens.css`, `tailwind.config.ts`, `src/app/globals.css`, and `src/lib/utils.ts` (fixing broken dark-mode `StatusBadge` / `EmptyState` contrast classes and adding `.ll-glass-nav`/`.ll-glass-panel` fallbacks + fluid editorial type scale); create `PageShell`, `SearchInput`, `CommandMenu`, `Drawer`, `BottomSheet`, `Tabs`, `InlineNotice`, `ProgressBar`/`StepIndicator`, `DataTable`, `src/components/ui/index.ts`, `src/lib/config/devShowcase.ts`, and `/dev/design-system`; upgrade `Button`, `Input`, `Textarea`, `PasswordInput`, `OtpInput`, `Select`, `Card`, `ItemCard`, `Modal`, `ConfirmDialog`, `Badge`, `StatusBadge`, `LoadingSkeleton`, `EmptyState`, `ToastContext`, `PhotoUploader` (fixing `/api/uploads/presign` `fileSize` field mismatch), `Pagination` (smart ellipsis), `Navbar`, and `MobileBottomNav`; update `DESIGN.md` and `docs/upgrade/COMPONENT_MANIFEST.md`.
- **Acceptance Criteria:** Programmatic WCAG 2.2 AA contrast ratios (`>= 4.5:1`) pass across Light and Dark tokens; `/dev/design-system` returns `404` in production and on `VERCEL_ENV=production`; all keyboard accessibility & focus-trap tests, 33 Vitest suites, `typecheck`, `lint`, `next build`, Playwright E2E, and 10 Light/Dark multi-viewport checks pass with `0` console/page errors and `0` horizontal overflow.
- **Test Results:** Freshly executed `2026-12-26`: `typecheck` PASS (`0` errors); `lint` PASS (`0` errors, `0` warnings in modified/added files); Vitest on isolated PostgreSQL 16 `lostlink_test` **`33/33` suites, `358/358` tests passed** (including programmatic WCAG AA contrast, glass fallback, production `404` guard, and SSR a11y markup suite `src/tests/phase03-design-system.test.ts`); `next build` PASS (`15.5.29`, exit `0`, shared First Load JS `102 kB`, middleware `40.2 kB`); production `GET /dev/design-system` returned **`HTTP 404`**; Playwright E2E (`e2e/lostlink.spec.ts`) **`18` active passed, `2` skipped (`6.8s`)**; interactive Playwright keyboard/a11y QA passed across `Tabs`, `PasswordInput`, `OtpInput`, `SearchInput`, `DataTable`, `Toast`, `Modal`, `Drawer`, `BottomSheet`, `ConfirmDialog`, and `CommandMenu`; 10 viewport × theme checks (`1440×900`, `1280×800`, `768×1024`, `390×844`, `360×800` × Light & Dark) passed with `0` console errors, `0` page errors, and `0` horizontal overflow.
- **Security Findings:** None introduced; strict server-side `notFound()` prevents exposing `/dev/design-system` in production or `VERCEL_ENV=production`; zero unsafe HTML injection or third-party CSS runtime deps (strict CSP preserved).
- **Completion Status:** `READY_FOR_REVIEW`
- **Commit Hash:** Recorded on `origin/final/03-design-system-shell` (see push output)
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/new/final/03-design-system-shell
- **Remaining Blockers:** Manual PR creation/merge (`gh` CLI unavailable); downstream route migrations onto these primitives continue in Phases 04–12.
- **Rollback Instructions:** Close PR before merge or `git revert -m 1 <merge-sha>` (strictly frontend UI/tokens/dev-only route; zero database migrations or API contract removals).

---

### Phase 04 — Public Experience Redesign, Split-Screen Auth & 5-Step Student Onboarding (`final/04-public-auth-onboarding`)
- **Phase ID:** `Phase 04`
- **Branch Name:** `final/04-public-auth-onboarding`
- **Objective:** Completely refine the public-facing LostLink experience (`/`, `/how-it-works`, `/about`, `/help`, `/faq`, `/contact`, `/privacy`, `/terms`, `/offline`, `/colleges`) onto LostLink 3.0 Warm Forest/Lime/Cream editorial craft and rebuild student authentication, password recovery, and onboarding into a genuine 5-step journey (`1. Verify method` → `2. Email OTP` → `3. Student profile` → `4. Membership outcome` → `5. Redirect to intended workflow`) backed by real APIs and zero raw database errors.
- **Dependencies:** Phase 03 (`final/03-design-system-shell`, `ebd0ab1`) + merged `origin/main` (`a202c4e`, PRs #6–#8).
- **Implementation Requirements:** Add open-redirect-safe `src/lib/navigation/safeRedirect.ts`; create dedicated `/how-it-works` route + wire into `Navbar`, `Footer`, `robots.ts`, `sitemap.ts`; refine `/` above-the-fold composition & semantic contrast; redesign `/about`, `/help`, `/faq` (category `Tabs` + WAI-ARIA disclosures), `/contact` (and fix broken `/api/support/contact` `topic`/`ticketId` contract), `/privacy`, `/terms`, `/offline`, `/colleges` `SingleUniversityNotice`; add `RegistrationStepBar.tsx`; extend `AuthSplitShell.tsx` & exclude `/onboarding` from workspace nav/bottom bar; fix `/auth/forgot-password` `name@iilm.edu` placeholder & enable `showStrength` on `/auth/reset-password`; wire `intent`/`from`/`next` through `middleware.ts`, `StudentLoginForm.tsx`, `/register`, `/auth/verify-college`, and `/onboarding/student`; repair `POST /api/auth/login` redirects and `GET`/`POST /api/onboarding/student` so `PENDING` manual-review students complete Step 3 and reach Step 4 Membership Outcome without promoting membership or unlocking campus reports; remove hardcoded `'B.Tech Computer Science'` fake defaults; add non-verified membership guard on `/dashboard`; add `src/tests/phase04-public-auth-onboarding.test.ts` and expand `e2e/lostlink.spec.ts`.
- **Acceptance Criteria:** Before-and-after screenshots captured and critiqued across Light/Dark desktop, tablet, and mobile; `typecheck`, `lint`, all 34 Vitest suites, `next build`, production Playwright E2E, sandbox 5-step Playwright E2E, and verified `?intent=lost` → `/report/lost` redirect flow pass with `0` console/page errors and `0` horizontal overflow.
- **Test Results:** Freshly executed `2026-12-26`: `npm run typecheck` PASS (`0` errors); `npm run lint` PASS (`0` errors, `0` warnings in modified/added files); Vitest on CI-seeded PostgreSQL 16 (`lostlink_ci_p4`) **`34/34` suites, `366/366` tests passed (`9.45s`)**; `npm run build` PASS (`102 kB` shared First Load JS, `40.8 kB` middleware); production `next start` Playwright E2E **`18` active passed (`9.5s`)** (`sandbox-status.enabled: false`); sandbox `next dev` 5-step registration/OTP/onboarding/contact Playwright E2E **`2/2` passed (`26.2s`, desktop `1440×900` & mobile `390×844`)**; verified University Email `?intent=lost` → `/report/lost` end-to-end flow PASS; 65 route × viewport × Light/Dark audits (`1440×900`, `768×1024`, `390×844`) PASS (`0` console errors, `0` page errors, `0` horizontal overflow).
- **Security Findings:** Prevents open redirects across `intent`/`from`/`next` (`safeRedirect.ts`); guarantees `PENDING` manual-review students saving Step 3 profile stay strictly `MembershipStatus.PENDING` and receive `403` on `/api/items`; blocks `REJECTED`/`SUSPENDED` mutations on `POST /api/onboarding/student` with `403`; clears unverified sessions cleanly on `"Change email"`.
- **Completion Status:** `READY_FOR_REVIEW`
- **Commit Hash:** `99d5c90`
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/new/final/04-public-auth-onboarding
- **Remaining Blockers:** Manual PR creation/merge (`gh` CLI unavailable); external IILM IT written confirmation of official student email domain(s), Resend DNS (`mail.lostlink.cv`), and Vercel canonical host (`B-8`) remain operator actions (`OPERATOR_ACTIONS.md`).
- **Rollback Instructions:** Close PR before merge or `git revert -m 1 <merge-sha>` (zero destructive database migrations; additive UI, redirect, and onboarding API improvements).

---

### Phase 05 — Student Marketplace Experience, 5-Step Reporting, Storage Hardening & Profile/Settings (`final/05-student-marketplace-experience`)
- **Phase ID:** `Phase 05`
- **Branch Name:** `final/05-student-marketplace-experience`
- **Objective:** Transform `/dashboard`, `/campus/[slug]/dashboard`, `/discover`, `/items/[id]`, `/report/lost`, `/report/found`, `/profile`, and `/settings` into a premium marketplace-style campus experience with full server-side search/filter/sort/pagination, genuine 5-step reporting with full field persistence (`A-10`), live `CampusLocation` selection (`B-10`), owner editing/custody/closing/archiving, moderation flagging (`B-9`), persisted profile/password/notification/account controls (`M-12`, `L-2`), removal of 14 tracked public student-upload JPEGs, and remediation of critical storage/upload security findings (`C-1`, `M-5`, `L-3`).
- **Dependencies:** Phase 04 (`final/04-public-auth-onboarding`, `99d5c90`).
- **Implementation Requirements:** Remove 14 tracked student uploads from `public/items/2026-11-01` & `public/uploads/2026-11-01`; remove `ItemImage` fallback in `/api/uploads/private` (`C-1`); add `verifyAndActivateStoredFile` + `POST /api/uploads/confirm` (`M-5`); persist `secondaryColor`, `locationId`, `locationSpecifics`, `timeIncident`, `officeLocationNotes`, `finderQuestions`, and structured `privateEvidence` without leaking private evidence in listing APIs (`A-10`); implement server-side sort (`newest`, `oldest`, `date_occurred`, `relevance`), inclusive `dateTo`, `depositedWithOffice`, `locationId`, and `pagination.total` (`B-9`); add `POST /api/items/[id]/flag`, `POST /api/users/me/password`, and `M-12` re-authenticated `DELETE /api/users/me` with `StoredFile` cleanup; unify `/dashboard` & `/campus/[slug]/dashboard` via `StudentWorkspace.tsx` (`A-19`); build 5-step `MultiStepReportForm`, upgraded `ItemCard`, `/discover`, `/items/[id]` gallery + Edit Drawer + `ClaimForm` `finderQuestions`, and tabbed `/profile` + `/settings`.
- **Acceptance Criteria:** `0` tracked files under `public/uploads` or `public/items`; `C-1`, `M-5`, `L-3`, `A-10`, `B-9`, `M-12`, and zero-private-leakage automated tests pass; `typecheck`, `lint`, all 35 Vitest suites, `next build`, Playwright desktop & mobile authenticated marketplace E2E, `impeccable detect`, and 5-viewport Light/Dark visual inspections pass.
- **Test Results:** Freshly executed `2026-12-26`: `npm run typecheck` PASS (`0` errors); `npm run lint` PASS (`0` errors, `0` warnings in Phase 05 files); `npm run build` PASS (`102 kB` shared First Load JS); Vitest on isolated PostgreSQL 16 (`lostlink_p05_vitest`) **`35/35` suites, `373/373` tests passed (`8.37s`)** (including new 7-test `src/tests/phase05-student-marketplace.test.ts` and updated `production-hardening.test.ts` `M-12` checks); Playwright E2E on isolated IILM production `next start` **`20` active tests passed, `2` sandbox-only skipped (`15.3s`)** across `desktop-chromium` and `mobile-chromium`; `impeccable detect` on 11 Phase 05 TSX files (`0` findings); 70-check Light & Dark multi-viewport audit (`7` routes × `5` viewports × `2` themes) PASS (`0` overflows, `0` page errors) plus 16 rendered PNG screenshots visually inspected and 3 Dark-mode CTA / mobile polish refinements verified.
- **Security Findings:** Closes **`C-1`** (CRITICAL — cross-user private evidence exfiltration), **`M-5`** (MEDIUM — presigned upload magic-byte & size verification), **`M-12`** (MEDIUM — re-authenticated account deletion & `StoredFile` cleanup), **`L-3`** (item `RETURNED_TO_OWNER` student creation/update block), and **`L-2`** (`/profile` password change UI honoring `?passwordChangeRequired=1`).
- **Completion Status:** `READY_FOR_REVIEW`
- **Commit Hash:** Recorded on `origin/final/05-student-marketplace-experience` (see push output)
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/new/final/05-student-marketplace-experience
- **Remaining Blockers:** Manual PR creation/merge (`gh` CLI unavailable); historical git-commit purge of previously committed `public/uploads` assets (if any contained real media) requires explicit operator authorization on protected `main` (`OPERATOR_ACTIONS.md`).
- **Rollback Instructions:** Close PR before merge or `git revert -m 1 <merge-sha>` (zero destructive database schema migrations).

---

### Phase 06 — Core Recovery Workflow: Explainable Matching, Transactional Claims, Private Proof, Disputes & Verified Handover (`final/06-core-recovery-workflow`)
- **Phase ID:** `Phase 06`
- **Branch Name:** `final/06-core-recovery-workflow`
- **Objective:** Complete and harden the end-to-end LostLink recovery lifecycle (`Lost → Found → Deterministic Match → Claim → Evidence Request → Supplemental Private Proof → Approval → Single-Use Handover OTP → Returned`), eliminating `A-1`, `A-2`, `A-3`, `A-6`, `B-9` (matching contracts), `B-10` (claim lifecycle controls), `B-11` (legacy `engine.test.ts`), `A-15` (dead `src/lib/matching/engine.ts`), `H-5` (app-layer claim/handover concurrency & persistent 5-attempt lockout), `M-11` (encrypted `Claim.handoverCode` & safe field projection), `L-4` (`decryptEvidence` tampered GCM fail-closed & handover RL), and `L-3` (platform-admin claim status enum validation).
- **Dependencies:** Phase 05 (`final/05-student-marketplace-experience`, `cc2f53e`) + merged `origin/main` (`65d6f23`, PR #9).
- **Implementation Requirements:** Add additive forward migration `20261226120000_phase06_handover_attempt_lockout` (`HandoverChallenge.attempts`, `maxAttempts`); harden `src/lib/crypto/evidenceEncryption.ts` (`L-4`, `M-11`); enforce incompatible-category and `>48h` premature-found rejection + `secondaryColor` scoring + `DISMISSED`/`CLAIMED`/`RESOLVED` preservation in `matchEngine.ts` & `hybrid/queue.ts`; add `POST /api/matches/[id]/restore` and `?includeDismissed=true`; delete dead `src/lib/matching/engine.ts` and rewrite `engine.test.ts` against `matchEngine.ts`; fix `A-6` (`error: null`); unify all 11 student, college-admin, and platform-admin claim & handover routes onto row-locked `claim.service.ts` + `handover.service.ts` with committed 5-attempt OTP lockout, dispute admin-only resolution, automatic linked lost-item `RESOLVED` & competing claim rejection; redesign `/matches`, `/claims`, `/claims/[id]`, `MatchComparison`, `MatchScore`, `ClaimStatusTimeline`, and `HandoverModal` onto LostLink 3.0 tokens with zero nested interactive controls.
- **Acceptance Criteria:** Forward migration deploys cleanly; `typecheck`, `lint` (`0` warnings in Phase 06 files), `next build`, `npm run test:unit`, all 36 Vitest suites (`381/381` tests including new 7-scenario multi-account `phase06-core-recovery-workflow.test.ts`), Playwright multi-account Desktop & Mobile E2E (`22/22` active tests), `impeccable detect`, and 30-check 5-viewport Light & Dark visual inspections pass.
- **Test Results:** Freshly executed `2026-12-26` on `final/06-core-recovery-workflow`: `prisma:validate` & `prisma migrate deploy` (`5/5` migrations) PASS; `typecheck` PASS (`0` errors); `lint` PASS (`0` errors, `0` warnings in Phase 06 files); `next build` PASS (`102 kB` shared First Load JS); `npm run test:unit` PASS (`5/5` suites, `28/28` tests); `npm test` PASS (**`36/36` Vitest suites, `381/381` tests**); Playwright E2E PASS (**`22/22` active passed, `2` sandbox-skipped** across Desktop Chrome `1440×900` & Mobile Chrome `390×844` including full multi-account Lost → Found → Match → Claim → Evidence → Approval → Handover OTP → Returned lifecycle); 30-check 5-viewport Light & Dark audit PASS (`0` horizontal overflows, `0` nested `a button`, `0` page errors) + 14 Light & Dark screenshots inspected via `read_file` with 3 visual polish fixes verified.
- **Security Findings:** Closes **`H-5`** (app-layer row-locked state machine + persistent 5-attempt OTP lockout), **`M-11`** (AES-256-GCM encrypted `Claim.handoverCode` at rest + projected safe responses), **`L-4`** (`decryptEvidence` tampered-tag fail-closed + handover rate limiting), **`L-3`** (`GET /api/platform-admin/claims` enum validation), and enforces private evidence authorization (`403` for unauthorized students/rivals) and dispute admin-only resolution.
- **Completion Status:** `READY_FOR_REVIEW`
- **Commit Hash:** `a49dc7a`
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/new/final/06-core-recovery-workflow
- **Remaining Blockers:** Manual PR creation/merge (`gh` CLI unavailable); operator must apply additive migration `20261226120000_phase06_handover_attempt_lockout` to production Supabase during controlled release.
- **Rollback Instructions:** Close PR before merge or `git revert -m 1 <merge-sha>`; migration `20261226120000` is strictly additive (`ADD COLUMN IF NOT EXISTS`) with default values and zero destructive DDL.

---

### Phase 07 — Messaging, Moderation & Notification Workflows (`final/07-messaging-notifications`)
- **Phase ID:** `Phase 07`
- **Branch Name:** `final/07-messaging-notifications`
- **Objective:** Redesign `/messages` into a modern consumer chat workspace with reverse-chronological cursor pagination (`A-18`), authorized communication (`M-4`), genuine Sending/Sent/Read/Not delivered states + idempotent retry, deep links (`?conversationId=`), asymmetric blocking, per-message moderation reporting (`H-6`, `A-7`), conversation-scoped private image attachments, and mobile keyboard safety — and complete all 6 privacy-safe notification workflows (Potential matches, New messages, Claims, Evidence requests, Handover updates, Membership updates) with persistent preferences, real transactional email & optional zero-dependency RFC 8291/8292 Web Push dispatch (`B-10`, `L-4`), cross-tenant isolation, and live global badge sync.
- **Dependencies:** Phase 06 (`final/06-core-recovery-workflow`, `a49dc7a`).
- **Implementation Requirements:** Add additive forward migration `20261226180000_phase07_messaging_attachments_notifications` (`Message` `clientMessageId`/attachment columns + partial unique deduplication index, `StoredFile.conversationId`/`messageId`, `Notification.collegeId`, `NotificationPreference.emailMembership`/`pushEnabled`, zero new tables preserving 35-table RLS parity); authorize conversation-bound `PRIVATE_EVIDENCE` attachments in `/api/uploads/{presign,private,route}`; build `src/lib/notifications/webPush.ts` (zero-dependency RFC 8291/8292 Web Push), `src/server/services/notification.service.ts` (all 6 workflow families, unread chat coalescing, privacy sanitization, post-commit preference-gated email/push dispatch), and `src/server/services/messaging.service.ts`; harden `GET/POST /api/conversations`, `/api/conversations/[id]{,/messages,/read}`, `/api/messages/[id]/report`, `GET /api/admin/messages/reports` (`H-6`), `GET /api/college-admin/overview` (`A-7`), `/api/notifications*`, and `/api/notifications/push` (`L-4`); redesign `/messages` & `/notifications` onto LostLink 3.0 tokens, wire `/items/[id]` & `/claims/[id]` deep links, sync `/profile` `emailMembership`, and coordinate `Navbar` & `MobileBottomNav` unread counts and mobile active-chat keyboard ergonomics.
- **Acceptance Criteria:** All 6 forward migrations deploy cleanly; `typecheck`, `lint` (`0` warnings in Phase 07 files), `next build`, `npm run test:unit`, all 37 Vitest suites (`386/386` tests including new 5-scenario `phase07-messaging-notifications.test.ts`), Desktop & Mobile Playwright E2E (`24/24` active tests), `impeccable detect`, and 30-check 5-viewport Light & Dark visual audit + real screenshot inspection pass.
- **Test Results:** Freshly executed `2026-12-26` on `final/07-messaging-notifications`: `prisma:validate`, `prisma migrate deploy`, & `prisma migrate status` PASS (`6/6` migrations); `typecheck` PASS (`0` errors); `lint` PASS (`0` errors, `0` warnings across all Phase 07 files); `NODE_ENV=production npm run build` PASS (`102 kB` shared First Load JS, `40.8 kB` middleware); `npm run test:unit` PASS (`5/5` suites, `28/28` tests); `npm test` (isolated PostgreSQL 16) PASS (**`37/37` Vitest suites, `386/386` tests**, `0` failed, `0` skipped); Playwright E2E on production `next start` PASS (**`24/24` active passed, `2` sandbox-skipped** across Desktop `1440×900` & Mobile `390×844`, plus `2/2` Phase 07 regression re-run after `selectedConvIdRef` optimization); `impeccable detect` (`0` static findings across 7 TSX files; `0` live contrast/a11y violations); 30-check 5-viewport Light & Dark audit PASS + 10 desktop/mobile screenshots inspected via `read_file`.
- **Security Findings:** Closes **`H-6`** (HIGH — cross-tenant reported-message leak in `GET /api/admin/messages/reports`), **`M-4`** (MEDIUM — DM `itemId` owner verification & unlinked student DM block; completes messaging/upload/suspension checks), and **`L-4`** (notification raw `initialMessage` leak & Web Push rate limiting / 10-device cap / `409` anti-hijack); enforces strict conversation-scoped authorization for private chat image attachments and zero leak of chat text, private proof answers, or 6-digit handover OTPs in notifications, emails, or Web Push payloads.
- **Completion Status:** `READY_FOR_REVIEW`
- **Commit Hash:** `f343c40`
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/new/final/07-messaging-notifications
- **Remaining Blockers:** Manual PR creation/merge (`gh` CLI unavailable); operator must apply additive migration `20261226180000_phase07_messaging_attachments_notifications` to production Supabase and configure live Resend DNS (`mail.lostlink.cv`) + optional VAPID keys (`OPERATOR_ACTIONS.md`).
- **Rollback Instructions:** Close PR before merge or `git revert -m 1 <merge-sha>`; migration `20261226180000` is strictly additive (`ADD COLUMN IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`) with default values and zero destructive DDL.

---

### Phase 08 — University & Platform Administration Portals, Membership-Scoped RBAC & Sudo Security (`final/08-admin-portals`)
- **Phase ID:** `Phase 08`
- **Branch Name:** `final/08-admin-portals`
- **Objective:** Build complete, separate professional administration experiences for IILM University (`/college-admin` with tailored `CAMPUS_SECURITY` custody desk mode) and LostLink Platform Governance (`/platform-admin`), close global-vs-membership role authorization inconsistencies (**`C-2`** CRITICAL, **`M-1`** MEDIUM, **`A-4`** CRITICAL), add step-up Sudo Mode reauthentication + mandatory admin MFA parity, enforce `http(s)` URL hygiene (**`M-6`**), enforce `maintenanceMode` (**`L-2`**), repair broken admin widgets & enum validation (**`A-8`**, **`A-9`**, **`L-3`**), complete full campus/location CRUD (**`A-16`**), and safely prune dead duplicate `/api/admin/*` routes (**`A-15`**).
- **Dependencies:** Phase 07 (`final/07-messaging-notifications`, `f343c40`).
- **Implementation Requirements:** Add additive forward migration `20261226210000_phase08_membership_scoped_roles` (`CollegeMembership.role UserRole?` + composite `[collegeId, role]` index, zero new tables preserving 35-table Supabase RLS parity); implement 3-tier membership-scoped tenant authorization in `session.ts` & `tenant.ts` (`Tier 1` Custody Staff, `Tier 2` Moderator+Admin, `Tier 3` Strict Executive `COLLEGE_ADMIN` only); build 15-minute signed step-up Sudo Mode (`src/lib/auth/reauth.ts`, `GET/POST /api/auth/reauthenticate`, `AdminReauthModal.tsx`); add `src/lib/validation/url.ts` (`M-6`) & `src/lib/config/platformSettings.ts` (`L-2`, `A-9`); isolate student OTP & Google OAuth from any membership-scoped staff role; upgrade/add all `/api/college-admin/*` & `/api/platform-admin/*` routes (campuses/locations full CRUD, candidate domains, unified moderation, claim `REQUEST_EVIDENCE` & custody redaction, staff invitations `GET/DELETE`, overview analytics breakdowns) and remove 4 dead duplicate legacy `/api/admin/{claims,memberships,reports,stats}` routes + `analytics.client.ts`; suppress student `Navbar`/`Footer`/`MobileBottomNav` on `/college-admin` & `/platform-admin`; build dedicated `CollegeAdminShell`, `CollegeAdminSections`, `PlatformAdminShell`, and redesign `/college-admin`, `/platform-admin`, `AdminSidebar`, and all 14 `src/components/platform-admin/*.tsx` sections onto LostLink 3.0 Warm Forest/Lime/Cream/Dark tokens (`0` purple classes, `>= 12px` typography, `0` admin React Hook lint warnings).
- **Acceptance Criteria:** All 7 migrations deploy cleanly with zero drift; `typecheck`, `lint` (`0` errors, `0` warnings across all admin files), `npm run test:unit`, full `npm test` (`38/38` Vitest suites, `396/396` tests including new 10-scenario `phase08-admin-portals.test.ts`), `NODE_ENV=production npm run build`, Desktop & Mobile Playwright E2E (`26/26` active tests), `impeccable detect` (`0` findings across all 22 admin TSX files), and 30-check 5-viewport Light & Dark visual audit + real screenshot inspection across all 3 admin roles pass.
- **Test Results:** Freshly executed `2026-12-26` on `final/08-admin-portals`: `prisma:validate`, `prisma migrate deploy`, & `prisma migrate status` PASS (`7/7` migrations on `lostlink_p08_test` and `lostlink_p08_e2e`); `typecheck` PASS (`0` errors); `lint` PASS (`0` errors, `0` warnings across all admin files — all 9 legacy admin warnings resolved); `npm run test:unit` PASS (`5/5` suites, `28/28` tests); `npm test` PASS (**`38/38` Vitest suites, `396/396` tests**, `0` failed, `0` skipped, including 10/10 in `phase08-admin-portals.test.ts`); `NODE_ENV=production npm run build` PASS (`102 kB` shared First Load JS, `40.8 kB` middleware); Playwright E2E on production `next start` PASS (**`26/26` active passed, `2` sandbox-skipped** across Desktop `1440×900` & Mobile `390×844` including dedicated `/college-admin` & `/platform-admin` journeys); `impeccable detect` PASS (`0` findings across all 22 admin `.tsx` files); 30-check 5-viewport Light & Dark visual audit (`1440×900`, `1280×800`, `768×1024`, `390×844`, `360×800` × Light & Dark × `COLLEGE_ADMIN`, `CAMPUS_SECURITY`, `PLATFORM_ADMIN`) PASS (`30/30`, `0` horizontal overflow, `0` `403`s, `0` `5xx`s, `0` student nav leaks) + 18 rendered PNGs inspected via `read_file` with 2 mobile header polish fixes verified.
- **Security Findings:** Closes **`C-2`** (CRITICAL — full per-membership `CollegeMembership.role` scoping, eliminating cross-tenant privilege leakage), **`M-1`** (MEDIUM — strict `COLLEGE_ADMIN` vs `COLLEGE_MODERATOR` separation including legacy `/api/admin/memberships/[id]`), **`M-6`** (MEDIUM — `http(s)` URL validation rejecting `javascript:`/`data:` XSS vectors), **`L-2`** (`maintenanceMode` `503` enforcement on student writes), and **`L-3`** (strict enum & pagination validation on admin endpoints). **Zero Critical or High security findings remain open across the entire application!**
- **Completion Status:** `READY_FOR_REVIEW`
- **Commit Hash:** `d231383`
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/new/final/08-admin-portals
- **Remaining Blockers:** Manual PR creation/merge (`gh` CLI unavailable); operator must apply additive migration `20261226210000_phase08_membership_scoped_roles` to production Supabase, bootstrap & enroll admin TOTP MFA, and complete external IILM/Resend/Vercel actions (`OPERATOR_ACTIONS.md`).
- **Rollback Instructions:** Close PR before merge or `git revert -m 1 <merge-sha>`; migration `20261226210000` is strictly additive (`ADD COLUMN IF NOT EXISTS "role" "UserRole"`, index, and single-college backfill) with zero destructive DDL.

---

### Phase 09 — Cross-Device Sync, Mobile Ergonomics, PWA & Offline Hardening (`final/09-mobile-pwa-offline`)
- **Phase ID:** `Phase 09`
- **Branch Name:** `final/09-mobile-pwa-offline`
- **Objective:** Deliver a consistent, native-feeling responsive Progressive Web App across Android, iOS, tablets, and desktop browsers (`320px` through `1920px`) backed by a single authoritative PostgreSQL backend; verify cross-device synchronization across all 12 required entity domains; implement privacy-safe in-memory caching, in-flight request deduplication, cross-tab/focus/reconnect invalidation, and strict logout/account-switch sensitive-state purging; close **`A-11`** (broken offline fallback & unsafe Service Worker `skipWaiting()`), **`A-14`** (`1,126+` lines of mock demo data bundled into production client JS), and the final 2 repo-wide ESLint warnings (**`A-19`** -> `0` warnings repo-wide).
- **Dependencies:** Phase 08 (`final/08-admin-portals`, `d231383`).
- **Implementation Requirements:** Build `src/lib/sync/clientSync.ts` (user-scoped RAM cache, in-flight GET deduplication using non-rejecting `then(clear, clear)`, `BroadcastChannel('lostlink_sync_v3')` cross-tab sync, and `purgeAllClientUserState` clearing memory, `sessionStorage`, drafts, demo keys, and SW cache while preserving `lostlink_theme`) and `src/hooks/useCampusSync.ts` (tag invalidation, focus/visibility/reconnect refresh, bounded silent visibility-aware polling); wire deduplication, invalidation, and silent background sync across `AuthContext`, `items/matches/claims/messages/notifications.client.ts`, `StudentWorkspace`, `/discover`, `/items/[id]`, `/matches`, `/claims`, `/claims/[id]`, `/notifications`, and `/profile`; clear both `lostlink_session` and `lostlink_sudo` cookies on `POST /api/auth/logout` with `Cache-Control: no-store`; eliminate all production bundling of `src/data/mockData.ts`, `src/data/colleges.ts`, and `RoleSwitcher` (`A-14`); create zero-dependency self-contained `public/offline.html` (inline LostLink 3.0 Light/Dark CSS + online auto-recovery), harden `public/sw.js` (`lostlink-static-v3`, remove unconditional `self.skipWaiting()` from `install`, bypass `/api/`, `/_next/`, `RSC`/`_rsc`, sanitize static cache on `CLEAR_USER_CACHE`, focus open windows on `notificationclick`), upgrade `src/app/manifest.ts` (`prefer_related_applications: false`, 5 icons, 4 shortcuts), sync `<meta name="theme-color">` dynamically in `ThemeContext.tsx`, and redesign `PwaManager.tsx` onto LostLink 3.0 tokens with form-safe SW updates, live offline/reconnect banners, and auth/form route suppression for the iOS/Android home-screen prompt; add honest iOS Safari home-screen Web Push guidance on `/notifications` & `/profile`; upgrade shared inputs (`Input`, `Textarea`, `Select`, `SearchInput`, `PasswordInput`) to `text-[16px] sm:text-[15px]` (preventing iOS Safari auto-zoom), tune `OtpInput` & `Navbar` for `320px` and `768px` tablet spacing, upgrade `Modal`/`Drawer`/`BottomSheet`/`AdminShell` to `dvh` + safe-area insets + `>=44px` close/action targets, add offline retry guard in `PhotoUploader.tsx`, and clear the final 2 ESLint hook warnings in `/colleges` & `RequestCollegeModal`.
- **Acceptance Criteria:** `prisma:validate`, `typecheck`, `lint` (`0` errors, **`0` warnings repo-wide**), `npm run test:unit`, full `npm test` (`39/39` Vitest suites, `401/401` tests including 12-domain two-device synchronization in `src/tests/phase09-mobile-pwa-sync.test.ts`), `NODE_ENV=production npm run build` with `0` mock data hits in `.next/static/chunks/`, Playwright Chromium Desktop (`1440×900`) & Mobile Pixel 7 (`390×844`) E2E (`28/28` active tests), WebKit 27.2 (`iPhone 14` / `iPad` / `Desktop Safari`) verification (`10/10` suites, `0` overflow), `impeccable detect` (`0` unpinned findings on `public/offline.html` and `/offline`), and real rendered screenshot inspection across `320px`–`1920px` Light & Dark pass.
- **Test Results:** Freshly executed `2026-12-26` on `final/09-mobile-pwa-offline`: `prisma:validate` PASS; `typecheck` PASS (`0` errors); `lint` PASS (**`0` errors, `0` warnings repo-wide** — `A-19` closed 100%); `npm run test:unit` PASS (`5/5` suites, `28/28` tests); `npm test` (disposable PostgreSQL 16) PASS (**`39/39` Vitest suites, `401/401` tests**, `0` failed, `0` skipped, including `5/5` in `phase09-mobile-pwa-sync.test.ts`); `NODE_ENV=production npm run build` PASS (`102 kB` shared First Load JS, `/` `112 kB`, `0` mock fixtures in `.next/static/chunks/`); Playwright Chromium E2E PASS (**`28/28` active passed**, `2` sandbox-skipped, `0` failed, `0` `pageerror`s, plus `6/6` targeted re-run after `768px` polish); WebKit 27.2 (`iPhone 14` `390×844`, `iPad` `768×1024`, `Desktop Safari` `1440×900`) + Chromium multi-viewport audit PASS (**`10/10` suites**, `16px` iOS input font verified, iOS Safari Home Screen push tip verified, `0` horizontal overflow from `320px` to `1920px`); `impeccable detect` PASS (`0` unpinned findings on `public/offline.html` & `/offline`); 16 real PNG screenshots inspected via `read_file` with 3 visual/UX defects caught & fixed (iOS Safari `PwaManager` `/login` overlap, `768px` tablet `Navbar` spacing, and `768px` `/discover` segmented status bar clipping).
- **Security Findings:** Service Worker strictly never caches `/api/*`, `/_next/*`, `RSC`/`_rsc` payloads, or authenticated HTML; logout revokes DB session, expires both `lostlink_session` and `lostlink_sudo` cookies (`Cache-Control: no-store`), purges RAM cache, `sessionStorage`, report drafts, and SW non-allowlist caches, and broadcasts `AUTH_LOGOUT` across sibling tabs; user-scope switching evicts prior user RAM cache and drafts immediately; zero mock user/college fixtures ship in production client JS (`A-14`).
- **Completion Status:** `READY_FOR_REVIEW`
- **Commit Hash:** Branch HEAD (`final/09-mobile-pwa-offline`)
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/new/final/09-mobile-pwa-offline
- **Remaining Blockers:** Manual PR creation/merge (`gh` CLI unavailable); live physical iPhone Safari & Android Chrome campus-pilot testing awaits live Vercel deployment & operator release (`OPERATOR_ACTIONS.md`).
- **Rollback Instructions:** Close PR before merge or `git revert -m 1 <merge-sha>`; no database schema migrations were added in Phase 09, and bumping `CACHE_VERSION` in `public/sw.js` cleanly replaces cached static icons/`offline.html`.

---

### Legacy Phase Mapping Note (Phases 06–12 Consolidated into Phases 05–09 Above)
- Original granular Phase 06 (Unified Dashboard) & Phase 07 (Report/Discover) were completed in `final/05-student-marketplace-experience` (`cc2f53e`).
- Original granular Phase 08 (Matching Engine) & Phase 09 (Atomic Claims & Handover) were completed together in `final/06-core-recovery-workflow` (`a49dc7a`).
- Original granular Phase 10 (Messaging, Moderation & Notifications) was completed in `final/07-messaging-notifications` (`f343c40`).
- Original granular Phase 11 (Admin Portals, Membership-Scoped RBAC & Campus CRUD) was completed in `final/08-admin-portals` (`d231383`).
- Original granular Phase 12 (Mobile, Tablet & Offline PWA Hardening) was completed in `final/09-mobile-pwa-offline`.
- Remaining upcoming phase: Final Security, Release QA & Launch Readiness (`final/10-security-qa-launch`).

---

### Phase 06 — Unified Student Dashboard
- **Phase ID:** `Phase 06`
- **Branch Name:** `final/06-student-dashboard`
- **Objective:** Consolidate divergent `/dashboard` and `/campus/[slug]/dashboard` (`A-19`) into one cohesive LostLink 3.0 responsive student dashboard with real incoming Found claims, Found-item matches, unread messages, notifications, and empty states.
- **Dependencies:** Phase 05 merged.
- **Implementation Requirements:** Remove duplicate sub-nav; fix incoming Found claims & matches queries; resolve dashboard hook lint warnings (`A-19`); remove remaining `src/data/*` imports (`A-14`).
- **Acceptance Criteria:** Authenticated student dashboard renders real DB data across desktop/tablet/mobile with 0 lint warnings and 0 fabricated stats.
- **Test Results:** Pending execution.
- **Security Findings:** Strict tenant & active-membership scoping on all dashboard widgets.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 05 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 07 — Lost/Found Reporting, Uploads, Discovery & Item Details
- **Phase ID:** `Phase 07`
- **Branch Name:** `final/07-report-discover`
- **Objective:** Close **`C-1`** (forged `ItemImage.objectKey` private evidence exfiltration) and **`M-5`** (presigned upload verification), repair **`A-10`** (persist all 4 stripped report fields + `CampusLocation` picker `B-10`), scope `localStorage` drafts by `userId`, fix `/discover` & `/items/[id]` contracts (`B-9`), block students setting `RETURNED_TO_OWNER` (`L-3`), block archiving `CLAIM_PENDING` items, and add owner Edit/Custody/Resolve UI.
- **Dependencies:** Phase 06 merged.
- **Implementation Requirements:** Remove `ItemImage` fallback in `/api/uploads/private`; validate `StoredFile` ownership in `item.service.ts`; server-side sort/pagination & `POTENTIAL_MATCH` fix on `/discover`; route listing flags to moderation; LostLink 3.0 UI redesign.
- **Acceptance Criteria:** `C-1` exploit test fails closed (`403`/`404`); full reporting & discovery Vitest + Playwright + visual checks pass.
- **Test Results:** Pending execution.
- **Security Findings:** Closes `C-1`, `M-4` (uploads/items), `M-5`, `L-3` (custody status).
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 06 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 08 — Deterministic Matching Engine & `/matches` UI Repair
- **Phase ID:** `Phase 08`
- **Branch Name:** `final/08-matching-engine`
- **Objective:** Eliminate **`A-1`** (`/matches` `breakdown.timePlausibility` crash & confidence filter mismatch), **`A-6`** (`retryFailed` `errorMessage` crash), and **`B-9`** (`PATCH /api/matches/[id]` `405` & `matchesFound` vs `matchesCreated`), add match restore/dismissed view, remove dead `src/lib/matching/engine.ts` + `engine.test.ts` (`A-15`, `B-11`), and redesign `/matches` in LostLink 3.0.
- **Dependencies:** Phase 07 merged.
- **Implementation Requirements:** Align UI to `matchEngine.ts` breakdown (`chronology`, `description`) and `strong`/`possible`/`low` enums; implement dismiss/restore endpoints cleanly; enforce hard caps on category mismatch and impossible chronology.
- **Acceptance Criteria:** Zero runtime errors on `/matches`; new matching unit/API/UI tests + visual inspection pass.
- **Test Results:** Pending execution.
- **Security Findings:** Enforces tenant scoping and includes `CAMPUS_SECURITY` where authorized.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 07 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 09 — Atomic Claims & Verified Handover System
- **Phase ID:** `Phase 09`
- **Branch Name:** `final/09-claims-handover`
- **Objective:** Fix **`A-2`** (`GET /api/college-admin/claims/[id]` 500 crash), **`A-3`** (`HandoverModal` `data.handover.exchangeOtp` mismatch), **`H-5`** (row-locked transactional claim/handover state machine, partial unique indexes, persistent `HandoverChallenge` attempt lockout), **`M-11`** (encrypt/project `Claim.handoverCode`), wire `finderQuestions` in `ClaimForm` (`A-10`), and wire cancel/dispute/evidence/request-evidence/regenerate controls in `/claims/[id]` (`B-10`).
- **Dependencies:** Phase 08 merged.
- **Implementation Requirements:** Forward Prisma migration for partial unique indexes & `HandoverChallenge` attempt counters; unified transactional claim/handover service; LostLink 3.0 `/claims` & `/claims/[id]` UI.
- **Acceptance Criteria:** Concurrent approval & OTP brute-force race tests pass; full claim-to-handover Vitest & Playwright flow passes.
- **Test Results:** Pending execution.
- **Security Findings:** Closes `H-5`, `M-4` (claims), `M-11`, `L-4` (handover RL).
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 08 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>` + forward rollback SQL if schema changed.

---

### Phase 10 — Complete Authorized Application Security Audit & Remediation (`final/10-security-audit`)
- **Phase ID:** `Phase 10`
- **Branch Name:** `final/10-security-audit`
- **Objective:** Conduct a complete 27-domain defensive application security audit against current code and `SECURITY_FINDINGS.md`, remediate all remaining security and defense-in-depth gaps (`S10-01`–`S10-05`, `L-4`, `L-5`, `A-5`), verify storage access controls, database access paths, 35-table PostgreSQL RLS enforcement, and data retention/export/deletion, add comprehensive automated regression tests (`src/tests/phase10-security-audit.test.ts`), and deliver a documented security report (`docs/upgrade/PHASE10_SECURITY_AUDIT_REPORT.md`).
- **Dependencies:** Phase 09 (`final/09-mobile-pwa-offline`, `c9351d9`).
- **Implementation Requirements:** Enforce `requireCollegeAdmin`/`requireCampusCustodyStaff` MFA gates across 4 remaining admin mutation endpoints, `userHasExecutiveAdminRole` + atomic TOTP step consumption on `mfa/disable`, and `409` active-MFA guard on `mfa/verify` (`S10-01`); fix per-claim `claimantEmail` isolation, suspended-membership match/claim blocking, and per-membership staff `verify-college` exclusion (`S10-02`); scope `Item.idempotencyKey` per user with `P2002` idempotent retry recovery (`S10-03` / `L-4`); add shared `enforceRateLimit` across cron, hybrid workers (+ `workerCollegeId` binding), public college directory, OAuth init, private uploads, and remaining student/admin mutation endpoints (`S10-04`); harden JSON-LD `<` escaping, `public/sw.js` push path checks, `POST /api/notifications/push` forged-key `409` guard, `DELETE /api/users/me` active-handover custody safeguard + `lostlink_sudo` expiry, `GET /api/users/me/export` authored messages + redacted devices, optional worker parity (`A-5`), and `npm audit fix` (`L-5`).
- **Acceptance Criteria:** `npm audit` & `npm audit --omit=dev` show `0` vulnerabilities; `prisma:validate`, `7/7` migrations, `doctor --prod` (`35/35` RLS tables, `0` failures), `typecheck`, `lint` (`0` warnings/errors), `test:unit` (`28/28`), full `npm test` (`40/40` suites, `411/411` tests), `NODE_ENV=production npm run build`, live local header/CSRF checks, and Desktop/Mobile Playwright E2E (`28/28` active) all pass.
- **Test Results:** Freshly executed `2026-12-26` on `final/10-security-audit`: `npm audit` & `npm audit --omit=dev` PASS (`0 vulnerabilities`); `prisma:validate` & `7/7` migrations PASS; `doctor -- --prod` PASS (`16 passed, 3 warnings, 0 failures`, `35/35` RLS tables); `typecheck` PASS (`0` errors); `lint` PASS (`0` errors, `0` warnings); `test:unit` PASS (`5/5` suites, `28/28` tests); `npm test` (isolated PG16) PASS (**`40/40` suites, `411/411` tests**, including `10/10` in `phase10-security-audit.test.ts` with per-table `SAVEPOINT` `42501` + `GRANT SELECT` `0`-row RLS proof); `NODE_ENV=production npm run build` PASS; live local headers & cross-origin `POST /api/items` (`403`) PASS; Playwright E2E PASS (**`28/28` active**: `14/14` Desktop + `14/14` Mobile, `2` sandbox-only skipped).
- **Security Findings:** Closes **`L-4`** (complete), **`L-5`** (`0` npm audit vulnerabilities), **`S10-01`–`S10-05`**, and **`A-5`**. **0 unresolved Critical, High, Medium, or Low code-level security findings remain.** Full report in [`PHASE10_SECURITY_AUDIT_REPORT.md`](./PHASE10_SECURITY_AUDIT_REPORT.md).
- **Completion Status:** `READY_FOR_REVIEW`
- **Commit Hash:** `59a156a`
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/new/final/10-security-audit
- **Remaining Blockers:** Manual PR creation/merge (`gh` CLI unavailable); external operator actions in [`OPERATOR_ACTIONS.md`](./OPERATOR_ACTIONS.md) (live Supabase migrations, Resend `mail.lostlink.cv` DNS, live admin MFA enrollment, Vercel canonical domain alignment `B-8`, live `pg_dump` backup, IILM written approvals).
- **Rollback Instructions:** Close PR before merge or `git revert -m 1 <merge-sha>` (zero destructive or new database DDL migrations; 7/7 migrations and 35/35 RLS parity unchanged).

---

### Phase 11 — Comprehensive Final Quality Assurance Cycle, Visual/A11y/Performance Polish & Release Report (`final/11-final-qa`)
- **Phase ID:** `Phase 11`
- **Branch Name:** `final/11-final-qa`
- **Objective:** Execute a comprehensive final quality assurance pass on Node.js `24.x` (`v24.24.0`) across all 9 required repository commands (`npm ci`, `prisma:generate`, `prisma:validate`, `typecheck`, `lint`, `test`, `test:integration`, `test:e2e`, `build`), full student and administrator journeys, all 15 required UI surfaces + 404 across Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`390×844`) in Light & Dark modes, Core Web Vitals performance measurements, WCAG 2.2 AA accessibility compliance, and final defect repair (`QA-01`–`QA-09`) without adding unnecessary new features.
- **Dependencies:** Phase 10 (`final/10-security-audit`, `59a156a`).
- **Implementation Requirements:** Repair expired/revoked session cookie sync & `?reason=session_expired` login notices (`QA-01`); eliminate all WCAG 4.1.2 nested `<Link><Button>` controls across 10 files (`QA-02`); redesign `error.tsx`, `not-found.tsx`, `global-error.tsx`, and token-align `colleges/*` + `CollegeSwitcher`, deleting dead `StatCard.tsx` (`QA-03`); refine `prefers-reduced-motion`, dark skip-link contrast, and `>=12px` UI copy (`QA-04`); eliminate client bootstrap waterfall & single-university `/api/colleges` calls, set `preload: false` on `geistMono`, and add `decoding="async"` / `loading="lazy"` across dynamic `<img>` elements (`QA-05`); make multi-project `npm run test:e2e` deterministic without weakening `15/min` login rate limits and add Tablet/expired-session/unauthorized/404/WCAG E2E + `src/tests/phase11-final-qa.test.ts` (`QA-06`); fix `/profile` avatar `onError` fallback + seed CSP hygiene (`QA-07`), `StatusBadge` uppercase Prisma enum mapping (`QA-08`), and `<main>` viewport min-height footer CLS (`QA-09`); produce [`PHASE11_FINAL_QA_REPORT.md`](./PHASE11_FINAL_QA_REPORT.md).
- **Acceptance Criteria:** All 9 required repository commands exit `0` on Node `v24.24.0`; `114` surface × viewport × theme checks + `16` extra `1280×800`/`360×800` checks pass with `0` overflows, `0` console/page/server errors, `0` nested controls, `0` unlabeled controls, and `0` `impeccable detect` findings; representative screenshots visually inspected and verified; Core Web Vitals & API latencies documented honestly.
- **Test Results:** Freshly executed `2026-12-26` on Node `v24.24.0` + isolated PostgreSQL 16: `npm ci` PASS (`0` vuln, 512 pkgs); `prisma:generate` & `prisma:validate` & `7/7` migrations PASS; `typecheck` PASS (`0` errors); `lint` PASS (`✔ No ESLint warnings or errors`); `npm run test` PASS (**`41/41` suites, `418/418` tests**); `npm run test:integration` PASS (**`40/40` suites, `410/410` tests**); `NODE_ENV=production npm run build` PASS (`102 kB` shared First Load JS, `40.6 kB` middleware); uninterrupted `npm run test:e2e` PASS (**`30/30` active passed, `2` sandbox-skipped, `0` failed**); `114/114` visual/WCAG matrix checks + `16/16` extra viewport checks PASS (`0` overflow, `0` console/page/5xx errors, `0` redundant `/api/colleges` calls, API latencies `4.9–14.8 ms`, `impeccable detect` `[]`).
- **Security Findings:** Preserves `0` open Critical, High, Medium, or Low code-level security findings (`QA-01` closes Edge-JWT vs revoked-DB-session cookie desync while preserving cookies on transient DB outages; `QA-07` removes CSP-violating third-party seed avatar URLs).
- **Completion Status:** `READY_FOR_REVIEW`
- **Commit Hash:** `859ce5f`
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/new/final/11-final-qa
- **Remaining Blockers:** Manual PR creation/merge (`gh` CLI unavailable); external operator actions in [`OPERATOR_ACTIONS.md`](./OPERATOR_ACTIONS.md) (PR merges, live Supabase migrations, Resend `mail.lostlink.cv` DNS + live mailbox OTP test, live admin MFA enrollment, Vercel canonical domain `B-8`, live `pg_dump` backup, physical device campus pilot, written IILM approval).
- **Rollback Instructions:** Close PR before merge or `git revert -m 1 <merge-sha>` (zero database migrations or breaking API changes).

---

### Phase 12 — Authorized Release Preparation, CI/CD Repair, Staging Verification & Operational Runbooks (`final/12-release-preparation`)
- **Phase ID:** `Phase 12`
- **Branch Name:** `final/12-release-preparation`
- **Objective:** Verify all 16 release-readiness domains (GitHub CI/CD, Vercel deployment, production env vars, Supabase PostgreSQL, `7/7` migrations, database backups & restore drills, object storage, Resend/SMTP, sending-domain DNS, real OTP status, institutional config, Administrator MFA, background cron jobs, health/readiness endpoints, monitoring/audit logs, and rollback procedures), close remaining repo-level release defects (`A-13`, `A-15`, `B-11`), bump SemVer to `3.0.0`, verify complete end-to-end staging workflows on Node `24.24.0`, and author all 8 mandatory release & operational guides including the strictly operator-only action checklist and controlled campus pilot plan.
- **Dependencies:** Merged `origin/main` (`975b2f9`, PRs #1–#12 covering Phases 00–10) + Phase 11 (`final/11-final-qa`, `859ce5f`).
- **Implementation Requirements:** Repair `.github/workflows/{ci,staging-deploy,production-deploy,docker-publish}.yml` (`A-13`); remove redundant root `Dockerfile` and upgrade `docker/Dockerfile.{worker,campus-worker}` to `node:24-slim` (`A-15`); bump `package.json`, `package-lock.json`, and `src/lib/config/app.ts` to `3.0.0`; add read-only `Administrator MFA Policy` enrollment verification to `scripts/doctor.ts`; reconcile `README.md`, `IILM_LAUNCH_GUIDE.md`, `ENVIRONMENT_SETUP_GUIDE.md`, `ADMIN_SETUP_GUIDE.md`, and `ROLLBACK_GUIDE.md` (`B-11`); author all 8 Phase 12 guides (`docs/release/FINAL_PRODUCTION_READINESS_REPORT.md`, `STUDENT_ONBOARDING_GUIDE.md`, `ADMINISTRATOR_SETUP_GUIDE.md`, `DATABASE_RECOVERY_GUIDE.md`, `INCIDENT_RESPONSE_GUIDE.md`, `DEPLOYMENT_INSTRUCTIONS.md`, `ROLLBACK_GUIDE.md`, and `docs/upgrade/OPERATOR_ACTIONS.md` with all 7 required per-action fields); synchronize `docs/upgrade/PRODUCTION_READINESS.md`; add `src/tests/phase12-release-readiness.test.ts`.
- **Acceptance Criteria:** Live read-only Vercel/DNS/HTTP diagnostics documented accurately without mutating production; `npm audit` (`0` vuln), `prisma:generate`, `prisma:validate`, `7/7` migrations, double idempotent `db:repair-iilm`, `admin:bootstrap` + `admin:college` + `doctor -- --prod` (`0` failures, `35/35` RLS, `Administrator MFA Policy` PASS), `db:backup` + `db:restore:verify`, `typecheck`, `lint` (`0` warnings/errors), full Vitest (`42/42` suites), serverless `npm run build`, live staging probes (`/api/health*`, `/api/config/public`, `/api/cron/maintenance` `401`/`200`), and full `30/30` Desktop/Mobile/Tablet Playwright E2E all pass on Node `v24.24.0`.
- **Test Results:** Freshly executed `2026-12-27` on Node `v24.24.0` + isolated PostgreSQL `16.11`: `npm audit --omit=dev` & `npm audit` PASS (`0 vulnerabilities`); `prisma:generate`, `prisma:validate`, `prisma migrate deploy` & `db:migrate:status` PASS (`7/7` migrations); double `INIT_COLLEGES=iilm npm run db:repair-iilm` PASS (idempotent); `admin:bootstrap` + `admin:college` + `npm run doctor -- --prod` PASS (**`18 passed, 2 warning(s), 0 failure(s)`**, `35/35` RLS tables, `Administrator MFA Policy: REQUIRE_ADMIN_MFA=enforced, enrolled=2/2`); `db:backup` (`12K`, `gzip -t` valid) & `db:restore:verify` PASS (`Colleges: 1, Users: 2, Memberships: 1, Migrations: 7`, disposable DB dropped); `typecheck` PASS (`0` errors); `lint` PASS (`✔ No ESLint warnings or errors`); `npm test` PASS (**`42/42` Vitest suites, `423/423` tests**, `0` failed, `0` skipped, including `5/5` in `phase12-release-readiness.test.ts`); `NODE_ENV=production npm run build` PASS (`102 kB` shared First Load JS, `40.6 kB` middleware); live staging probes PASS (`/api/health/live` `200`, `/api/health` `200`, `/api/health/ready` `200`, `/api/config/public` `200`, `/api/cron/maintenance` `401` unauth / `200` with `Bearer CRON_SECRET`); full `npm run test:e2e` PASS (**`30/30` active passed, `2` sandbox-only skipped, `0` failed** across Desktop, Mobile, and Tablet).
- **Security Findings:** Preserves `0` open Critical, High, Medium, or Low code-level security findings and `0` npm audit vulnerabilities; `production-deploy.yml` enforces exact `origin/main` 40-char SHA + `confirm_production=DEPLOY` + zero CI artifact uploads of production DB dumps; `scripts/doctor.ts` now audits `Administrator MFA Policy` without exposing emails or secrets.
- **Completion Status:** `READY_FOR_REVIEW`
- **Commit Hash:** Recorded on `origin/final/12-release-preparation` (see push output)
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/new/final/12-release-preparation
- **Remaining Blockers:** Manual PR merges (`final/11-final-qa` & `final/12-release-preparation`, since `gh` CLI is absent locally) and the 8 launch-blocking external operator/institutional prerequisites in [`OPERATOR_ACTIONS.md`](./OPERATOR_ACTIONS.md) (IILM written launch permission & official email domain confirmation, Resend `mail.lostlink.cv` DNS & API key, Supabase Storage buckets & Preview/Prod DB separation, Vercel Node `24.x` & Production env vars, canonical `lostlink.cv` domain routing `B-8`, production Supabase migrations/backup/init, admin bootstrap & TOTP MFA enrollment, and live OTP + campus Wi-Fi/cellular pilot verification prior to tagging `v3.0.0`).
- **Rollback Instructions:** Close PR before merge or `git revert -m 1 <merge-sha>` (zero database migrations; CI/CD, doctor, test, version, and documentation release-preparation branch).

---

### Phase 11 — College & Platform Administration Consoles
- **Phase ID:** `Phase 11`
- **Branch Name:** `final/11-admin-portals`
- **Objective:** Close **`C-2`** (institution-scoped membership roles + protection of `PLATFORM_ADMIN`/`COLLEGE_ADMIN` + session revocation on suspend), **`M-1`** (separate `COLLEGE_MODERATOR` from `COLLEGE_ADMIN`), **`M-6`** (`javascript:`/`data:` URL sanitization), **`M-7`** (hashed admin invite tokens + active-college/status guards), **`A-4`** (`CAMPUS_SECURITY` dedicated view/permissions), **`A-7`**, **`A-8`**, **`A-9`**, **`L-2`** (`mustChangePassword` & `maintenanceMode`), **`L-3`** (pagination/enum validation), and `A-19` admin hook warnings.
- **Dependencies:** Phase 10 merged.
- **Implementation Requirements:** Forward migration adding institution-scoped role to `CollegeMembership`; secure invitation hashing; paginated, searchable LostLink 3.0 admin consoles.
- **Acceptance Criteria:** Cross-tenant escalation, moderator BFLA, XSS URL, and `CAMPUS_SECURITY` tests pass; 0 admin lint warnings; visual inspection passes.
- **Test Results:** Pending execution.
- **Security Findings:** Closes `C-2`, `M-1`, `M-6`, `M-7`, `L-2` (complete), `L-3` (complete).
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 10 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 12 — Mobile, Tablet & Offline PWA Hardening
- **Phase ID:** `Phase 12`
- **Branch Name:** `final/12-mobile-pwa-offline`
- **Objective:** Fix **`A-11`** (self-contained offline fallback page & controlled `PwaManager` service-worker update prompt without unconditional `skipWaiting()`), audit all 36 pages across `320px`, `375px`, `390px`, `768px`, `1024px`, and `1440px`, and eliminate sub-12px micro-copy (`A-19`).
- **Dependencies:** Phase 11 merged.
- **Implementation Requirements:** Make `/offline` functional with inline/cached static assets when network is disabled; test SW cache invalidation on logout (`CLEAR_USER_CACHE`); document physical iOS Safari & Android Chrome test matrix.
- **Acceptance Criteria:** Offline simulation test passes with styled UI and working retry; 0 horizontal overflow across all key pages.
- **Test Results:** Pending execution.
- **Security Findings:** Ensures SW never caches authenticated `/api/` or private user HTML.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Physical iPhone Safari & Android Chrome verification requires user hardware.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 13 — Final Security, Privacy, RLS & Account Deletion Audit
- **Phase ID:** `Phase 13`
- **Branch Name:** `final/13-security-privacy-rls`
- **Objective:** Close **`C-3`** (add `"OutboxEvent"` & all new models to `prisma/supabase-rls.sql` + automated Vitest schema-vs-RLS parity test), **`M-12`** (re-authentication & storage cleanup on `DELETE /api/users/me`), remaining **`L-4`** (`decryptEvidence` tampered-tag failure, scoped `idempotencyKey`, `colleges/request` conflict check), and **`L-5`** (resolve moderate devDependency advisories cleanly).
- **Dependencies:** Phase 12 merged.
- **Implementation Requirements:** Update `supabase-rls.sql`; add automated RLS coverage check; harden self-deletion & evidence decryption; run full OWASP/BOLA/tenant-isolation verification.
- **Acceptance Criteria:** `0` open Critical or High security findings in `SECURITY_FINDINGS.md`; `npm audit` clean.
- **Test Results:** Pending execution.
- **Security Findings:** Closes `C-3`, `M-12`, `L-4` (complete), `L-5`.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 12 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 14 — Comprehensive QA Automation, E2E & CI Pipeline
- **Phase ID:** `Phase 14`
- **Branch Name:** `final/14-qa-e2e-ci`
- **Objective:** Expand Playwright E2E to test full authenticated student lost→match→claim→message→handover and admin approval flows against a local seeded test server, wire Playwright into `.github/workflows/ci.yml`, migrate `next lint` to ESLint CLI, and verify Core Web Vitals & WCAG 2.2 AA accessibility across desktop & mobile.
- **Dependencies:** Phase 13 merged.
- **Implementation Requirements:** Add seeded authenticated Playwright E2E suite; update `.github/workflows/ci.yml`; resolve all remaining lint warnings.
- **Acceptance Criteria:** CI runs typecheck, lint (0 warnings), full Vitest, build, and Playwright E2E green.
- **Test Results:** Pending execution.
- **Security Findings:** Regression-locks all closed Critical/High findings in CI.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 13 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 15 — Production Launch Readiness, Cleanup & Cutover Verification
- **Phase ID:** `Phase 15`
- **Branch Name:** `final/15-production-launch`
- **Objective:** Fix broken legacy workflows (`A-13`), repair or clearly deprecate optional legacy workers (`A-5`), wire `Item.expiresAt` expiry into `/api/cron/maintenance` (`B-10`), archive/index historical root `.md` docs (`B-11`), remove duplicate Docker/K8s manifests (`A-15`), verify `pg_dump` backup & restore, verify canonical `lostlink.cv` domain (`B-8`), and complete final 16-milestone launch sign-off.
- **Dependencies:** Phase 14 merged + external operator milestones (Supabase migrations, Resend DNS, IILM approvals).
- **Implementation Requirements:** Clean deploy workflows; cron expiry handling; backup/restore drill evidence; final `PRODUCTION_READINESS.md` sign-off.
- **Acceptance Criteria:** All 16 milestones in `PRODUCTION_READINESS.md` verified with zero Critical/High open findings and explicit launch approval.
- **Test Results:** Pending execution.
- **Security Findings:** Final pre-launch penetration/configuration check.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Operator actions in [`OPERATOR_ACTIONS.md`](./OPERATOR_ACTIONS.md) and IILM University launch permission.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>` + Vercel instant deployment rollback.
