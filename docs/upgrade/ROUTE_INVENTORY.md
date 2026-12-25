# LostLink 3.0 — Complete Route Inventory (Phase 00)

Verified directly against `src/app/` on branch `upgrade/00-repository-audit` (`79a20e1`): **42 Next.js App Router files** (35 page routes + 7 framework/metadata files) and **107 API Route Handlers**.

---

## 1. Frontend & Metadata Routes (`src/app/**`)

| Route Path | File Path | Access / Middleware | Current Issues & Duplication | Phase 01 Route Group |
| --- | --- | --- | --- | --- |
| `/` | `src/app/page.tsx` | Public (SSR dynamic) | Clean public landing; redesign with LostLink 3.0 visual system & tagline in Phase 05 | `(public)` |
| `/about` | `src/app/about/page.tsx` | Public (static) | Redesign for IILM University campus clarity | `(public)` |
| `/faq` | `src/app/faq/page.tsx` | Public (static) | Redesign & align copy with updated claim/handover/OTP rules | `(public)` |
| `/help` | `src/app/help/page.tsx` | Public (static) | Consolidate with How It Works & safety guidance | `(public)` |
| `/contact` | `src/app/contact/page.tsx` | Public (static) | Working contact form w/ Turnstile | `(public)` |
| `/privacy` | `src/app/privacy/page.tsx` | Public (static) | Review retention/Indian privacy disclosures in Phase 05/13 | `(public)` |
| `/terms` | `src/app/terms/page.tsx` | Public (static) | Review custody & disclaimer copy | `(public)` |
| `/colleges` | `src/app/colleges/page.tsx` | Public (gated by multi-uni flag) | Hidden in IILM single-uni launch; lint hook warning (`L146`) | `(public)` |
| `/offline` | `src/app/offline/page.tsx` | Public (static) | **A-11:** `'use client'` page loses styles/hydration offline because `/_next/static/*` isn't cached | `(public)` |
| `/login` | `src/app/login/page.tsx` | Public | Identical wrapper to `/auth/login`; keep URL alias cleanly | `(auth)` |
| `/auth/login` | `src/app/auth/login/page.tsx` | Public | Duplicate of `/login`; uses `StudentLoginForm` | `(auth)` |
| `/register` | `src/app/register/page.tsx` | Public | Wrapper around `/auth/register`; keep URL alias cleanly | `(auth)` |
| `/auth/register` | `src/app/auth/register/page.tsx` | Public | Repaired state machine; align to Phase 02/03 design & OTP UX | `(auth)` |
| `/auth/verify-college` | `src/app/auth/verify-college/page.tsx` | Public / Pending | Upgrade to 6-slot OTP input w/ paste, autofill, keyboard nav & change-email in Phase 03 | `(auth)` |
| `/auth/forgot-password` | `src/app/auth/forgot-password/page.tsx` | Public | Working; align to Phase 02 design tokens | `(auth)` |
| `/auth/reset-password` | `src/app/auth/reset-password/page.tsx` | Public | Working; align to Phase 02 design tokens | `(auth)` |
| `/auth/accept-invite` | `src/app/auth/accept-invite/page.tsx` | Public | Working UI; backend needs **M-7** token hashing & active-college/suspended guards | `(auth)` |
| `/college-admin/login` | `src/app/college-admin/login/page.tsx` | Public | Add mandatory MFA enrollment flow in Phase 03/11 | `(auth)` |
| `/platform-admin/login` | `src/app/platform-admin/login/page.tsx` | Public | Add mandatory MFA enrollment flow in Phase 03/11 | `(auth)` |
| `/onboarding/student` | `src/app/onboarding/student/page.tsx` | Authenticated (`STUDENT`) | Expand to collect enrollment/roll, department, program, academic year, campus (Phase 04) | `(student)` |
| `/dashboard` | `src/app/dashboard/page.tsx` | Authenticated | Duplicate sub-nav, misses incoming Found claims & Found matches (Phase 06) | `(student)` |
| `/campus/[slug]/dashboard` | `src/app/campus/[slug]/dashboard/page.tsx` | Authenticated | Divergent legacy dashboard w/ 2 lint warnings; unify with `/dashboard` | `(student)` |
| `/discover` | `src/app/discover/page.tsx` | Authenticated | Client-only sorting on page 1, broken `POTENTIAL_MATCH` filter, wrong total count (Phase 07) | `(student)` |
| `/report/lost` | `src/app/report/lost/page.tsx` | Authenticated | Uses `MultiStepReportForm`; drops 4 optional fields & unscoped localStorage draft (Phase 07) | `(student)` |
| `/report/found` | `src/app/report/found/page.tsx` | Authenticated | Uses `MultiStepReportForm`; `finderQuestions` ignored by `ClaimForm` (Phase 07/09) | `(student)` |
| `/items/[id]` | `src/app/items/[id]/page.tsx` | Authenticated | Missing owner Edit/Custody/Resolve UI; flag action routes to `/api/support/contact` | `(student)` |
| `/matches` | `src/app/matches/page.tsx` | Authenticated | **A-1:** Crashes via `MatchComparison.tsx:41`; broken confidence filters; no restore UI | `(student)` |
| `/claims` | `src/app/claims/page.tsx` | Authenticated | Ignores `?lostId=`; collapses 9 claim statuses to 5 | `(student)` |
| `/claims/[id]` | `src/app/claims/[id]/page.tsx` | Authenticated | **A-3:** Handover code generation broken; missing cancel/dispute/evidence/regenerate/proof-image UI | `(student)` |
| `/messages` | `src/app/messages/page.tsx` | Authenticated | **A-18:** Truncates at 50 messages; ignores `?conversationId=`; broken blocked-party message | `(student)` |
| `/notifications` | `src/app/notifications/page.tsx` | Authenticated | No Load More pagination; email/push preferences saved but never dispatched | `(student)` |
| `/profile` | `src/app/profile/page.tsx` | Authenticated | Add re-auth prompt for account deletion (**M-12**) & MFA setup guard (**H-3**) | `(student)` |
| `/settings` | `src/app/settings/page.tsx` | Redirect → `/profile` | Keep redirect or merge preferences clearly | `(student)` |
| `/admin` | `src/app/admin/page.tsx` | Redirect → `/college-admin` | Legacy redirect alias | `(college-admin)` |
| `/college-admin` | `src/app/college-admin/page.tsx` | Staff (`COLLEGE_ADMIN`, `MODERATOR`, `CAMPUS_SECURITY`) | **A-4** (`CAMPUS_SECURITY` 403s), **A-7**, missing search/filters/pagination/edit-locations/moderation actions | `(college-admin)` |
| `/platform-admin` | `src/app/platform-admin/page.tsx` | `PLATFORM_ADMIN` | **A-8**, **A-9**, duplicate sidebar entries, missing pagination across 8 tables, static `SecuritySection` | `(platform-admin)` |
| Framework / SEO | `layout.tsx`, `error.tsx`, `not-found.tsx`, `manifest.ts`, `robots.ts`, `sitemap.ts` | Global | `layout.tsx` self-hosts WOFF2 fonts cleanly; fix mobile `<Footer />` bottom padding (**A-17**) | Root |

---

## 2. API Route Inventory (All 107 Handlers — `src/app/api/**/route.ts`)

### Authentication, Sessions, MFA & Onboarding (20 routes)

| Route | Methods | Auth | Role / Access | Tenant Scope | Rate Limit | Audit Findings |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/auth/register` | POST | Public | Student signup + Turnstile | Domain / default inst | IP only | **H-1**, **M-2**, **M-3**, **M-4** |
| `/api/auth/send-registration-otp` | POST | Public | Non-existing student (unused by UI) | Domain-resolved | IP + Email | **M-2**, **M-3** |
| `/api/auth/send-otp` | POST | Public | Blocks admin/mod/suspended | Domain-resolved | IP + Email | **H-1**, **H-4**, **M-3** |
| `/api/auth/login-otp` | POST | Public | Blocks admin/mod | Domain-resolved | IP + Email | **H-1**, **H-2**, **H-4**, **M-3** |
| `/api/auth/resend-otp` | POST | Public | Unverified active user | Domain / manual | IP+Email only | **M-2**, **M-3** |
| `/api/auth/verify-college` | POST | Public / Opt | Blocks admin/mod | Domain / manual | IP+Email only | **H-1**, **H-2**, **H-4**, **M-3** |
| `/api/auth/login` | POST | Public | Active accounts + Turnstile | Staff membership | IP + Email | **H-4**, **H-7**, **M-10**, **L-2** |
| `/api/auth/logout` | POST | Session | Self | N/A | None | OK |
| `/api/auth/me` | GET | Session | Self (`null` if unauth) | N/A | None | OK (`no-store`) |
| `/api/auth/google` | GET | Public | OAuth init (PKCE + state) | Enforced in callback | None | **L-1** (host fallback) |
| `/api/auth/google/callback` | GET | Public | Blocks MFA & `PLATFORM_ADMIN` | Domain / verified | IP | **H-4**, **M-8** |
| `/api/auth/forgot-password` | POST | Public | Active user + Turnstile | N/A | IP + Email | OK |
| `/api/auth/reset-password` | POST | Public | Token holder (SHA-256) | N/A | IP | OK |
| `/api/auth/mfa/setup` | POST | Auth | Self | N/A | User | **H-3** (silently disables active MFA) |
| `/api/auth/mfa/verify` | POST | Auth | Self | N/A | User | **L-2** (no session rotation) |
| `/api/auth/mfa/disable` | POST | Auth | Self (pwd + TOTP) | N/A | User | **H-4**, **L-2** |
| `/api/auth/accept-invite` | GET, POST | Public | Invite token holder | Invite college | IP | **M-7** |
| `/api/auth/resolve-college` | GET, POST | Public | Active verified domain lookup | Active verified | IP | OK |
| `/api/auth/sandbox-status` | GET | Public | Public status (`false` in prod/preview) | N/A | None | OK |
| `/api/onboarding/student` | GET, POST | Auth | `STUDENT` + verified membership | Active verified | User + IP | OK |

### Users, Items, Matching, Claims & Handovers (19 routes)

| Route | Methods | Auth | Role / Access | Tenant Scope | Rate Limit | Audit Findings |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/users/me` | GET, PATCH, DELETE | Auth | Self | N/A | PATCH only | **M-12** (DELETE lacks re-auth & storage cleanup) |
| `/api/users/me/items` | GET | Auth | Self | Own items | None | OK |
| `/api/users/me/export` | GET | Auth | Self | Own data | User | OK |
| `/api/items` | GET, POST | Auth | Verified member / `PLATFORM_ADMIN` | Verified college | POST only | **C-1**, **A-10**, **L-3**, **L-4** |
| `/api/items/[id]` | GET, PATCH, DELETE | Auth | Member (GET); Owner/Staff (PATCH/DEL) | Strict GET; owner PATCH/DEL | None | **M-4**, `DELETE` allows `CLAIM_PENDING` |
| `/api/matches` | GET | Auth | Party / Admin | College-scoped | None | Omits `CAMPUS_SECURITY`; excludes `DISMISSED` |
| `/api/matches/[id]` | GET | Auth | Party / CollegeAdmin | Lost item college | None | Missing `PATCH` called by `matches.client.ts:89` |
| `/api/matches/[id]/dismiss` | POST | Auth | Party / CollegeAdmin | Lost item college | None | Global dismiss for both parties; no restore endpoint |
| `/api/matches/recalculate` | POST | Auth | Owner / Admin / `PLATFORM_ADMIN` | Own / Admin college | User | Client expects `matchesFound`, API returns `matchesCreated` |
| `/api/claims` | GET, POST | Auth | Party/Admin (GET); verified member (POST) | Strict college | POST only | OK (missing DB partial unique index — **H-5**) |
| `/api/claims/[id]` | GET, PATCH | Auth | Party / CollegeAdmin | Item college | None | **H-5**, **M-4**, **M-11** |
| `/api/claims/[id]/cancel` | POST | Auth | Claimant / CollegeAdmin | Item college | None | **H-5**, **M-4** (unwired in UI) |
| `/api/claims/[id]/dispute` | POST | Auth | Party / CollegeAdmin | Item college | None | **H-5**, **M-4** (unwired in UI) |
| `/api/claims/[id]/evidence` | POST | Auth | Claimant only | Item college | None | **M-4** (unwired in UI) |
| `/api/claims/[id]/request-evidence` | POST | Auth | Finder / CollegeAdmin | Item college | None | **M-4** (overloads `UNDER_REVIEW`, unwired in UI) |
| `/api/handovers` | POST | Auth | Claimant / Finder / Admin | Item college | None | **A-3**, **H-5**, **M-11**, **L-4** |
| `/api/handovers/[id]` | GET | Auth | Party / CollegeAdmin | Item college | None | OK |
| `/api/handovers/[id]/confirm` | POST | Auth | Finder / CustodyStaff | Item college | ID+IP | **H-5** (bypassable RL, no persistent attempt lockout) |
| `/api/handovers/[id]/regenerate` | POST | Auth | Claimant / CollegeAdmin | Item college | None | **H-5**, **L-4** (unwired in UI) |

### Messaging, Notifications, Uploads & Dashboard (15 routes)

| Route | Methods | Auth | Role / Access | Tenant Scope | Rate Limit | Audit Findings |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/conversations` | GET, POST | Auth | Participant / shared college | Shared college | POST only | **M-4** (PENDING user can DM `PLATFORM_ADMIN`), **L-4** |
| `/api/conversations/[id]` | GET, PATCH | Auth | Participant / Admin | Conv/item college | None | OK |
| `/api/conversations/[id]/messages` | GET, POST | Auth | Participant / Admin | Conv/item college | POST only | **A-18** (asc order truncates >50; sync 1.5s ping) |
| `/api/conversations/[id]/read` | POST | Auth | Participant | Participant row | None | Redundant with `GET /messages` |
| `/api/messages/[id]/report` | POST | Auth | Participant (not sender) | Participant row | User | OK |
| `/api/notifications` | GET | Auth | Self | `userId` | None | Cursor unused in UI |
| `/api/notifications/[id]/read` | PATCH | Auth | Self | `userId` | None | OK |
| `/api/notifications/read-all` | POST | Auth | Self | `userId` | None | OK |
| `/api/notifications/preferences` | GET, PATCH | Auth | Self | `userId` | None | Saved but never read by any sender |
| `/api/notifications/push` | GET, POST, DELETE | Auth | Self | `userId` | None | **L-4** (no RL/cap; push never dispatched) |
| `/api/uploads` | POST | Auth | Any active user | Optional college | User + IP | **M-4** (PENDING user uploads to `shared/`) |
| `/api/uploads/presign` | POST | Auth | Any active user | Optional college | User + IP | **M-4**, **M-5** |
| `/api/uploads/private` | GET | Auth | Owner / Party / CollegeAdmin | File / item / claim | None | **C-1** (forged `ItemImage.objectKey` exfiltration) |
| `/api/dashboard/stats` | GET | Auth | Verified member / `PLATFORM_ADMIN` | Verified college | None | Legacy/unused by `/dashboard` |
| `/api/dashboard/activity` | GET | Auth | Verified member / `PLATFORM_ADMIN` | Verified college | None | Legacy/unused by `/dashboard` |

### Public Directory, Support, Health, Cron & Hybrid Workers (16 routes)

| Route | Methods | Auth | Role / Access | Tenant Scope | Rate Limit | Audit Findings |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/colleges` | GET | Public | Public directory | Active non-archived | None | OK |
| `/api/colleges/[id]` | GET | Public | Public directory | Active non-archived | None | OK |
| `/api/colleges/search` | GET | Public | Public directory | Active non-archived | IP | OK |
| `/api/colleges/locations` | GET | Public | Public directory | Active non-archived | None | OK |
| `/api/colleges/request` | POST | Public | Gated by multi-uni + Turnstile | N/A | IP | **L-4** (email-derived domain conflict skip) |
| `/api/campuses/[id]/locations` | GET | Public | Public directory | Active campus/college | None | Unused by `MultiStepReportForm` |
| `/api/config/public` | GET | Public | Public bootstrap | Launch institution | None | OK (`no-store`) |
| `/api/support/contact` | POST | Public | Public + Turnstile | N/A | IP | OK |
| `/api/health` | GET | Public | Health check | N/A | None | OK |
| `/api/health/live` | GET | Public | Liveness probe | N/A | None | OK |
| `/api/health/ready` | GET | Public | Readiness + schema/IILM check | Launch institution | None | OK |
| `/api/cron/maintenance` | GET | Bearer `CRON_SECRET` | Timing-safe secret | Global cleanup | N/A | Never closes items past `Item.expiresAt` |
| `/api/hybrid/status` | GET | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/hybrid/heartbeat` | POST | Worker API key | Active worker key (SHA-256) | Worker college | None | OK (optional legacy worker) |
| `/api/hybrid/jobs/lease` | POST | Worker API key | Active worker key | Worker college | None | OK (optional legacy worker) |
| `/api/hybrid/jobs/[id]/complete` | POST | Worker API key | Assigned worker | Strict `job.collegeId` | None | OK (optional legacy worker) |

### Legacy `/api/admin/*` & College Administration `/api/college-admin/*` (17 routes)

| Route | Methods | Auth | Role / Access | Tenant Scope | Rate Limit | Audit Findings |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/admin/claims` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | Legacy duplicate of `/api/college-admin/claims` |
| `/api/admin/memberships` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | Legacy duplicate of `/api/college-admin/students` |
| `/api/admin/memberships/[id]` | PATCH | Auth | CollegeAdmin/Mod / PlatAdmin | Membership college | None | **M-1** (`COLLEGE_MODERATOR` can suspend `COLLEGE_ADMIN`) |
| `/api/admin/messages/reports` | GET, PATCH | Auth | CollegeAdmin/Mod / PlatAdmin | Conv/item/sender | None | **H-6** (cross-tenant report leak via `sender.memberships`) |
| `/api/admin/reports` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | Legacy duplicate |
| `/api/admin/stats` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | Legacy duplicate |
| `/api/college-admin/overview` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | **A-4**, **A-7** (`OPEN` vs `PENDING`), **M-11** |
| `/api/college-admin/audit-logs` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | **A-4** |
| `/api/college-admin/campuses` | GET, POST | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | **M-1**, **L-3**, missing `PATCH`/`DELETE` |
| `/api/college-admin/locations` | POST | Auth | CollegeAdmin/Mod / PlatAdmin | Campus college | None | **M-1**, **L-3**, missing `PATCH`/`DELETE` |
| `/api/college-admin/claims` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | **A-4**, **L-3** (`NaN` pagination) |
| `/api/college-admin/claims/[id]` | GET, PATCH | Auth | CollegeAdmin/Mod / PlatAdmin | Item college | None | **A-2** (GET 500 crash), **H-5**, **M-11** |
| `/api/college-admin/handover` | POST | Auth | CustodyStaff / Admin | Item college | User + IP | **H-5** (missing atomic claim guard & competing closure) |
| `/api/college-admin/reports` | GET, PATCH | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved / Item college | None | **A-4**, **L-3** |
| `/api/college-admin/settings` | GET, PATCH | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | **M-1**, **M-6** (`javascript:` XSS), **L-3** |
| `/api/college-admin/students` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | **L-3** (`NaN` pagination) |
| `/api/college-admin/students/[id]` | PATCH | Auth | Role: Admin/Plat; Status: Mod+ | Membership college | None | **C-2** (cross-tenant role escalation, PlatAdmin demotion, no suspend session revoke) |

### Platform Administration `/api/platform-admin/*` (20 routes)

| Route | Methods | Auth | Role / Access | Tenant Scope | Rate Limit | Audit Findings |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/platform-admin/overview` | GET | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/platform-admin/operations` | GET | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/platform-admin/audit-logs` | GET | Auth | `PLATFORM_ADMIN` | Global / filter | None | **L-3** (`NaN` pagination) |
| `/api/platform-admin/applications` | GET, POST | Auth | `PLATFORM_ADMIN` | Global | None | **M-6** (`javascript:` website) |
| `/api/platform-admin/applications/[id]` | PATCH | Auth | `PLATFORM_ADMIN` | Global | None | **M-7** (plaintext invite token) |
| `/api/platform-admin/claims` | GET, PATCH | Auth | `PLATFORM_ADMIN` | Global / filter | None | **H-5**, **M-11**, **L-3** |
| `/api/platform-admin/colleges` | GET, POST | Auth | `PLATFORM_ADMIN` | Global | None | **M-6**, **M-7**, **L-3** |
| `/api/platform-admin/colleges/[id]` | GET, PATCH | Auth | `PLATFORM_ADMIN` | Global | None | **M-6** |
| `/api/platform-admin/colleges/[id]/approve` | POST | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/platform-admin/colleges/[id]/reject` | POST | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/platform-admin/colleges/[id]/suspend` | POST | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/platform-admin/colleges/[id]/reactivate` | POST | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/platform-admin/colleges/[id]/archive` | POST | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/platform-admin/colleges/[id]/domain-verification` | GET, POST | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/platform-admin/colleges/[id]/invite-admin` | POST | Auth | `PLATFORM_ADMIN` | Active college | None | **M-7** (plaintext invite token) |
| `/api/platform-admin/matching` | GET, POST | Auth | `PLATFORM_ADMIN` | Global | None | **A-6** (`retryFailed` crashes on `errorMessage`) |
| `/api/platform-admin/reports` | GET, PATCH | Auth | `PLATFORM_ADMIN` | Global / filter | None | **L-3** (enum/`NaN` 500s) |
| `/api/platform-admin/settings` | GET, PATCH | Auth | `PLATFORM_ADMIN` | Global | None | **L-2** (`maintenanceMode`), **L-3** (arbitrary keys) |
| `/api/platform-admin/users` | GET | Auth | `PLATFORM_ADMIN` | Global / filter | None | **A-8**, **L-3** (enum/`NaN` 500s) |
| `/api/platform-admin/users/[id]/status` | PATCH | Auth | `PLATFORM_ADMIN` | Global | None | OK |
