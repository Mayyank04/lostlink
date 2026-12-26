# LostLink 3.0 — Master Implementation Tracker

- **Repository:** `https://github.com/Mayyank04/lostlink`
- **Production Preview / Deployment:** `https://lostlink-virid.vercel.app` (canonical target `https://lostlink.cv`)
- **Launch Institution:** IILM University, Greater Noida, Uttar Pradesh, India
- **Current Approved Baseline (`origin/main`):** `6ff886ded3831581c579ab62baebcbd4b009da1d` (GitHub Actions CI `Install, Migrate, Typecheck, Lint, Test & Build`: **SUCCESS**)
- **Active Phase Branch:** `upgrade/03-auth-otp`
- **Allowed Status Values:** `PENDING` | `IN_PROGRESS` | `AUDITING` | `TESTING` | `BLOCKED` | `READY_FOR_REVIEW` | `COMPLETE`

---

## Companion Persistent Engineering Trackers

| Document | Purpose |
| --- | --- |
| [`PHASE_REPORTS.md`](./PHASE_REPORTS.md) | Section 6 final phase reports for every completed and active phase |
| [`BUG_TRACKER.md`](./BUG_TRACKER.md) | Architectural, runtime, test, and UI bug ledger (`A-1`–`A-19` and phase findings) |
| [`SECURITY_FINDINGS.md`](./SECURITY_FINDINGS.md) | Complete security register (`C-1..C-3`, `H-1..H-7`, `M-1..M-12`, `L-1..L-5`) |
| [`PRODUCTION_READINESS.md`](./PRODUCTION_READINESS.md) | 16-milestone launch readiness checklist & go/no-go gate tracker |
| [`OPERATOR_ACTIONS.md`](./OPERATOR_ACTIONS.md) | Exact manual operator commands for Supabase, Vercel, Resend DNS & IILM approval |

---

## Phase Overview Matrix

| Phase ID | Branch Name | Status | Commit Hash | Pull Request URL |
| --- | --- | --- | --- | --- |
| **Pre-3.0** | `fix/production-recovery-vercel` | `COMPLETE` | `48f742d` (merged `79a20e1`) | https://github.com/Mayyank04/lostlink/pull/1 |
| **Phase 00** | `upgrade/00-repository-audit` | `COMPLETE` | `f30e069` (merged `c0cc6e3`) | https://github.com/Mayyank04/lostlink/pull/2 |
| **Phase 01** | `upgrade/01-architecture` | `COMPLETE` | `ef3ec86` (merged PR #3) | https://github.com/Mayyank04/lostlink/pull/3 |
| **Phase 02a** | `upgrade/02a-brand-system` | `COMPLETE` | `48174d9` (merged PR #4) | https://github.com/Mayyank04/lostlink/pull/4 |
| **Phase 02b** | `upgrade/02b-homepage-auth` | `COMPLETE` | `794222a` (merged `6ff886d`) | https://github.com/Mayyank04/lostlink/pull/5 |
| **Phase 03** | `upgrade/03-auth-otp` | `READY_FOR_REVIEW` | Branch HEAD (`upgrade/03-auth-otp`) | https://github.com/Mayyank04/lostlink/pull/new/upgrade/03-auth-otp |
| **Phase 04** | `upgrade/04-iilm-campus` | `PENDING` | — | Pending Phase 03 merge |
| **Phase 05** | `upgrade/05-public-pages` | `PENDING` | — | Pending Phase 04 merge |
| **Phase 06** | `upgrade/06-student-dashboard` | `PENDING` | — | Pending Phase 05 merge |
| **Phase 07** | `upgrade/07-report-discover` | `PENDING` | — | Pending Phase 06 merge |
| **Phase 08** | `upgrade/08-matching-engine` | `PENDING` | — | Pending Phase 07 merge |
| **Phase 09** | `upgrade/09-claims-handover` | `PENDING` | — | Pending Phase 08 merge |
| **Phase 10** | `upgrade/10-messaging` | `PENDING` | — | Pending Phase 09 merge |
| **Phase 11** | `upgrade/11-admin-portal` | `PENDING` | — | Pending Phase 10 merge |
| **Phase 12** | `upgrade/12-mobile-pwa` | `PENDING` | — | Pending Phase 11 merge |
| **Phase 13** | `upgrade/13-security` | `PENDING` | — | Pending Phase 12 merge |
| **Phase 14** | `upgrade/14-quality-assurance` | `PENDING` | — | Pending Phase 13 merge |
| **Phase 15** | `upgrade/15-production-launch` | `PENDING` | — | Pending Phase 14 merge |

*(Historical abandoned/pre-3.0 remote branches preserved untouched: `phase-2-backend`, `phase-3-recovery`, `phase-4-cloud-native`, `phase-5-hybrid-cloud`.)*

---

## Detailed Phase Ledger (All 13 Controller Fields)

### Phase 00 — Repository Verification & Baseline Audit
- **Phase ID:** `Phase 00`
- **Branch Name:** `upgrade/00-repository-audit`
- **Objective:** Audit the full LostLink v2 repository, catalog routes/features/bugs/security defects, and establish the sequential upgrade roadmap.
- **Dependencies:** Merged `main` (`79a20e1`, PR #1).
- **Implementation Requirements:** Read-only code inspection; run `npm ci`, `npm audit`, Prisma validation, `typecheck`, `lint`, Vitest, and `next build`; produce baseline audit docs in `docs/upgrade/`.
- **Acceptance Criteria:** All baseline audit artifacts committed with verified file/line citations and zero speculative claims.
- **Test Results:** `npm ci` PASS; `npm audit --omit=dev` 0 vulnerabilities; `typecheck` 0 errors; `lint` 0 errors; Vitest `29/29` files (`330/330` tests); `next build` PASS.
- **Security Findings:** Cataloged 27 findings (`3 Critical`, `7 High`, `12 Medium`, `5 Low`) in `SECURITY_FINDINGS.md`.
- **Completion Status:** `COMPLETE`
- **Commit Hash:** `f30e069` (merged into `main` as `c0cc6e3`)
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/2
- **Remaining Blockers:** None (merged).
- **Rollback Instructions:** `git revert -m 1 c0cc6e3`

---

### Phase 01 — Architecture Cleanup & Design Documentation
- **Phase ID:** `Phase 01`
- **Branch Name:** `upgrade/01-architecture`
- **Objective:** Prune verified zero-reference dead files, add sanitized service-status correlation helpers (`requestId`, `userMessage`, `emailConfigured`), and document the LostLink 3.0 Warm Forest & Lime design system.
- **Dependencies:** Phase 00 merged (`c0cc6e3`).
- **Implementation Requirements:** Delete confirmed dead files without breaking live references; add `src/lib/api/serviceStatus.ts`; wire into `/api/config/public` and `/api/health/ready`; author `DESIGN.md`, `DESIGN_DIRECTION.md`, and `COMPONENT_MANIFEST.md`.
- **Acceptance Criteria:** Zero broken imports; `typecheck` 0 errors; `/api/config/public` and `/api/health/ready` emit `X-Request-Id` and student-safe `userMessage`.
- **Test Results:** `npm run typecheck` PASS (0 errors); live Vercel deployment verified returning `X-Request-Id` and sanitized `userMessage`.
- **Security Findings:** Prevents leaking raw database migration/schema details to students on public status responses.
- **Completion Status:** `COMPLETE`
- **Commit Hash:** `ef3ec86` (merged PR #3)
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/3
- **Remaining Blockers:** Remaining low-priority dead files (`src/data/*` top-level imports, `engine.ts`) scheduled cleanly in Phases 06–08/15.
- **Rollback Instructions:** `git revert -m 1 <PR-#3-merge-sha>`

---

### Phase 02a — `lostlink.` Brand Identity, Tokens, Fonts & Accessible Primitives
- **Phase ID:** `Phase 02a`
- **Branch Name:** `upgrade/02a-brand-system`
- **Objective:** Establish the original `lostlink.` brand mark/wordmark, Warm Forest (`#163D30`) & Lime (`#DAF69A`) tokens with Light/Dark/System themes, self-hosted WOFF2 fonts, bespoke editorial photography, and WCAG 2.2 AA UI primitives.
- **Dependencies:** Phase 01 (`ef3ec86`).
- **Implementation Requirements:** Create `LostLinkLogo`, SVG/PNG/PWA/OG icons, `tokens.css`, `globals.css`, `ThemeContext` (`light|dark|system`), Manrope/Inter/Geist Mono WOFF2 fonts, WebP editorial photos, `OtpInput`, `PasswordInput`, `ThemeToggle`, `ServiceStatusNotice`, `AuthSplitShell`, focus-trapped `Modal` & `MobileBottomNav` (`A-12`), and mobile `Footer` clearance (`A-17`).
- **Acceptance Criteria:** Zero external Google Fonts network requests at build/runtime; `typecheck` 0 errors; accessible focus management in `Modal` and `MobileBottomNav`.
- **Test Results:** `npm run typecheck` PASS; brand OG preview and both editorial WebP images visually inspected via `read_file`.
- **Security Findings:** No external font CDN dependency; no-FOUC theme script reads only `localStorage` theme enum.
- **Completion Status:** `COMPLETE`
- **Commit Hash:** `48174d9` (merged PR #4)
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/4
- **Remaining Blockers:** None (merged).
- **Rollback Instructions:** `git revert -m 1 <PR-#4-merge-sha>`

---

### Phase 02b — Editorial Homepage, Split-Screen Auth & Core OTP/Turnstile Hardening
- **Phase ID:** `Phase 02b`
- **Branch Name:** `upgrade/02b-homepage-auth`
- **Objective:** Redesign `/` as an editorial student-first homepage (moving deterministic matching weights to `/help#matching`), rebuild all authentication pages in `AuthSplitShell` with 6-slot `OtpInput` and calm `ServiceStatusNotice`, and fix `H-1`, `H-2`, `H-4` (`CAMPUS_SECURITY` OTP block), `H-7`, and `M-2`.
- **Dependencies:** Phase 02a (`48174d9`).
- **Implementation Requirements:** Redesign `/`, `/help`, `/login`, `/register`, `/auth/verify-college`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/accept-invite`, `/college-admin/login`, `/platform-admin/login`; enforce explicit OTP purpose binding, advisory-locked attempt caps, 5m OTP TTL, sandbox active-challenge requirement, and signed `mfaChallengeToken`; add regression tests; run multi-viewport visual review.
- **Acceptance Criteria:** `typecheck`, `lint`, all 30 Vitest suites, `next build`, Playwright E2E, and Light/Dark multi-viewport visual checks (`1440×900`, `768×1024`, `390×844`, `360×800`) pass with 0 contrast or layout anti-patterns.
- **Test Results:** `typecheck` PASS; `lint` 0 errors; Vitest `30/30` files (`335/335` tests); `next build` PASS; Playwright `18/18` active tests PASS; live `impeccable detect` 0 contrast/layout/advisory findings.
- **Security Findings:** Closed `H-1`, `H-2`, `H-4` (part 1: `CAMPUS_SECURITY` OTP block), `H-7`, `M-2`.
- **Completion Status:** `COMPLETE`
- **Commit Hash:** `794222a` (merged into `main` as `6ff886d`)
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/5
- **Remaining Blockers:** External Resend DNS (`mail.lostlink.cv`) + live Supabase DB migrations (documented in `OPERATOR_ACTIONS.md`).
- **Rollback Instructions:** `git revert -m 1 6ff886d`

---

### Phase 03 — Complete Auth, MFA, OAuth, CSRF, Rate-Limit & Session Hardening
- **Phase ID:** `Phase 03`
- **Branch Name:** `upgrade/03-auth-otp`
- **Objective:** Close every remaining Phase 03 authentication and session security finding (`H-3`, remainder of `H-4`, `M-3`, `M-8`, `M-9`, `M-10`, `L-1`, `L-2` session/MFA rotation) and establish all 6 persistent engineering trackers.
- **Dependencies:** Phase 02b merged (`6ff886d`, PR #5).
- **Implementation Requirements:**
  1. Reject `POST /api/auth/mfa/setup` with `409 Conflict` when `mfaEnabled === true` (`H-3`).
  2. Enforce monotonic login TOTP anti-replay and advisory-locked atomic single-use recovery code consumption (`M-10`) in `src/lib/auth/mfaGuard.ts` and `src/app/api/auth/login/route.ts`.
  3. Block all non-`STUDENT` roles from Google OAuth (`H-4`), enforce `openRegistration` check in Google OAuth (`M-8`), enforce mandatory Admin MFA in production (`REQUIRE_ADMIN_MFA`) across `requirePlatformAdmin`/`requireCollegeAdmin`/`mfa/disable`, and surface MFA setup banners on `/platform-admin` and `/college-admin`.
  4. Add standalone per-IP and per-email rate limits on `resend-otp`, `verify-college`, and `register` (`M-3`).
  5. Harden production CSRF validation for cookie-authenticated mutations missing `Origin`+`Referer` and restrict `X-Forwarded-Host` trust to `VERCEL=1` (`M-9`).
  6. Rotate prior DB session record on re-login, revoke other user sessions on MFA verify/disable (`L-2`), and sync middleware placeholder secret fragments + `/\` redirect guard (`L-1`).
  7. Create/reconcile all 6 tracker files in `docs/upgrade/`.
- **Acceptance Criteria:** All new security regression tests pass; 0 regressions across all 30 Vitest suites, `typecheck`, `lint`, `next build`, Playwright E2E, and visual screenshot verification of updated auth error/portal views.
- **Test Results:** `typecheck` PASS (0 errors); `lint` PASS (0 errors, 0 warnings in modified/added files); Vitest `30/30` suites (`339/339` tests, including `9/9` in `phase03-auth-otp-security.test.ts`); `next build` PASS; Playwright E2E `18/18` active tests PASS (`2` skipped without `E2E_STUDENT_EMAIL`); 4 desktop/mobile screenshots inspected with 0 console/page errors and 0 overflow.
- **Security Findings:** Remediates `H-3`, `H-4` (complete), `M-3`, `M-8`, `M-9`, `M-10`, `L-1`, `L-2` (session rotation & MFA session revocation).
- **Completion Status:** `READY_FOR_REVIEW`
- **Commit Hash:** Recorded on branch `upgrade/03-auth-otp`
- **Pull Request URL:** https://github.com/Mayyank04/lostlink/pull/new/upgrade/03-auth-otp
- **Remaining Blockers:** External live Resend OTP delivery test requires `mail.lostlink.cv` DNS verification and Resend production API key (`OPERATOR_ACTIONS.md`); live admin TOTP enrollment requires production Supabase migrations + `admin:bootstrap`.
- **Rollback Instructions:** `git revert -m 1 <PR-#6-merge-sha>` (or close PR before merge; zero destructive DB migrations added).

---

### Phase 04 — IILM Campus Identity & Student Onboarding
- **Phase ID:** `Phase 04`
- **Branch Name:** `upgrade/04-iilm-campus`
- **Objective:** Harden IILM Greater Noida single-university setup, fix `domainVerificationStatus` mismatch (`A-16`), add editable campus & location CRUD APIs (`PATCH`/`DELETE`), refine student onboarding form fields & membership states.
- **Dependencies:** Phase 03 merged.
- **Implementation Requirements:** Resolve `A-16`, add `PATCH`/`DELETE` for campuses/locations, audit onboarding validation & membership transitions (`PENDING`/`VERIFIED`/`REJECTED`/`SUSPENDED`), update `/onboarding/student` to LostLink 3.0 visual system.
- **Acceptance Criteria:** Verified idempotent IILM initialization, campus/location CRUD tests, onboarding E2E flow, Light/Dark visual review.
- **Test Results:** Pending execution.
- **Security Findings:** Strict tenant enforcement on campus/location mutations; domain approval governance.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 03 PR approval & merge; external IILM confirmation of student email domain(s).
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 05 — Public Website Alignment (`/about`, `/faq`, `/contact`, `/privacy`, `/terms`, SEO)
- **Phase ID:** `Phase 05`
- **Branch Name:** `upgrade/05-public-pages`
- **Objective:** Align remaining public informational pages (`/about`, `/faq`, `/contact`, `/privacy`, `/terms`) to the LostLink 3.0 Warm Forest & Lime editorial system, humanize copy, and verify SEO metadata, sitemap, and robots exclusion of private routes.
- **Dependencies:** Phase 04 merged.
- **Implementation Requirements:** Redesign remaining public pages, ensure zero fabricated claims/testimonials/endorsements, verify sitemap/robots/OG tags across viewports.
- **Acceptance Criteria:** Zero runtime errors across all public routes; `impeccable detect` and visual inspection pass in Light & Dark modes.
- **Test Results:** Pending execution.
- **Security Findings:** Confirm private routes remain `noindex` and unauthenticated visitors never receive campus reports.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 04 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 06 — Student Dashboard Redesign & Route Consolidation
- **Phase ID:** `Phase 06`
- **Branch Name:** `upgrade/06-student-dashboard`
- **Objective:** Consolidate `/dashboard` and `/campus/[slug]/dashboard` (`A-19`), implement clean desktop sidebar + mobile bottom nav with zero duplicate navigation, and surface real active reports, matches, claims, messages, and notifications.
- **Dependencies:** Phase 05 merged.
- **Implementation Requirements:** Unified student workspace shell, real backend data with helpful newly-launched empty states, quick search, zero top-level `src/data/*` mock bundle bloat (`A-14`).
- **Acceptance Criteria:** Verified real DB rendering, mobile/desktop visual checks, zero console errors, passing Vitest & Playwright E2E.
- **Test Results:** Pending execution.
- **Security Findings:** Strict `requireCollegeMembership` enforcement on all dashboard data endpoints.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 05 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 07 — Item Reporting, Media Security (`C-1`, `M-5`) & Discovery
- **Phase ID:** `Phase 07`
- **Branch Name:** `upgrade/07-report-discover`
- **Objective:** Close critical private-evidence exfiltration bug `C-1`, enforce upload metadata/MIME checks (`M-5`), fix stripped report fields (`A-10`), add `CampusLocation` picker, user-scoped drafts, owner Edit/Custody/Resolve UI, and server-side Discover sorting/filtering.
- **Dependencies:** Phase 06 merged.
- **Implementation Requirements:** Remove `ItemImage` fallback in `/api/uploads/private`, validate `images[].objectKey` ownership & `visibility === 'PUBLIC'` in `item.service.ts` (`C-1`), persist `secondaryColor`/`locationSpecifics`/`timeOccurred`/`officeLocationNotes`/`finderQuestions` (`A-10`), prevent students setting `RETURNED_TO_OWNER` directly (`L-3`), redesign `/report/lost`, `/report/found`, `/discover`, `/items/[id]`.
- **Acceptance Criteria:** `C-1` exploit test fails closed (`403`/`400`), full report create/edit/discover integration & E2E tests pass, visual review clean.
- **Test Results:** Pending execution.
- **Security Findings:** Closes `C-1`, `M-4` (upload/item scope), `M-5`, `L-3` (custody status guard).
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 06 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 08 — Intelligent Matching Engine Repair & Calibration
- **Phase ID:** `Phase 08`
- **Branch Name:** `upgrade/08-matching-engine`
- **Objective:** Fix `/matches` runtime crash (`A-1`), repair `retryFailed` schema column mismatch (`A-6`), align dismiss/recalculate client contracts, remove duplicate `src/lib/matching/engine.ts` (`A-15`), and calibrate deterministic matching with synthetic tests.
- **Dependencies:** Phase 07 merged.
- **Implementation Requirements:** Fix `MatchComparison.tsx` (`chronology`/`description` keys) & confidence filters (`strong`/`possible`/`low`), add Dismissed view + Restore endpoint, fix `MatchingJob.error` column in `/api/platform-admin/matching`, verify private proof never appears in explanations.
- **Acceptance Criteria:** `/matches` renders with 0 runtime errors, calibration & privacy tests pass, visual inspection clean.
- **Test Results:** Pending execution.
- **Security Findings:** Verified zero private evidence leakage in match explanations; closes `A-1`, `A-6`, `L-4` (`retryFailed`).
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 07 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 09 — Ownership Claims & Atomic Handover State Machine
- **Phase ID:** `Phase 09`
- **Branch Name:** `upgrade/09-claims-handover`
- **Objective:** Close `H-5` (concurrent claim approval & handover confirmation races + handover OTP brute force), fix `A-2` (`GET /api/college-admin/claims/[id]` 500) and `A-3` (`initiateHandover` UI mismatch), encrypt `handoverCode` (`M-11`), and wire full Claim/Handover UI.
- **Dependencies:** Phase 08 merged.
- **Implementation Requirements:** Forward Prisma migration adding persistent `HandoverChallenge` attempt cap + partial unique indexes; `SELECT ... FOR UPDATE` item row locking in unified transactional state machine; encrypt `Claim.handoverCode` (`M-11`); wire Cancel/Dispute/Regenerate/Proof-image/`finderQuestions` UI.
- **Acceptance Criteria:** Concurrent approval & handover race tests pass deterministically; full claim-to-handover E2E passes; migrations verified on disposable DB.
- **Test Results:** Pending execution.
- **Security Findings:** Closes `H-5`, `M-11`, `A-2`, `A-3`.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 08 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>` + forward compensating migration if schema applied.

---

### Phase 10 — Messaging & Notifications Repair
- **Phase ID:** `Phase 10`
- **Branch Name:** `upgrade/10-messaging`
- **Objective:** Close cross-tenant reported-message leak (`H-6`), fix unreachable messages #51+ (`A-18`) with reverse-chronological cursor pagination, wire `?conversationId=` deep-links, read receipts, unread counts, and remove message body leakage from notification text (`L-4`).
- **Dependencies:** Phase 09 merged.
- **Implementation Requirements:** Remove `sender.memberships` branch in `/api/admin/messages/reports` (`H-6`), add cursor Load More & read receipts on `/messages`, sanitize notification preview snippets, redesign `/messages` and `/notifications`.
- **Acceptance Criteria:** Cross-tenant message report test passes (`0` leaked College B rows), pagination over >50 messages verified, visual review clean.
- **Test Results:** Pending execution.
- **Security Findings:** Closes `H-6`, `L-4` (notification message snippet leak).
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 09 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 11 — College & Platform Administration Hardening
- **Phase ID:** `Phase 11`
- **Branch Name:** `upgrade/11-admin-portal`
- **Objective:** Close critical privilege escalation `C-2` (institution-scoped `CollegeMembership.role`), separate `COLLEGE_ADMIN` vs `COLLEGE_MODERATOR` (`M-1`), unblock `CAMPUS_SECURITY` desk view (`A-4`), fix admin bugs `A-7`, `A-8`, `A-9`, harden `accept-invite` (`M-7`) and URL validation (`M-6`).
- **Dependencies:** Phase 10 merged.
- **Implementation Requirements:** Forward migration adding institution-scoped role on `CollegeMembership` + backfilling existing staff safely; protect `PLATFORM_ADMIN` and peer `COLLEGE_ADMIN` from demotion; hash `CollegeAdminInvitation.token` (`M-7`); enforce `validateSafeUrl` (`M-6`); fix overview `PENDING` report count (`A-7`), `StudentsSection` (`A-8`), and `SettingsSection` threshold scale (`A-9`); modernize admin UI shells.
- **Acceptance Criteria:** Cross-college privilege escalation and `PLATFORM_ADMIN` demotion tests fail closed (`403`); all admin sections verified with zero 500s.
- **Test Results:** Pending execution.
- **Security Findings:** Closes `C-2`, `M-1`, `M-6`, `M-7`, `A-4`, `A-7`, `A-8`, `A-9`, `L-3`.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 10 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 12 — Mobile, Tablet & Progressive Web App Polish
- **Phase ID:** `Phase 12`
- **Branch Name:** `upgrade/12-mobile-pwa`
- **Objective:** Fix unstyled `/offline` page & aggressive SW reload (`A-11`), audit 320px–1440px responsive ergonomics, safe-area insets, and touch targets across all core student routes.
- **Dependencies:** Phase 11 merged.
- **Implementation Requirements:** Self-contained styled `/offline` fallback, explicit user-confirmed SW update prompt in `PwaManager` + `public/sw.js`, mobile viewport sweep across all student screens.
- **Acceptance Criteria:** Offline fallback renders styled with working retry; zero horizontal overflow 320px–1440px; visual screenshots verified.
- **Test Results:** Pending execution.
- **Security Findings:** Confirm `CLEAR_USER_CACHE` clears private cached payloads on logout and `/api/*` is never cached by SW.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 11 merge; physical iOS/Android handset testing requires operator devices.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 13 — Final Security, Privacy & Abuse-Prevention Closure
- **Phase ID:** `Phase 13`
- **Branch Name:** `upgrade/13-security`
- **Objective:** Close critical `C-3` (`OutboxEvent` & full schema-vs-RLS parity test in `prisma/supabase-rls.sql`), `M-12` (re-auth + storage cleanup on `DELETE /api/users/me`), remaining `M-4` and `L-4` (`decryptEvidence` tamper handling, per-user `idempotencyKey`), and audit dependencies (`L-5`).
- **Dependencies:** Phase 12 merged.
- **Implementation Requirements:** Update `prisma/supabase-rls.sql` + automated schema-vs-RLS Vitest parity test; require password/OTP + MFA re-auth on account deletion with cloud file cleanup; fix `decryptEvidence` GCM auth-tag failure handling; complete privacy/incident runbook.
- **Acceptance Criteria:** 0 open `CRITICAL` or `HIGH` items in `SECURITY_FINDINGS.md`; full security regression suite passes.
- **Test Results:** Pending execution.
- **Security Findings:** Closes `C-3`, `M-12`, remaining `M-4`, `L-4`, `L-5`.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 12 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 14 — Comprehensive Quality Assurance & CI Integration
- **Phase ID:** `Phase 14`
- **Branch Name:** `upgrade/14-quality-assurance`
- **Objective:** Expand automated Playwright E2E and Vitest coverage across end-to-end student & admin recovery journeys, integrate Playwright into `.github/workflows/ci.yml`, and verify WCAG 2.2 AA & Core Web Vitals locally.
- **Dependencies:** Phase 13 merged.
- **Implementation Requirements:** End-to-end authenticated student/claim/handover/admin Playwright specs, CI workflow integration, accessibility & performance verification.
- **Acceptance Criteria:** Full Vitest + Playwright E2E + CI pipeline green with zero flaky skips.
- **Test Results:** Pending execution.
- **Security Findings:** Automated regression gate across all tenant isolation and auth boundaries.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** Waiting for Phase 13 merge.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>`

---

### Phase 15 — Staging Verification, Legacy Infra Cleanup & Campus Launch
- **Phase ID:** `Phase 15`
- **Branch Name:** `upgrade/15-production-launch`
- **Objective:** Repair or retire broken legacy deploy workflows (`A-13`), fix worker matching payload bug (`A-5`) and duplicate manifests (`A-15`), execute live staging migration & backup-restore verification, and complete IILM pilot launch checklist.
- **Dependencies:** Phase 14 merged + external operator actions (`OPERATOR_ACTIONS.md`).
- **Implementation Requirements:** Clean legacy workflows/manifests, verify `npm run doctor -- --json` against live environment, confirm backup/restore drill and institutional sign-off.
- **Acceptance Criteria:** 16/16 milestones verified in `PRODUCTION_READINESS.md`.
- **Test Results:** Pending execution.
- **Security Findings:** Final live production header/TLS/RLS/sandbox-off verification.
- **Completion Status:** `PENDING`
- **Commit Hash:** —
- **Pull Request URL:** —
- **Remaining Blockers:** External operator credentials (Supabase, Vercel, Resend DNS) and written IILM University launch approval.
- **Rollback Instructions:** `git revert -m 1 <merge-sha>` + Vercel instant rollback to prior production deployment.
