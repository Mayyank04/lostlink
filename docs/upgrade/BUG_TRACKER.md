# LostLink 3.0 — Prioritized Persistent Bug Tracker (`final/00-baseline-audit`)

Tracks all confirmed non-security architectural, runtime, UI, contract, integration, accessibility, and infrastructure defects verified against `origin/main` (`6ff886ded3831581c579ab62baebcbd4b009da1d`, `2026-12-26`). Security vulnerabilities are tracked separately in [`SECURITY_FINDINGS.md`](./SECURITY_FINDINGS.md).

**Allowed Status Values:** `PENDING` | `IN_PROGRESS` | `AUDITING` | `TESTING` | `BLOCKED` | `READY_FOR_REVIEW` | `COMPLETE`

---

## Summary Counts on `origin/main` (`6ff886d`)

| Priority / Status | Open (`PENDING`) | Completed (`COMPLETE`) | Total |
| --- | --- | --- | --- |
| **CRITICAL** | 5 (`A-1`, `A-2`, `A-3`, `A-4`, `A-5`) | 0 | 5 |
| **HIGH** | 8 (`A-6`, `A-7`, `A-8`, `A-9`, `A-10`, `A-11`, `A-13`, `B-9`) | 2 (`A-12`, `B-1`) | 10 |
| **MEDIUM** | 7 (`A-14`, `A-15` rem., `A-16`, `A-18`, `B-7`, `B-8`, `B-10`) | 5 (`A-17`, `B-2`, `B-3`, `B-4`, `B-5`) | 12 |
| **LOW** | 2 (`A-19`, `B-11`) | 1 (`B-6`) | 3 |
| **Total** | **22 open on `main`** | **8 merged on `main`** | **30** |

---

## 1. Open Prioritized Bugs on `origin/main` (`6ff886d`)

### CRITICAL (5)

| ID | File Path & Lines | Severity | Defect & Reproduction Evidence | Status | Assigned Phase |
| --- | --- | --- | --- | --- | --- |
| **A-1** | `src/components/matching/MatchComparison.tsx`, `src/components/matching/MatchScore.tsx`, `src/app/matches/page.tsx` | **CRITICAL** | **Runtime crash on `/matches`:** Repaired in Phase 06 (`final/06-core-recovery-workflow`) — aligned `MatchComparison` & `MatchScore` to the 7-factor `matchEngine.ts` breakdown (`chronology`, `description`, null-safe normalization) and `'strong' | 'possible' | 'low'` tiers, updated `StudentWorkspace.tsx`, and redesigned `/matches` onto LostLink 3.0 tokens. Verified via Vitest & Desktop/Mobile Playwright E2E. | `READY_FOR_REVIEW` | Phase 06 |
| **A-2** | `src/app/api/college-admin/claims/[id]/route.ts`, `prisma/schema.prisma`, `prisma/migrations/20261226120000_phase06_handover_attempt_lockout` | **CRITICAL** | **Guaranteed HTTP 500 on admin claim detail:** Repaired in Phase 06 (`final/06-core-recovery-workflow`) — added persistent `attempts`/`maxAttempts` columns to `HandoverChallenge` via additive migration and corrected `completedAt` → `confirmedAt`. Verified `HTTP 200` in `phase06-core-recovery-workflow.test.ts`. | `READY_FOR_REVIEW` | Phase 06 |
| **A-3** | `src/lib/services/claims.client.ts`, `src/components/claims/HandoverModal.tsx` | **CRITICAL** | **Handover OTP modal always fails in UI:** Repaired in Phase 06 (`final/06-core-recovery-workflow`) — `ClaimService.initiateHandover()` now reads `data.handover?.exchangeOtp` and `data.handover?.expiresAt`, added `regenerateHandoverCode()`, and redesigned `HandoverModal.tsx`. Verified in multi-account Desktop/Mobile Playwright E2E. | `READY_FOR_REVIEW` | Phase 06 |
| **A-4** | `src/middleware.ts:154`, `src/app/college-admin/page.tsx:66`, `src/lib/auth/tenant.ts:183-197` | **CRITICAL** | **`CAMPUS_SECURITY` 403 lockout:** Middleware routes `CAMPUS_SECURITY` into `/college-admin`, whose page fires 8 `GET /api/college-admin/*` requests gated by `requireCollegeAdmin()` — all return `403 Forbidden`, rendering the security desk unusable. | `PENDING` | Phase 11 |
| **A-5** | `worker/index.ts:99,183-210`, `worker/campusWorker.ts:132-160` | **CRITICAL** | **Optional hybrid workers always score 0:** Both worker loops omit `type` and `locationBuilding` when calling `evaluateItemMatch()`, failing eligibility so every pair scores `0`; `worker/index.ts:99` `EMAIL` handler is a `console.log` stub. | `PENDING` | Phase 15 |

### HIGH (8)

| ID | File Path & Lines | Severity | Defect & Reproduction Evidence | Status | Assigned Phase |
| --- | --- | --- | --- | --- | --- |
| **B-9** | `src/lib/services/matches.client.ts`, `src/app/matches/page.tsx`, `src/lib/services/items.client.ts`, `src/app/discover/page.tsx`, `src/app/items/[id]/page.tsx` | **HIGH** | **Broken frontend-to-API contracts:** All 5 contracts repaired across Phase 05 (`items`/`discover`/`flag`) & Phase 06 (`matches.client.ts` `dismissMatch` now calls `POST /api/matches/[id]/dismiss`, added `restoreMatch` calling `POST /api/matches/[id]/restore`, and `recalculateMatches` reads `data.matchesCreated`). | `READY_FOR_REVIEW` | Phases 05 & 06 |
| **A-6** | `src/app/api/platform-admin/matching/route.ts:91` | **HIGH** | **Runtime Prisma crash on `retryFailed`:** Repaired in Phase 06 (`final/06-core-recovery-workflow`) — replaced `errorMessage: null` with `error: null`, `leaseExpiresAt: null`, `assignedWorkerId: null`. Verified `HTTP 200` in `phase06-core-recovery-workflow.test.ts`. | `READY_FOR_REVIEW` | Phase 06 |
| **A-7** | `src/app/api/college-admin/overview/route.ts` | **HIGH** | **Reported-message counter permanently reads `0`:** Repaired in Phase 07 (`final/07-messaging-notifications`) — updated query to `status: 'PENDING'` with 3-branch campus scoping (`conversation.collegeId`, `conversation.item.collegeId`, or `conversation.claim.item.collegeId`) matching `POST /api/messages/[id]/report`. Verified in `phase07-messaging-notifications.test.ts`. | `READY_FOR_REVIEW` | Phase 07 |
| **A-8** | `src/components/platform-admin/StudentsSection.tsx:135,194` | **HIGH** | **Wrong item count & HTTP 500 on user status update:** Renders `u._count?.items` (API returns `_count.reportedItems`); status dropdown sends invalid `UserStatus` enum `PENDING_VERIFICATION` directly to Prisma → `500`. | `PENDING` | Phase 11 |
| **A-9** | `src/components/platform-admin/SettingsSection.tsx:200` | **HIGH** | **Match threshold scale mismatch (100× error):** UI restricts `defaultMatchThreshold` to `0.1–1.0`, while `matchEngine.ts:474` and `init-production.ts:144` operate on `25–95` integer percentages (`55`). Saving from UI corrupts matching sensitivity. | `PENDING` | Phase 11 |
| **A-10** | `src/app/api/items/route.ts`, `src/app/api/items/[id]/route.ts`, `src/server/services/item.service.ts`, `src/components/reports/MultiStepReportForm.tsx`, `src/components/claims/ClaimForm.tsx` | **HIGH** | **Silent data loss on reporting & claims:** Repaired in Phase 05 (`final/05-student-marketplace-experience`) — `secondaryColor`, `locationId`, `locationSpecifics`, `timeIncident`, `officeLocationNotes`, `finderQuestions`, public `images`, and structured encrypted `privateEvidence` now persist & round-trip cleanly across `POST/GET/PATCH /api/items*`, and `ClaimForm.tsx` dynamically renders custom `finderQuestions`. Verified in `phase05-student-marketplace.test.ts` & Playwright E2E. | `READY_FOR_REVIEW` | Phase 05 |
| **A-11** | `public/sw.js:21,62,90-103`, `src/app/offline/page.tsx` | **HIGH** | **Broken offline fallback & SW update race:** `/offline` is a `'use client'` page requiring `/_next/static/*` CSS/JS chunks that `sw.js` excludes from caching, yielding unstyled HTML and a dead `"Try Again"` button offline. Unconditional `self.skipWaiting()` bypasses `PwaManager`'s safe update prompt. | `PENDING` | Phase 12 |
| **A-13** | `.github/workflows/production-deploy.yml`, `.github/workflows/staging-deploy.yml` | **HIGH** | **Broken legacy deploy workflows:** `production-deploy.yml` pins Node 20, omits `DIRECT_URL`, hardcodes Vultr IP `108.61.202.125`, and curls unauthenticated `/api/items?limit=1` (`401`). `staging-deploy.yml` references missing `docker/Dockerfile` and dead `event_name == 'push'` check on `workflow_dispatch`. | `PENDING` | Phase 15 |

### MEDIUM (7)

| ID | File Path & Lines | Severity | Defect & Reproduction Evidence | Status | Assigned Phase |
| --- | --- | --- | --- | --- | --- |
| **B-7** | `src/components/auth/StudentLoginForm.tsx`, `src/app/auth/register/page.tsx` | **MEDIUM** | **Generic OAuth redirect errors & hardcoded unapproved `iilm.edu` placeholders:** Repaired on `final/02-auth-institutional-verification` — `StudentLoginForm.tsx` now displays distinct alerts for `admin_password_mfa_required`, `registration_closed`, `membership_pending_approval`, `membership_declined`, and `account_suspended`; removed hardcoded `name@iilm.edu` placeholders on `/register` and `/login`, and `/register` now auto-defaults to `No University Email` (`manual_review`) when `approvedDomainsCount === 0` with an unconfirmed-domain notice on the `"University Email"` tab. Visually verified across `1440×900` & `390×844`. | `READY_FOR_REVIEW` | Phase 02 |
| **B-8** | `src/app/robots.ts`, `src/app/sitemap.ts`, Vercel Domain Settings (`lostlink.cv` ↔ `www.lostlink.cv`) | **MEDIUM** | **Canonical domain redirect mismatch:** Live check (`2026-12-26`) confirmed `https://lostlink.cv` returns `HTTP 308` → `https://www.lostlink.cv/`, while `robots.txt` (`Sitemap: https://lostlink.cv/sitemap.xml`) and `APP_URL` emit apex `https://lostlink.cv` URLs. | `PENDING` | Phase 05 / 15 + Operator |
| **B-10** | `src/server/services/notification.service.ts`, `src/lib/notifications/webPush.ts`, `src/app/api/notifications/{preferences,push}/route.ts`, `src/app/notifications/page.tsx`, `src/components/reports/MultiStepReportForm.tsx`, `src/app/claims/[id]/page.tsx`, `src/app/api/cron/maintenance/route.ts` | **MEDIUM** | **Unwired code-level integrations:** All 4 integrations repaired across Phases 01, 05, 06, & 07 — (1) preference-gated transactional email & zero-dependency RFC 8291/8292 Web Push dispatch wired across all 6 workflow families (`Phase 07`); (2) `/api/campuses/[id]/locations` picker (`Phase 05`); (3) claim `cancel`/`dispute`/`evidence`/`request-evidence` and handover `regenerate` UI controls (`Phase 06`); (4) `/api/cron/maintenance` `Item.expiresAt` closure (`Phase 01`). | `READY_FOR_REVIEW` | Phases 01, 05, 06, 07 |
| **A-14** | `src/data/colleges.ts`, `src/data/mockData.ts`, `src/lib/storage/localStore.ts`, `src/context/AuthContext.tsx` | **MEDIUM** | **1,126+ lines of mock demo data bundled into production client JS:** Imported at top level by `AuthContext.tsx`, `colleges.client.ts`, `localStore.ts`, and `RoleSwitcher.tsx`. | `PENDING` | Phase 01 / 06 |
| **A-15** | `src/lib/services/{index,analytics.client}.ts`, `src/server/{repositories,services}/*`, `Dockerfile`, `k8s/` | **MEDIUM** | **Remaining dead code & duplicate manifests:** 6 dead files removed in PR #3 (`ef3ec86`); UI primitives reclaimed in Phase 03; dead `src/lib/matching/engine.ts` deleted & `handover.service.ts` unified into active routes in Phase 06. Remaining unused modules (`analytics.client.ts`, `lib/services/index.ts`, legacy `/api/admin/*` + `/api/dashboard/*` duplicates, Docker/K8s manifests) remain. | `IN_PROGRESS` *(matching engine deleted & handover.service unified in Phase 06)* | Phases 06 & 15 |
| **A-16** | `prisma/schema.prisma`, `prisma/init-production.ts`, `prisma/migrations/20261226000000_phase01_db_integrity_indexes_rls_sync`, `src/app/api/college-admin/{campuses,locations}/route.ts` | **MEDIUM** | **Schema/migration drift & incomplete campus CRUD:** Schema index sync (`Item_custodyStatus_idx`, `Item_expiresAt_idx`) and `domainVerificationStatus` default (`'PENDING_VERIFICATION'`) **fixed in Phase 01** (`final/01-database-infrastructure`); campus/location `PATCH`/`DELETE` routes remain scheduled for Phase 04. | `IN_PROGRESS` *(schema sync `READY_FOR_REVIEW`)* | Phase 01 / 04 |
| **A-18** | `src/app/messages/page.tsx`, `src/app/api/conversations/[id]/messages/route.ts`, `src/app/api/conversations/route.ts` | **MEDIUM** | **Permanent truncation after 50 messages & broken deep links:** Repaired in Phase 07 (`final/07-messaging-notifications`) — implemented reverse-chronological cursor pagination (`?before=`, `?after=`, `?markRead=false`) + `"Load earlier messages"`, wired `?conversationId=` deep links from `/items/[id]` & `/claims/[id]`, exact SQL unread counts, genuine Sending/Sent/Read/Not delivered + idempotent Retry, and asymmetric `blockedByMe`/`blockedByOther` banners. Verified in `phase07-messaging-notifications.test.ts` & Desktop/Mobile Playwright E2E. | `READY_FOR_REVIEW` | Phase 07 |

### LOW (2)

| ID | File Path & Lines | Severity | Defect & Reproduction Evidence | Status | Assigned Phase |
| --- | --- | --- | --- | --- | --- |
| **A-19** | `src/app/colleges/page.tsx` + 10 remaining legacy admin hooks | **LOW** | **Lint warnings, duplicate dashboard & micro-copy:** Dashboard unified in Phase 05; `/matches/page.tsx` and `/claims/[id]/page.tsx` hook warnings resolved in Phase 06 (`11` legacy warnings remain solely in `/colleges`, `RequestCollegeModal`, and `platform-admin/*`). | `IN_PROGRESS` *(recovery pages `0` warnings in Phase 06)* | Phases 05, 06, 11, 12 |
| **B-11** | Root `*.md` historical docs (`IILM_LAUNCH_GUIDE.md` etc.) & `src/lib/matching/engine.test.ts` | **LOW** | **Stale historical docs & legacy unit test:** `src/lib/matching/engine.test.ts` rewritten in Phase 06 to test authoritative `src/lib/matching/matchEngine.ts` (8 passing unit tests); historical root v1/v2 docs cleanup remains Phase 15. | `IN_PROGRESS` *(`engine.test.ts` migrated in Phase 06)* | Phases 06 & 15 |

---

## 2. Completed & Merged Bugs on `origin/main` (`6ff886d`)

| ID | Severity | File Path(s) | Defect Resolved | Merged In | Status |
| --- | --- | --- | --- | --- | --- |
| **A-12** | HIGH | `src/components/ui/Modal.tsx`, `src/components/common/MobileBottomNav.tsx` | Added Tab/Shift+Tab focus traps, `Escape` dismissal, body scroll lock, and focus restoration on close. | PR #4 (`48174d9`) | `COMPLETE` |
| **A-17** | MEDIUM | `src/components/common/Footer.tsx` | Added `pb-24 md:pb-0` clearance so fixed 64px mobile bottom nav no longer overlaps footer links. | PR #4 (`48174d9`) | `COMPLETE` |
| **B-1** | HIGH | `src/app/auth/register/page.tsx`, `src/components/feedback/ServiceStatusNotice.tsx` | Replaced raw DB schema errors on `503` with calm student-friendly `ServiceStatusNotice` + retry & reference ID. | PR #5 (`794222a`) | `COMPLETE` |
| **B-2** | MEDIUM | `src/components/ui/OtpInput.tsx` | Fixed non-existent Tailwind v3 `h-13` class to `h-[52px] sm:h-14` for mobile touch targets. | PR #5 (`794222a`) | `COMPLETE` |
| **B-3** | MEDIUM | `src/styles/tokens.css` | Darkened subtle ink token from `4.3:1` to `#53655A` light / `#93A79A` dark (`>=5.4:1` WCAG AA). | PR #5 (`794222a`) | `COMPLETE` |
| **B-4** | MEDIUM | `src/components/auth/AuthSplitShell.tsx` | Changed split-aside panel to `lg:sticky lg:top-0 lg:h-screen` to prevent clipping on tall `/register` form. | PR #5 (`794222a`) | `COMPLETE` |
| **B-5** | MEDIUM | `src/tests/admin-onboarding-auth.test.ts` | Eliminated cross-file `Claim` fixture order flake in `Scenario M` on fresh seeded databases. | PR #5 (`794222a`) | `COMPLETE` |
| **B-6** | LOW | `src/components/common/MobileBottomNav.tsx` | Copied `triggerRef.current` inside `useEffect` cleanup to resolve hook lint warning. | PR #5 (`794222a`) | `COMPLETE` |
| **B-12** | HIGH | `src/app/contact/page.tsx`, `src/app/api/support/contact/route.ts` | Fixed broken support contact payload/response contract (`category`/`referenceId` vs `topic`/`ticketId`, missing `TurnstileWidget`) that caused HTTP `400` on every public `/contact` submission. | Phase 04 (`final/04-public-auth-onboarding`) | `READY_FOR_REVIEW` |
| **B-13** | HIGH | `src/app/onboarding/student/page.tsx`, `src/app/api/onboarding/student/route.ts`, `src/app/api/auth/login/route.ts`, `src/app/auth/verify-college/page.tsx`, `src/app/auth/forgot-password/page.tsx` | Removed fake pre-filled academic defaults (`'B.Tech Computer Science'` etc.), fixed `PENDING` manual-review `403` onboarding dead-end without promoting membership, repaired bare `/auth/verify-college` login redirect & `"Change email"` middleware loop, fixed `name@iilm.edu` placeholder on forgot-password, and wired safe `intent`/`from` redirects. | Phase 04 (`final/04-public-auth-onboarding`) | `READY_FOR_REVIEW` |
