# LostLink 3.0 — Complete Route Inventory (`final/00-baseline-audit`)

Verified directly against `src/app/` on `origin/main` (`6ff886ded3831581c579ab62baebcbd4b009da1d`, branch `final/00-baseline-audit`): **43 Next.js App Router non-API files** (`36` `page.tsx` routes + `7` framework/SEO files including `global-error.tsx`) and **107 API Route Handlers** (`136` HTTP method exports: `62 GET`, `53 POST`, `18 PATCH`, `3 DELETE`).

Automated internal-link audit verified **`0` broken internal page links** and verified both hash anchors (`/help#matching` and `/#how-it-works`).

---

## 1. Frontend & Metadata Routes (`src/app/**` — 43 Files)

| Route Path | File Path | Access / Middleware | UI System (`6ff886d`) | Current Issues & Duplication | Target Phase |
| --- | --- | --- | --- | --- | --- |
| `/` | `src/app/page.tsx` | Public (SSR dynamic) | **LostLink 3.0** (Phase 04 refined) | Full first-screen hero framing, semantic contrast badges, links to `/how-it-works` & `/help#matching` | `READY_FOR_REVIEW` (Phase 04) |
| `/how-it-works` | `src/app/how-it-works/page.tsx` | Public (SSR dynamic) | **LostLink 3.0** (Phase 04 new) | Dedicated 4-stage recovery & custody guide linked from `Navbar`, `Footer`, `robots.ts`, `sitemap.ts` | `READY_FOR_REVIEW` (Phase 04) |
| `/about` | `src/app/about/page.tsx` | Public (SSR dynamic) | **LostLink 3.0** (Phase 04) | Redesigned Warm Forest/Cream editorial narrative, single-university aware, non-endorsement disclosure | `READY_FOR_REVIEW` (Phase 04) |
| `/faq` | `src/app/faq/page.tsx` | Public (static) | **LostLink 3.0** (Phase 04) | Category `Tabs` + WAI-ARIA disclosures; accurate IILM & 7-criterion answers | `READY_FOR_REVIEW` (Phase 04) |
| `/help` | `src/app/help/page.tsx` | Public (static) | **LostLink 3.0** (Phase 04 refined) | `PageContainer`, `ProgressBar` 7-criterion `#matching` breakdown, `InlineNotice` safety guide | `READY_FOR_REVIEW` (Phase 04) |
| `/contact` | `src/app/contact/page.tsx` | Public (static) | **LostLink 3.0** (Phase 04) | Redesigned editorial split + fixed `/api/support/contact` `topic`/`ticketId`/`TurnstileWidget` contract (`B-12`) | `READY_FOR_REVIEW` (Phase 04) |
| `/privacy` | `src/app/privacy/page.tsx` | Public (static) | **LostLink 3.0** (Phase 04) | Editorial `Read`-mode layout w/ sticky desktop ToC, accurate 7-criterion & EXIF stripping disclosures | `READY_FOR_REVIEW` (Phase 04) |
| `/terms` | `src/app/terms/page.tsx` | Public (static) | **LostLink 3.0** (Phase 04) | Editorial `Read`-mode layout w/ sticky desktop ToC, custody & non-endorsement terms | `READY_FOR_REVIEW` (Phase 04) |
| `/colleges` | `src/app/colleges/page.tsx` | Public (gated by multi-uni flag) | **LostLink 3.0** (single-uni view) | Single-university notice on Warm Forest/Cream tokens; final hook lint warnings cleared (`A-19` -> `0` repo-wide) | `READY_FOR_REVIEW` (Phase 09) |
| `/offline` & `/offline.html` | `src/app/offline/page.tsx`, `public/offline.html` | Public (static + SW precached) | **LostLink 3.0** (Phase 09 hardened) | **`A-11` closed:** Self-contained zero-chunk `public/offline.html` precached by `sw.js` (`lostlink-static-v3`, form-safe updates) + live online/reconnect detection on `/offline`; `0` unpinned `impeccable detect` findings | `READY_FOR_REVIEW` (Phase 09) |
| `/login` | `src/app/login/page.tsx` | Public | **LostLink 3.0** (PR #5) | Wrapper around `StudentLoginForm` in `AuthSplitShell`; missing explicit alerts for 3 OAuth error codes (`B-7`) | Phase 03 |
| `/auth/login` | `src/app/auth/login/page.tsx` | Public | **LostLink 3.0** (PR #5) | Stable URL alias of `/login` | Phase 03 |
| `/register` | `src/app/register/page.tsx` | Public | **LostLink 3.0** (PR #5) | Wrapper around `/auth/register`; calm `ServiceStatusNotice` on `503` (`B-1` fixed) | Complete (PR #5) |
| `/auth/register` | `src/app/auth/register/page.tsx` | Public | **LostLink 3.0** (PR #5) | Split-screen registration with University Email / No University Email modes | Complete (PR #5) |
| `/auth/verify-college` | `src/app/auth/verify-college/page.tsx` | Public / Pending | **LostLink 3.0** (PR #5) | Upgraded to 6-slot `OtpInput` w/ paste, autofill, keyboard nav & cooldown | Complete (PR #5) |
| `/auth/forgot-password` | `src/app/auth/forgot-password/page.tsx` | Public | **LostLink 3.0** (PR #5) | Rebuilt in `AuthSplitShell` | Complete (PR #5) |
| `/auth/reset-password` | `src/app/auth/reset-password/page.tsx` | Public | **LostLink 3.0** (PR #5) | Rebuilt in `AuthSplitShell` w/ `PasswordInput` | Complete (PR #5) |
| `/auth/accept-invite` | `src/app/auth/accept-invite/page.tsx` | Public | **LostLink 3.0** (PR #5) | UI rebuilt; backend needs `M-7` invite token hashing & status guards | Phase 11 / 13 |
| `/college-admin/login` | `src/app/college-admin/login/page.tsx` | Public | **LostLink 3.0** (PR #5) | Rebuilt in `AuthSplitShell`; pair with mandatory Admin MFA enforcement (`H-4`) | Phase 03 |
| `/platform-admin/login` | `src/app/platform-admin/login/page.tsx` | Public | **LostLink 3.0** (PR #5) | Rebuilt in `AuthSplitShell`; pair with mandatory Admin MFA enforcement (`H-4`) | Phase 03 |
| `/onboarding/student` | `src/app/onboarding/student/page.tsx` | Auth (`STUDENT`) | **LostLink 3.0** (Phase 04) | Rebuilt inside `AuthSplitShell` w/ 5-step progress, zero fake defaults, Step 4 Membership Outcome & Step 5 workflow redirect (`B-13`) | `READY_FOR_REVIEW` (Phase 04) |
| `/dashboard` | `src/app/dashboard/page.tsx` | Auth | Legacy v2 | Duplicate sub-nav; misses incoming Found claims & Found matches; adopt sidebar shell | Phase 06 |
| `/campus/[slug]/dashboard` | `src/app/campus/[slug]/dashboard/page.tsx` | Auth | Legacy v2 | Divergent legacy dashboard w/ 2 lint warnings (`A-19`); unify with `/dashboard` | Phase 06 |
| `/discover` | `src/app/discover/page.tsx` | Auth | Legacy v2 | Wrong total count (`B-9`), client-only page-1 sort, invalid `status=MATCHED` (`B-9`), `dateTo` off-by-one | Phase 07 |
| `/report/lost` | `src/app/report/lost/page.tsx` | Auth | Legacy v2 | Drops 4 optional fields (`A-10`), unscoped `localStorage` draft, missing `CampusLocation` picker (`B-10`) | Phase 07 |
| `/report/found` | `src/app/report/found/page.tsx` | Auth | Legacy v2 | `finderQuestions` ignored by `ClaimForm` (`A-10`, `B-10`); missing `CampusLocation` picker | Phase 07 / 09 |
| `/items/[id]` | `src/app/items/[id]/page.tsx` | Auth | Legacy v2 | Missing owner Edit/Custody/Resolve UI; flag action posts to `/api/support/contact` (`B-9`) | Phase 07 |
| `/matches` | `src/app/matches/page.tsx` | Auth | Legacy v2 | **`A-1`:** Crashes on `breakdown.timePlausibility`; broken confidence filter; `PATCH` 405 (`B-9`); no restore UI | Phase 08 |
| `/claims` | `src/app/claims/page.tsx` | Auth | Legacy v2 | Ignores `?lostId=`; collapses 9 claim statuses to 5 | Phase 09 |
| `/claims/[id]` | `src/app/claims/[id]/page.tsx` | Auth | Legacy v2 | **`A-3`:** `HandoverModal` OTP broken; unwired cancel/dispute/evidence/regenerate controls (`B-10`); lint warning | Phase 09 |
| `/messages` | `src/app/messages/page.tsx` | Auth | Legacy v2 | **`A-18`:** Truncates >50 messages; ignores `?conversationId=`; wrong blocked-party copy | Phase 10 |
| `/notifications` | `src/app/notifications/page.tsx` | Auth | Legacy v2 | No Load More pagination; saved email/push preferences never dispatch (`B-10`) | Phase 10 |
| `/profile` | `src/app/profile/page.tsx` | Auth | Legacy v2 | Needs re-auth prompt for account deletion (`M-12`) & MFA setup guard (`H-3`) | Phase 03 / 13 |
| `/settings` | `src/app/settings/page.tsx` | Redirect → `/profile` | Redirect | Keep redirect alias | Retain |
| `/admin` | `src/app/admin/page.tsx` | Redirect → `/college-admin` | Redirect | Keep legacy redirect alias | Retain |
| `/college-admin` | `src/app/college-admin/page.tsx` | Staff (`COLLEGE_ADMIN`, `MODERATOR`, `CAMPUS_SECURITY`) | Legacy v2 | **`A-4`** (`CAMPUS_SECURITY` 403s), **`A-7`**, missing MFA enrollment banner (`H-4`), missing table pagination & location edit/delete | Phase 03 / 04 / 11 |
| `/platform-admin` | `src/app/platform-admin/page.tsx` | `PLATFORM_ADMIN` | Legacy v2 | **`A-8`**, **`A-9`**, missing MFA banner (`H-4`), 9 hook lint warnings (`A-19`), missing pagination across 8 tables | Phase 03 / 11 |
| Framework / SEO (`7`) | `layout.tsx`, `error.tsx`, `global-error.tsx`, `not-found.tsx`, `manifest.ts`, `robots.ts`, `sitemap.ts` | Global | **LostLink 3.0** (`layout.tsx`) | `A-12` & `A-17` fixed in PR #4; align `robots.ts`/`sitemap.ts` canonical domain with Vercel primary host (`B-8`) | Phase 05 / 15 |

---

## 2. API Route Inventory (All 107 Route Files / 136 Handlers — `src/app/api/**/route.ts`)

### Authentication, Sessions, MFA & Onboarding (20 routes)

| Route | Methods | Auth | Role / Access | Tenant Scope | Rate Limit (`6ff886d`) | Audit Findings (`6ff886d`) |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/auth/register` | POST | Public | Student signup + Turnstile | Domain / default inst | IP only | `H-1`/`M-2` fixed; **`M-3`**, **`M-4`** open on `main` |
| `/api/auth/send-registration-otp` | POST | Public | Non-existing student (unused by UI) | Domain-resolved | IP + Email | `M-2` fixed; **`M-3`** open |
| `/api/auth/send-otp` | POST | Public | Blocks admin/mod/security/suspended | Domain-resolved | IP + Email | `H-1`/`H-4` (security) fixed; **`M-3`** open |
| `/api/auth/login-otp` | POST | Public | Blocks admin/mod/security | Domain-resolved | IP + Email | `H-1`/`H-2`/`H-4` (security)/`M-2` fixed; **`M-3`**, **`L-2`** open |
| `/api/auth/resend-otp` | POST | Public | Unverified active user | Domain / manual | IP+Email composite only | `M-2` fixed; **`M-3`** open |
| `/api/auth/verify-college` | POST | Public / Opt | Blocks admin/mod/security | Domain / manual | IP+Email composite only | `H-1`/`H-2`/`H-4` (security) fixed; **`M-3`** open |
| `/api/auth/login` | POST | Public | Active accounts + Turnstile | Staff membership | IP + Email | `H-7` fixed; **`H-4`**, **`M-10`**, **`L-2`** open |
| `/api/auth/logout` | POST | Session | Self | N/A | None | OK |
| `/api/auth/me` | GET | Session | Self (`null` if unauth) | N/A | None | OK (`no-store`) |
| `/api/auth/google` | GET | Public | OAuth init (PKCE + state) | Enforced in callback | None | **`L-1`** (host fallback) |
| `/api/auth/google/callback` | GET | Public | Blocks MFA & `PLATFORM_ADMIN` | Domain / verified | IP | **`H-4`** (non-MFA staff OAuth), **`M-8`**, **`L-2`** open |
| `/api/auth/forgot-password` | POST | Public | Active user + Turnstile | N/A | IP + Email | OK |
| `/api/auth/reset-password` | POST | Public | Token holder (SHA-256) | N/A | IP | OK |
| `/api/auth/mfa/setup` | POST | Auth | Self | N/A | User | **`H-3`** (silently disables active MFA) |
| `/api/auth/mfa/verify` | POST | Auth | Self | N/A | User | **`L-2`** (no sibling session revocation) |
| `/api/auth/mfa/disable` | POST | Auth | Self (pwd + TOTP) | N/A | User | **`H-4`** (admin can disable MFA), **`L-2`** |
| `/api/auth/accept-invite` | GET, POST | Public | Invite token holder | Invite college | IP | **`M-7`** |
| `/api/auth/resolve-college` | GET, POST | Public | Active verified domain lookup | Active verified | IP | OK |
| `/api/auth/sandbox-status` | GET | Public | Public status (`false` in prod/preview) | N/A | None | OK |
| `/api/onboarding/student` | GET, POST | Auth | `STUDENT` + verified membership | Active verified | User + IP | OK (add `program` field in Phase 04) |

### Users, Items, Matching, Claims & Handovers (19 routes)

| Route | Methods | Auth | Role / Access | Tenant Scope | Rate Limit | Audit Findings (`6ff886d`) |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/users/me` | GET, PATCH, DELETE | Auth | Self | N/A | PATCH only | **`M-12`** (DELETE lacks re-auth & storage cleanup) |
| `/api/users/me/items` | GET | Auth | Self | Own items | None | OK |
| `/api/users/me/export` | GET | Auth | Self | Own data | User | OK |
| `/api/items` | GET, POST | Auth | Verified member / `PLATFORM_ADMIN` | Verified college | POST only | **`C-1`**, **`A-10`**, **`L-3`**, **`L-4`** |
| `/api/items/[id]` | GET, PATCH, DELETE | Auth | Member (GET); Owner/Staff (PATCH/DEL) | Strict GET; owner PATCH/DEL | None | **`M-4`**, `DELETE` allows `CLAIM_PENDING` |
| `/api/matches` | GET | Auth | Party / Admin | College-scoped | None | Omits `CAMPUS_SECURITY`; excludes `DISMISSED` |
| `/api/matches/[id]` | GET | Auth | Party / CollegeAdmin | Lost item college | None | **`B-9`** (missing `PATCH` called by `matches.client.ts:89`) |
| `/api/matches/[id]/dismiss` | POST | Auth | Party / CollegeAdmin | Lost item college | None | Global dismiss for both parties; no restore endpoint |
| `/api/matches/recalculate` | POST | Auth | Owner / Admin / `PLATFORM_ADMIN` | Own / Admin college | User | **`B-9`** (returns `matchesCreated`; UI reads `matchesFound`) |
| `/api/claims` | GET, POST | Auth | Party/Admin (GET); verified member (POST) | Strict college | POST only | Missing DB partial unique index (**`H-5`**) |
| `/api/claims/[id]` | GET, PATCH | Auth | Party / CollegeAdmin | Item college | None | **`H-5`**, **`M-4`**, **`M-11`** |
| `/api/claims/[id]/cancel` | POST | Auth | Claimant / CollegeAdmin | Item college | None | **`H-5`**, **`M-4`**, unwired in UI (**`B-10`**) |
| `/api/claims/[id]/dispute` | POST | Auth | Party / CollegeAdmin | Item college | None | **`H-5`**, **`M-4`**, unwired in UI (**`B-10`**) |
| `/api/claims/[id]/evidence` | POST | Auth | Claimant only | Item college | None | **`M-4`**, unwired in UI (**`B-10`**) |
| `/api/claims/[id]/request-evidence` | POST | Auth | Finder / CollegeAdmin | Item college | None | **`M-4`**, overloads `UNDER_REVIEW`, unwired (**`B-10`**) |
| `/api/handovers` | POST | Auth | Claimant / Finder / Admin | Item college | None | **`A-3`**, **`H-5`**, **`M-11`**, **`L-4`** |
| `/api/handovers/[id]` | GET | Auth | Party / CollegeAdmin | Item college | None | OK |
| `/api/handovers/[id]/confirm` | POST | Auth | Finder / CustodyStaff | Item college | ID+IP | **`H-5`** (bypassable RL, no persistent attempt lockout) |
| `/api/handovers/[id]/regenerate` | POST | Auth | Claimant / CollegeAdmin | Item college | None | **`H-5`**, **`L-4`**, unwired in UI (**`B-10`**) |

### Messaging, Notifications, Uploads & Dashboard (15 routes)

| Route | Methods | Auth | Role / Access | Tenant Scope | Rate Limit | Audit Findings (`6ff886d`) |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/conversations` | GET, POST | Auth | Participant / shared college | Shared college | POST only | **`M-4`** (PENDING user can DM `PLATFORM_ADMIN`), **`L-4`** |
| `/api/conversations/[id]` | GET, PATCH | Auth | Participant / Admin | Conv/item college | None | OK |
| `/api/conversations/[id]/messages` | GET, POST | Auth | Participant / Admin | Conv/item college | POST only | **`A-18`** (asc `take: 50` truncates >50 messages) |
| `/api/conversations/[id]/read` | POST | Auth | Participant | Participant row | None | Redundant with `GET /messages` |
| `/api/messages/[id]/report` | POST | Auth | Participant (not sender) | Participant row | User | OK |
| `/api/notifications` | GET | Auth | Self | `userId` | None | Cursor unused in UI |
| `/api/notifications/[id]/read` | PATCH | Auth | Self | `userId` | None | OK |
| `/api/notifications/read-all` | POST | Auth | Self | `userId` | None | OK |
| `/api/notifications/preferences` | GET, PATCH | Auth | Self | `userId` | None | Saved but never triggers email/push delivery (**`B-10`**) |
| `/api/notifications/push` | GET, POST, DELETE | Auth | Self | `userId` | None | **`L-4`** (no RL/cap), **`B-10`** (never dispatched) |
| `/api/uploads` | POST | Auth | Any active user | Optional college | User + IP | **`M-4`** (PENDING user uploads to `shared/`) |
| `/api/uploads/presign` | POST | Auth | Any active user | Optional college | User + IP | **`M-4`**, **`M-5`** |
| `/api/uploads/private` | GET | Auth | Owner / Party / CollegeAdmin | File / item / claim | None | **`C-1`** (forged `ItemImage.objectKey` exfiltration) |
| `/api/dashboard/stats` | GET | Auth | Verified member / `PLATFORM_ADMIN` | Verified college | None | Unused legacy endpoint (`A-15`) |
| `/api/dashboard/activity` | GET | Auth | Verified member / `PLATFORM_ADMIN` | Verified college | None | Unused legacy endpoint (`A-15`) |

### Public Directory, Support, Health, Cron & Hybrid Workers (16 routes)

| Route | Methods | Auth | Role / Access | Tenant Scope | Rate Limit | Audit Findings (`6ff886d`) |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/colleges` | GET | Public | Public directory | Active non-archived | None | OK |
| `/api/colleges/[id]` | GET | Public | Public directory | Active non-archived | None | OK |
| `/api/colleges/search` | GET | Public | Public directory | Active non-archived | IP | OK |
| `/api/colleges/locations` | GET | Public | Public directory | Active non-archived | None | OK |
| `/api/colleges/request` | POST | Public | Gated by multi-uni + Turnstile | N/A | IP | **`L-4`** (email-derived domain conflict skip) |
| `/api/campuses/[id]/locations` | GET | Public | Public directory | Active campus/college | None | Unwired in `MultiStepReportForm` (**`B-10`**) |
| `/api/config/public` | GET | Public | Public bootstrap | Launch institution | None | Upgraded in PR #3 (`X-Request-Id`, `userMessage`, `no-store`) |
| `/api/support/contact` | POST | Public | Public + Turnstile | N/A | IP | OK |
| `/api/health` | GET | Public | Health check | N/A | None | Live `200` on Vercel (`database: connected`, `20ms`) |
| `/api/health/live` | GET | Public | Liveness probe | N/A | None | OK |
| `/api/health/ready` | GET | Public | Readiness + schema/IILM check | Launch institution | None | Upgraded in PR #3 (`X-Request-Id`, `userMessage`, `emailConfigured`) |
| `/api/cron/maintenance` | GET | Bearer `CRON_SECRET` | Timing-safe secret | Global cleanup | N/A | Never closes items past `Item.expiresAt` (**`B-10`**) |
| `/api/hybrid/status` | GET | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/hybrid/heartbeat` | POST | Worker API key | Active worker key (SHA-256) | Worker college | None | Optional legacy worker |
| `/api/hybrid/jobs/lease` | POST | Worker API key | Active worker key | Worker college | None | Optional legacy worker |
| `/api/hybrid/jobs/[id]/complete` | POST | Worker API key | Assigned worker | Strict `job.collegeId` | None | Optional legacy worker (`A-5`) |

### Legacy `/api/admin/*` & College Administration `/api/college-admin/*` (17 routes)

| Route | Methods | Auth | Role / Access | Tenant Scope | Rate Limit | Audit Findings (`6ff886d`) |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/admin/claims` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | Legacy duplicate (`A-15`) |
| `/api/admin/memberships` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | Legacy duplicate (`A-15`) |
| `/api/admin/memberships/[id]` | PATCH | Auth | CollegeAdmin/Mod / PlatAdmin | Membership college | None | **`M-1`** (`COLLEGE_MODERATOR` can suspend `COLLEGE_ADMIN`) |
| `/api/admin/messages/reports` | GET, PATCH | Auth | CollegeAdmin/Mod / PlatAdmin | Conv/item/sender | None | **`H-6`** (cross-tenant report leak via `sender.memberships`) |
| `/api/admin/reports` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | Legacy duplicate (`A-15`) |
| `/api/admin/stats` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | Legacy duplicate (`A-15`) |
| `/api/college-admin/overview` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | **`A-4`**, **`A-7`** (`OPEN` vs `PENDING`), **`M-11`** |
| `/api/college-admin/audit-logs` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | **`A-4`** |
| `/api/college-admin/campuses` | GET, POST | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | **`M-1`**, **`L-3`**, **`A-16`** (missing `PATCH`/`DELETE`) |
| `/api/college-admin/locations` | POST | Auth | CollegeAdmin/Mod / PlatAdmin | Campus college | None | **`M-1`**, **`L-3`**, **`A-16`** (missing `PATCH`/`DELETE`) |
| `/api/college-admin/claims` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | **`A-4`**, **`L-3`** (`NaN` pagination) |
| `/api/college-admin/claims/[id]` | GET, PATCH | Auth | CollegeAdmin/Mod / PlatAdmin | Item college | None | **`A-2`** (GET 500 crash), **`H-5`**, **`M-11`** |
| `/api/college-admin/handover` | POST | Auth | CustodyStaff / Admin | Item college | User + IP | **`H-5`** (missing atomic claim guard & competing closure) |
| `/api/college-admin/reports` | GET, PATCH | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved / Item college | None | **`A-4`**, **`L-3`** |
| `/api/college-admin/settings` | GET, PATCH | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | **`M-1`**, **`M-6`** (`javascript:` XSS), **`L-3`** |
| `/api/college-admin/students` | GET | Auth | CollegeAdmin/Mod / PlatAdmin | Resolved college | None | **`L-3`** (`NaN` pagination) |
| `/api/college-admin/students/[id]` | PATCH | Auth | Role: Admin/Plat; Status: Mod+ | Membership college | None | **`C-2`** (cross-tenant role escalation, PlatAdmin demotion) |

### Platform Administration `/api/platform-admin/*` (20 routes)

| Route | Methods | Auth | Role / Access | Tenant Scope | Rate Limit | Audit Findings (`6ff886d`) |
| --- | --- | --- | --- | --- | --- | --- |
| `/api/platform-admin/overview` | GET | Auth | `PLATFORM_ADMIN` | Global | None | Needs `H-4` Admin MFA enforcement |
| `/api/platform-admin/operations` | GET | Auth | `PLATFORM_ADMIN` | Global | None | Needs `H-4` Admin MFA enforcement |
| `/api/platform-admin/audit-logs` | GET | Auth | `PLATFORM_ADMIN` | Global / filter | None | **`L-3`** (`NaN` pagination) |
| `/api/platform-admin/applications` | GET, POST | Auth | `PLATFORM_ADMIN` | Global | None | **`M-6`** (`javascript:` website) |
| `/api/platform-admin/applications/[id]` | PATCH | Auth | `PLATFORM_ADMIN` | Global | None | **`M-7`** (plaintext invite token) |
| `/api/platform-admin/claims` | GET, PATCH | Auth | `PLATFORM_ADMIN` | Global / filter | None | **`H-5`**, **`M-11`**, **`L-3`** |
| `/api/platform-admin/colleges` | GET, POST | Auth | `PLATFORM_ADMIN` | Global | None | **`M-6`**, **`M-7`**, **`L-3`** |
| `/api/platform-admin/colleges/[id]` | GET, PATCH | Auth | `PLATFORM_ADMIN` | Global | None | **`M-6`** |
| `/api/platform-admin/colleges/[id]/approve` | POST | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/platform-admin/colleges/[id]/reject` | POST | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/platform-admin/colleges/[id]/suspend` | POST | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/platform-admin/colleges/[id]/reactivate` | POST | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/platform-admin/colleges/[id]/archive` | POST | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/platform-admin/colleges/[id]/domain-verification` | GET, POST | Auth | `PLATFORM_ADMIN` | Global | None | OK |
| `/api/platform-admin/colleges/[id]/invite-admin` | POST | Auth | `PLATFORM_ADMIN` | Active college | None | **`M-7`** (plaintext invite token) |
| `/api/platform-admin/matching` | GET, POST | Auth | `PLATFORM_ADMIN` | Global | None | **`A-6`** (`retryFailed` crashes on `errorMessage`) |
| `/api/platform-admin/reports` | GET, PATCH | Auth | `PLATFORM_ADMIN` | Global / filter | None | **`L-3`** (enum/`NaN` 500s) |
| `/api/platform-admin/settings` | GET, PATCH | Auth | `PLATFORM_ADMIN` | Global | None | **`L-2`** (`maintenanceMode`), **`L-3`** (arbitrary keys) |
| `/api/platform-admin/users` | GET | Auth | `PLATFORM_ADMIN` | Global / filter | None | **`A-8`**, **`L-3`** (enum/`NaN` 500s) |
| `/api/platform-admin/users/[id]/status` | PATCH | Auth | `PLATFORM_ADMIN` | Global | None | OK |
