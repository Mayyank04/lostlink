# LostLink 3.0 — Master Implementation Tracker

Tracks sequential phase execution from verified baseline commit `79a20e1bf2a8ebf293ba6a3b7a3ca66de0071d30` (`origin/main`) following the GitHub Branch Execution Protocol. Each phase branches from the merged baseline of the previous phase and must satisfy its acceptance criteria and CI checks before proceeding.

---

## Launch Readiness Scoreboard (16 Milestones)

**Current Progress:** **1 / 16 (6%)** verified honestly — zero items are checked off until both code remediation AND live/external verification are complete.

| # | Milestone | Status | Owner | Current Verified State / Blocker |
| --- | --- | --- | --- | --- |
| 1 | GitHub repository authenticated and verified | `[x]` **DONE** | Engineering | `origin` (`Mayyank04/lostlink.git`) verified via `git fetch` & `git push`; `origin/main` matches `79a20e1` (`gh` CLI optional; web PR link active) |
| 2 | IILM student email domains confirmed | `[ ]` **BLOCKED (External)** | IILM IT / Operator | `iilm.edu` held as `PENDING_VERIFICATION` candidate until confirmed by authorized IILM University representative |
| 3 | University launch permission obtained | `[ ]` **BLOCKED (External)** | IILM Leadership / Operator | Written institutional approval required before onboarding real students |
| 4 | Resend sending domain verified | `[ ]` **BLOCKED (External)** | Operator (`hola.cv` DNS) | `TXT mail.lostlink.cv` currently returns empty/ENOTFOUND; requires Resend SPF/DKIM/DMARC DNS records |
| 5 | Real OTP delivery tested | `[ ]` **BLOCKED (Phase 03 + External)** | Engineering + Operator | Phase 03 fixes **H-1**/**H-2**/**M-2**/**M-3** + 5m TTL first; then live delivery test to an authorized mailbox via verified Resend |
| 6 | Production sandbox authentication disabled | `[ ]` **IN PROGRESS (Code done; Vercel env pending)** | Engineering + Operator | Code forces sandbox `false` when `NODE_ENV=production` or `VERCEL_ENV=production/preview`; must also add explicit `AUTH_SANDBOX_MODE=false` & `NEXT_PUBLIC_AUTH_SANDBOX_MODE=false` on Vercel Production + enforce active-challenge rule in Phase 03 (**M-2**) |
| 7 | Student membership verification working | `[ ]` **PENDING (Phase 03–04 + Live DB)** | Engineering + Operator | Requires Phase 03 OTP fixes, Phase 04 IILM onboarding/membership CRUD, and live Supabase DB migrations + `db:repair-iilm` |
| 8 | Premium UI redesign completed | `[ ]` **PENDING (Phases 02, 05–12)** | Engineering | LostLink 3.0 `#4F46E5` design system, Radix/shadcn primitives, public pages, student dashboard, forms, admin portals, and WCAG 2.2 AA polish |
| 9 | Lost and found reporting tested | `[ ]` **PENDING (Phase 07 & 14)** | Engineering | Fix stripped optional fields (**A-10**), `CampusLocation` picker, user-scoped drafts, owner Edit/Custody/Resolve UI, and **C-1** `objectKey` validation |
| 10 | Claims and handover tested | `[ ]` **PENDING (Phase 09 & 14)** | Engineering | Fix `initiateHandover` UI bug (**A-3**), `GET /api/college-admin/claims/[id]` 500 (**A-2**), **H-5** races/lockout, `EVIDENCE_REQUESTED` enum, and full lifecycle UI |
| 11 | Administrator MFA enabled | `[ ]` **PENDING (Phase 03, 11 & Live)** | Engineering + Operator | Fix **H-3** (`mfa/setup` bypass), enforce mandatory admin MFA (**H-4**), fix **M-10** TOTP replay, then enroll real TOTP MFA on live admin accounts |
| 12 | Mobile and tablet testing completed | `[ ]` **PENDING (Phase 12 & 14)** | Engineering + Operator | Fix `/offline` styles (**A-11**), mobile footer overlap (**A-17**), modal/bottom-sheet focus traps (**A-12**), Playwright `320–1440px`, plus physical iOS/Android verification |
| 13 | Security and tenant isolation tests passed | `[ ]` **PENDING (Phases 03–13)** | Engineering | Must remediate and regression-test all **3 Critical** (`C-1..C-3`) and **7 High** (`H-1..H-7`) findings in [`SECURITY_FINDINGS.md`](./SECURITY_FINDINGS.md) |
| 14 | Database backups and recovery verified | `[ ]` **PENDING (Phase 15)** | Operator + Engineering | Run live `pg_dump` backup + staging `pg_restore` drill against Supabase `DIRECT_URL` |
| 15 | Campus pilot successfully completed | `[ ]` **BLOCKED (External)** | Operator + IILM | Controlled 30–50 student pilot cohort after Milestones 1–14 pass |
| 16 | Production release approved | `[ ]` **BLOCKED (External)** | Operator + IILM | Final go/no-go approval after pilot review and zero unresolved Critical/High findings |

---

## Phase Roadmap & Status

| Phase | Name | Branch | Findings Addressed | Status |
| --- | --- | --- | --- | --- |
| **00** | GitHub Connection & Complete Repository Audit | `upgrade/00-repository-audit` | Baseline audit, route inventory, feature matrix, security findings, tracker | **COMPLETE & MERGED (`c0cc6e3`, PR #2)** |
| **01** | Architecture Refactor & Design Docs | `upgrade/01-architecture` | Removed 6 verified zero-reference dead files, added `src/lib/api/serviceStatus.ts` (`requestId`, `userMessage`, `emailConfigured`), updated `DESIGN.md`, added `DESIGN_DIRECTION.md` & `COMPONENT_MANIFEST.md` | **COMPLETE & PUSHED (`ef3ec86`)** |
| **02a** | Brand Identity, Tokens, Fonts & Accessible Primitives | `upgrade/02a-brand-system` | Original `lostlink.` wordmark & linked-loop SVG/PNG/OG/PWA icons, Warm Forest (`#163D30`) & Lime (`#DAF69A`) tokens with Light/Dark/System theme, self-hosted Manrope/Inter/Geist Mono WOFF2, bespoke WebP still-life photography, `Button`/`Input`/`PasswordInput`/`OtpInput`/`Modal` focus trap (`A-12`), `ServiceStatusNotice`, `AuthSplitShell`, `Footer` mobile clearance (`A-17`), `MobileBottomNav` focus trap | **COMPLETE & PUSHED (`48174d9`)** |
| **02b** | Editorial Homepage, Split-Screen Auth & Core OTP/Turnstile Hardening | `upgrade/02b-homepage-auth` | Editorial homepage redesign (`Lost doesn't mean gone.`, removed matching table from `/` to `/help#matching`), split-screen `/login`, `/register`, `/auth/verify-college` (6-slot `OtpInput`), `/auth/forgot-password`, `/auth/reset-password`, `/auth/accept-invite`, `/college-admin/login`, `/platform-admin/login`, calm `ServiceStatusNotice` on 503; fixed **H-1** (OTP purpose binding), **H-2** (advisory-locked atomic attempts), **H-4** (`CAMPUS_SECURITY` OTP block), **H-7** (Turnstile `mfaChallengeToken` bypass fix), **M-2** (5m OTP TTL + sandbox active-challenge rule) | **COMPLETE (Verified via 335 Vitest, 18 Playwright E2E, `impeccable`, & 15 Light/Dark screenshots)** |
| **03** | Remaining Auth MFA & Rate-Limit Hardening | `upgrade/03-auth-otp` | Remaining Phase 03 items: MFA setup guard (**H-3**), mandatory admin MFA & staff OAuth block (remainder of **H-4**), standalone IP+email RL & uniform responses (**M-3**), TOTP replay & atomic recovery (**M-10**), OAuth `openRegistration` (**M-8**), session rotation (**L-2**) | Next after 02b merge |
| **04** | IILM Campus Identity & Onboarding | `upgrade/04-iilm-campus` | `iilm-greater-noida` alias safety, unconfirmed candidate domain governance, fix `domainVerificationStatus` mismatch (**A-16**), student onboarding fields (full name, email, enrollment/roll, department, program, year, campus), membership states (`PENDING`/`VERIFIED`/`REJECTED`/`SUSPENDED`), editable campus locations CRUD | Pending Phase 03 merge |
| **05** | Public Website | `upgrade/05-public-pages` | Redesign Home ("Lost something? Your campus can help."), About, How It Works, FAQ, Help, Contact, Privacy, Terms, SEO/OG/sitemap/robots — zero fabricated stats or endorsements | Pending Phase 04 merge |
| **06** | Student Dashboard | `upgrade/06-student-dashboard` | Consolidate `/dashboard` & `/campus/[slug]/dashboard`, collapsible desktop sidebar, clean mobile bottom nav (no duplicate sub-nav), real Found + Lost claims & matches, activity, notifications, quick search | Pending Phase 05 merge |
| **07** | Reporting & Discovery | `upgrade/07-report-discover` | Multi-step report persistence for all fields (**A-10**), `CampusLocation` selector, `userId`-scoped draft cleared on logout, owner Edit/Custody/Resolve UI, fix `DELETE` on `CLAIM_PENDING`, server-side Discover sorting/filters/total count/`POTENTIAL_MATCH`/`dateTo`, `ModerationAction` flagging, fix **C-1** (`objectKey` validation) & **M-5** | Pending Phase 06 merge |
| **08** | Intelligent Matching Engine | `upgrade/08-matching-engine` | Fix `/matches` crash (`MatchComparison` breakdown & confidence tiers, **A-1**), fix `dismissMatch` & `recalculateMatches` client contracts, add Dismissed view + Restore endpoint, category/chronology guardrails, remove duplicate `engine.ts`, fix `retryFailed` (`errorMessage` → `error`, **A-6**), synthetic calibration suite | Pending Phase 07 merge |
| **09** | Claims, Ownership & Handover | `upgrade/09-claims-handover` | Reconcile `ClaimStatus` (`EVIDENCE_REQUESTED`, retire `COMPLETED`), DB partial unique indexes + `Item` row locks (**H-5**), unified transactional state machine, fix `GET /api/college-admin/claims/[id]` 500 (**A-2**) & `initiateHandover` UI bug (**A-3**), persistent `HandoverChallenge` attempt cap, encrypt `handoverCode` (**M-11**), wire Cancel/Dispute/Evidence/Regenerate/Proof-image UI & `finderQuestions` | Pending Phase 08 merge |
| **10** | Messaging & Notifications | `upgrade/10-messaging` | Reverse-chronological cursor pagination + Load More (**A-18**), `?conversationId=` deep-link, read receipts & unread counts, retry failed messages, fix blocked-party UI & message-specific reporting, privacy-safe notifications (**L-4**), wire email notification preferences & fix **H-6** cross-tenant report leak | Pending Phase 09 merge |
| **11** | College & Platform Administration | `upgrade/11-admin-portal` | Institution-scoped `CollegeMembership.role` (**C-2**), separate `COLLEGE_ADMIN` vs `COLLEGE_MODERATOR` (**M-1**), unblock `CAMPUS_SECURITY` desk view (**A-4**), fix overview `MessageReport` `'PENDING'` count (**A-7**), `StudentsSection` 500 & counts (**A-8**), `SettingsSection` threshold scale (**A-9**), pagination/search/filters across all admin tables, enforce/clean `PlatformSetting`, harden `accept-invite` (**M-7**) & URL validation (**M-6**) | Pending Phase 10 merge |
| **12** | Mobile, Tablet & PWA | `upgrade/12-mobile-pwa` | Multi-viewport polish (`320–1440px`), self-contained `/offline` page (**A-11**), safe SW update prompt (no forced mid-form `skipWaiting` reload), safe-area insets & touch targets, accessible mobile bottom sheet & `<Footer />` clearance (**A-12**, **A-17**) | Pending Phase 11 merge |
| **13** | Security, Privacy & Abuse Prevention | `upgrade/13-security` | Complete closure audit of **C-1..C-3**, **H-1..H-7**, **M-1..M-12**, **L-1..L-5**: `OutboxEvent` RLS + automated RLS parity test (**C-3**), strict CSRF (**M-9**), re-auth + storage cleanup on `DELETE /api/users/me` (**M-12**), GCM tamper error handling (**L-4**), per-user `idempotencyKey`, incident response & Indian privacy review docs | Pending Phase 12 merge |
| **14** | Complete Quality Assurance | `upgrade/14-quality-assurance` | Full 35-journey Vitest + Playwright E2E suite (visual regression screenshots, keyboard/WCAG 2.2 AA, Core Web Vitals measurement under documented conditions, CI integration) | Pending Phase 13 merge |
| **15** | Staging, Deployment & Campus Launch | `upgrade/15-production-launch` | Repair/retire legacy workflows (**A-13**) & Docker/K8s drift, finalize Vercel + Supabase + Resend production config, staging migration & backup-restore drill, institutional sign-off & controlled IILM pilot rollout | Pending Phase 14 merge |

---

## Known External Blockers (Tracked Explicitly)

1. **GitHub CLI (`gh`) not installed locally:** Git HTTPS push works, so branches can be pushed to `origin`, but automated PR creation via `gh pr create` requires installing/authenticating `gh` (or opening the PR via the GitHub web URL returned by `git push`).
2. **Local Node.js 24 LTS binary:** Host currently runs `/usr/local/bin/node v26.15.0` (while `/opt/homebrew/bin/node` has a broken `libllhttp.9.4.dylib` link). GitHub CI and Vercel run Node `24.x` per `package.json`.
3. **Live External Production Credentials & Institutional Approvals:**
   - Live Supabase Production DB migrations (`npm run db:migrate:deploy`), `prisma/supabase-rls.sql`, `npm run db:repair-iilm`, and `npm run admin:bootstrap` require operator production database credentials.
   - Live Vercel Production environment variables (missing 19+ required secrets/provider keys) and Vercel Domains canonical switch (`lostlink.cv` Primary) require authorized operator access.
   - Live Resend sending domain (`mail.lostlink.cv` SPF/DKIM/DMARC at `hola.cv`) and an authorized test mailbox are required to test real OTP email delivery in Phase 03/15.
   - Official IILM University approval of student email domain(s) (treating `iilm.edu` as candidate only), official campus buildings/handover desk names, and student launch permission are required before onboarding real students.
   - Playwright Firefox/WebKit binaries and physical Android/iOS test handsets are not present on this workstation.
