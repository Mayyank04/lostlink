# LostLink 3.0 — Persistent Bug Tracker

Tracks all confirmed non-security architectural, runtime, UI, accessibility, and infrastructure defects discovered during Phase 00 and subsequent phases. Security vulnerabilities are tracked separately in [`SECURITY_FINDINGS.md`](./SECURITY_FINDINGS.md).

**Status Values:** `PENDING` | `IN_PROGRESS` | `AUDITING` | `TESTING` | `BLOCKED` | `READY_FOR_REVIEW` | `COMPLETE`

---

## Summary Counts

| Status | Count | IDs |
| --- | --- | --- |
| `COMPLETE` | 8 | `A-12`, `A-17`, `B-1`, `B-2`, `B-3`, `B-4`, `B-5`, `B-6` |
| `READY_FOR_REVIEW` | 1 | `B-7` |
| `PENDING` | 17 | `A-1`–`A-11`, `A-13`–`A-16`, `A-18`, `A-19` |

---

## Baseline Audit Bugs (`A-1` – `A-19`)

| ID | Severity | File Path(s) | Defect Description | Target Phase | Status | Verification Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| **A-1** | CRITICAL | `src/components/matching/MatchComparison.tsx:35-42,167`, `src/app/matches/page.tsx:96-98` | Reads undefined `breakdown.timePlausibility` (server returns `chronology`/`description`) causing runtime `TypeError` on `/matches`; filter checks `high`/`medium` instead of `strong`/`possible`/`low`. | Phase 08 | `PENDING` | Phase 00 audit |
| **A-2** | CRITICAL | `src/app/api/college-admin/claims/[id]/route.ts:47-55` | `GET` selects non-existent Prisma fields `attempts`, `maxAttempts`, `completedAt` on `HandoverChallenge` → runtime HTTP `500`. | Phase 09 | `PENDING` | Phase 00 audit |
| **A-3** | CRITICAL | `src/lib/services/claims.client.ts:251-255`, `src/components/claims/HandoverModal.tsx:53` | `initiateHandover()` reads `data.handoverCode` instead of `data.handover.exchangeOtp`, causing UI errors even when server rotates OTP. | Phase 09 | `PENDING` | Phase 00 audit |
| **A-4** | CRITICAL | `src/middleware.ts`, `src/app/college-admin/page.tsx:66`, `src/lib/auth/tenant.ts` | `CAMPUS_SECURITY` routed into `/college-admin`, which calls 8 GET endpoints gated by `requireCollegeAdmin()` → all return `403`. | Phase 11 | `PENDING` | Phase 00 audit |
| **A-5** | CRITICAL | `worker/index.ts:183-210`, `worker/campusWorker.ts:132-160` | Legacy optional workers omit `type` & `locationBuilding` when calling `evaluateItemMatch()`, scoring `0`; `EMAIL` job handler is a `console.log` stub. | Phase 15 | `PENDING` | Phase 00 audit |
| **A-6** | HIGH | `src/app/api/platform-admin/matching/route.ts:91` | `retryFailed: true` updates non-existent column `MatchingJob.errorMessage` (schema column is `error`). | Phase 08 | `PENDING` | Phase 00 audit |
| **A-7** | HIGH | `src/app/api/college-admin/overview/route.ts:84-90` | Counts `messageReport` with `status: 'OPEN'`, while `POST /api/messages/[id]/report` writes `status: 'PENDING'`. | Phase 11 | `PENDING` | Phase 00 audit |
| **A-8** | HIGH | `src/components/platform-admin/StudentsSection.tsx:135,194` | Renders `u._count?.items` (always `0`; API returns `_count.reportedItems`); dropdown sends invalid `PENDING_VERIFICATION` `UserStatus` enum → `500`. | Phase 11 | `PENDING` | Phase 00 audit |
| **A-9** | HIGH | `src/components/platform-admin/SettingsSection.tsx:200` | Expects `defaultMatchThreshold` on `0.1–1.0` scale whereas matching engine & DB seed use `25–95` integer percentages (`55`). | Phase 11 | `PENDING` | Phase 00 audit |
| **A-10** | HIGH | `src/app/api/items/route.ts:15-56`, `src/components/reports/MultiStepReportForm.tsx` | Form collects `secondaryColor`, `locationRoomOrSpecifics`, `timeOccurred`, `officeLocationNotes`, and `finderQuestions`, but backend strips first 4 and `ClaimForm.tsx` ignores `finderQuestions`. | Phase 07 / 09 | `PENDING` | Phase 00 audit |
| **A-11** | HIGH | `public/sw.js:21,62,90-103`, `src/app/offline/page.tsx` | `/offline` depends on uncached `/_next/static/*` chunks; unconditional `self.skipWaiting()` bypasses safe update prompt. | Phase 12 | `PENDING` | Phase 00 audit |
| **A-12** | HIGH | `src/components/ui/Modal.tsx`, `src/components/common/MobileBottomNav.tsx` | Missing Tab/Shift+Tab focus traps, `Escape` dismissal, body scroll lock, and focus restoration on close. | Phase 02a | `COMPLETE` | Fixed in PR #4 (`48174d9`) |
| **A-13** | HIGH | `.github/workflows/production-deploy.yml`, `.github/workflows/staging-deploy.yml` | Legacy workflows hardcode Node 20, Vultr IP `108.61.202.125`, missing `DIRECT_URL`, missing `docker/Dockerfile`, and unauthenticated `/api/items` curl. | Phase 15 | `PENDING` | Phase 00 audit |
| **A-14** | MEDIUM | `src/data/colleges.ts`, `src/data/mockData.ts`, `src/context/AuthContext.tsx` | 1,126 lines of static demo data imported at top level into client bundle. | Phase 06 | `PENDING` | Phase 00 audit |
| **A-15** | MEDIUM | Dead code & duplicate infra files | 6 dead files removed in Phase 01 (PR #3); remaining dead components/duplicate `engine.ts`/Docker manifests tracked for Phases 08 & 15. | Phase 01 / 08 / 15 | `PENDING` | Partial in PR #3 (`ef3ec86`) |
| **A-16** | MEDIUM | `prisma/schema.prisma`, `prisma/init-production.ts`, `api/college-admin/{campuses,locations}` | 4 migration indexes undeclared in `schema.prisma`; `domainVerificationStatus` writes `'PENDING_VERIFICATION'` vs `'PENDING'`; campuses/locations lack `PATCH`/`DELETE`. | Phase 04 | `PENDING` | Phase 00 audit |
| **A-17** | MEDIUM | `src/components/common/Footer.tsx` | Fixed 64px mobile bottom nav overlapped footer links on mobile viewports. | Phase 02a | `COMPLETE` | Fixed `pb-24 md:pb-0` in PR #4 (`48174d9`) |
| **A-18** | MEDIUM | `src/app/messages/page.tsx`, `src/app/api/conversations/[id]/messages/route.ts` | Ascending `take: 50` without pagination makes message #51+ unreachable; `?conversationId=` query param ignored; read receipts not rendered. | Phase 10 | `PENDING` | Phase 00 audit |
| **A-19** | LOW | `src/app/campus/[slug]/dashboard/page.tsx`, 14 admin/page hooks | 15 `react-hooks/exhaustive-deps` warnings; duplicated student dashboard routes. | Phase 06 / 11 | `PENDING` | Phase 00 audit |

---

## Defects Discovered & Fixed During Execution (`B-1` – `B-7`)

| ID | Severity | File Path(s) | Defect Description | Phase | Status | Verification Evidence |
| --- | --- | --- | --- | --- | --- | --- |
| **B-1** | HIGH | `src/app/auth/register/page.tsx`, `src/components/feedback/ServiceStatusNotice.tsx` | Students saw scary red `"Database Setup Incomplete"` / raw schema error copy when production DB migrations were pending; title duplicated body text on first visual pass. | Phase 02b | `COMPLETE` | Verified on `register-503-light.png` & live Vercel `6ff886d` |
| **B-2** | MEDIUM | `src/components/ui/OtpInput.tsx` | Non-existent Tailwind v3 class `h-13` caused short OTP input slots on mobile (`390×844`). | Phase 02b | `COMPLETE` | Fixed to `h-[52px] sm:h-14`; verified on `verify-390-dark.png` (PR #5) |
| **B-3** | MEDIUM | `src/styles/tokens.css` | Subtle ink `#64776C` on `#F5F3EB` measured `4.3:1` (below WCAG AA `4.5:1`). | Phase 02b | `COMPLETE` | Darkened to `#53655A` light / `#93A79A` dark (`>=5.4:1`); live `impeccable detect` 0 contrast findings (PR #5) |
| **B-4** | MEDIUM | `src/components/auth/AuthSplitShell.tsx` | Tall `/register` form clipped left desktop editorial headline on `1440×900` viewport. | Phase 02b | `COMPLETE` | Changed `<aside>` to `lg:sticky lg:top-0 lg:h-screen`; verified in PR #5 |
| **B-5** | MEDIUM | `src/tests/admin-onboarding-auth.test.ts` | `Scenario M` assumed a pre-existing `Claim` row from another test file, flaking on fresh seeded DB runs depending on Vitest file order. | Phase 02b | `COMPLETE` | Deterministic fixture ensured in PR #5 (`794222a`) |
| **B-6** | LOW | `src/components/common/MobileBottomNav.tsx` | React hook cleanup referenced `triggerRef.current` directly (`react-hooks/exhaustive-deps` warning). | Phase 02b | `COMPLETE` | Copied ref to local variable before cleanup in PR #5 (`794222a`) |
| **B-7** | MEDIUM | `src/components/auth/StudentLoginForm.tsx` | OAuth redirect errors `admin_password_mfa_required`, `registration_closed`, and `membership_pending_approval` fell through to a generic Google sign-in error message. | Phase 03 | `READY_FOR_REVIEW` | Explicit user-friendly error messages added and visually inspected on `upgrade/03-auth-otp` |
