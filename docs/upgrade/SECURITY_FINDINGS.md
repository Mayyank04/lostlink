# LostLink 3.0 — Reconciled Security Findings Register (`final/00-baseline-audit`)

- **Audit Date:** 2026-12-26
- **Verified Baseline (`origin/main`):** `6ff886ded3831581c579ab62baebcbd4b009da1d` (branch `final/00-baseline-audit`)
- **Scope:** Direct static & runtime-code verification across all 107 API handlers, Edge middleware, auth/OTP/MFA/session libraries, storage, encryption, RLS SQL, and dependency tree (`npm audit` freshly run `2026-12-26`).
- **Status on `origin/main` (`6ff886d`):**
  - **`COMPLETE` (Merged on `main` via PR #5 `6ff886d`):** **4 full** (`H-1`, `H-2`, `H-7`, `M-2`) + **1 partial** (`H-4` part 1: `CAMPUS_SECURITY` OTP block).
  - **Open on `origin/main` (`6ff886d`):** **3 Critical** (`C-1`, `C-2`, `C-3`) · **4 High** (`H-3`, `H-4` rem., `H-5`, `H-6`) · **11 Medium** (`M-1`, `M-3`–`M-12`) · **5 Low** (`L-1`–`L-5`).
  - *(Note: Verified staged remediations for `H-3`, `H-4` rem., `M-3`, `M-8`, `M-9`, `M-10`, `L-1`, and `L-2` session/MFA rotation exist on unmerged remote branch `origin/upgrade/03-auth-otp` at commit `b40f443`; they are marked `PENDING` below until merged into `main`.)*
- **Launch Gate:** Zero unresolved Critical or High findings may be accepted for production launch.

---

## Critical Findings (3 — All Open on `origin/main` `6ff886d`)

### C-1. Cross-Tenant Private Evidence Exfiltration via Unvalidated `ItemImage.objectKey` Injection — `PENDING`
- **Severity:** CRITICAL
- **Files:** `src/server/services/item.service.ts:204-215`, `src/app/api/items/route.ts:43-47`, `src/app/api/uploads/private/route.ts:69-90`
- **Evidence:** `POST /api/items` accepts arbitrary client-supplied `images[].objectKey` and persists it in `ItemImage` with `uploaderId: user.id` without verifying ownership or visibility in `StoredFile`. When `GET /api/uploads/private?key=<rawKey>` fails the `StoredFile` authorization check (`lines 39-67`), it falls through to `prisma.itemImage.findFirst({ where: { objectKey: rawKey } })` (`line 70`) and redirects to a signed private download URL if `itemImage.uploaderId === user.id`.
- **Reproduction:** Victim uploads private claim evidence creating `StoredFile(objectKey=K)`; attacker posts an item with `images: [{ url, objectKey: K }]` and fetches `GET /api/uploads/private?key=K`.
- **Proposed Resolution:** Remove the `ItemImage` fallback in `/api/uploads/private/route.ts` (make `StoredFile` strictly authoritative with `visibility === 'PRIVATE_EVIDENCE'`), and require in `item.service.ts` that every `images[].objectKey` matches a `StoredFile` owned by `user.id` in the same `collegeId` with `visibility === 'PUBLIC'`.
- **Assigned Phase:** Phase 07 (and audited in Phase 13)

### C-2. Cross-Tenant Privilege Escalation & `PLATFORM_ADMIN` Demotion via Global `User.role` Mutation — `PENDING`
- **Severity:** CRITICAL
- **Files:** `src/app/api/college-admin/students/[id]/route.ts:27-97`, `src/lib/auth/tenant.ts:154-164`
- **Evidence:** `User.role` is global while `isCollegeAdminFor(user, collegeId)` authorizes any verified college membership whenever global `role` is `COLLEGE_ADMIN` or `COLLEGE_MODERATOR`. `PATCH /api/college-admin/students/[id]` does not guard against mutating a `PLATFORM_ADMIN` or peer `COLLEGE_ADMIN`, allows single-college promotion to leak across other colleges, and does not revoke sessions on `SUSPENDED`/`REJECTED`.
- **Proposed Resolution:** Add institution-scoped `role` onto `CollegeMembership` via forward migration, authorize college staff strictly from the membership row, block mutations on `PLATFORM_ADMIN`/`COLLEGE_ADMIN`/self, and revoke user sessions upon `SUSPENDED`/`REJECTED`.
- **Assigned Phase:** Phase 11 / 13

### C-3. Missing Row-Level Security (RLS) on `OutboxEvent` Table in Supabase SQL — `READY_FOR_REVIEW` (`final/01-database-infrastructure`)
- **Severity:** CRITICAL (Remediated & regression-tested on `final/01-database-infrastructure`)
- **Files:** `prisma/supabase-rls.sql`, `prisma/migrations/20261226000000_phase01_db_integrity_indexes_rls_sync/migration.sql`, `scripts/doctor.ts`, `src/tests/phase01-database-infrastructure.test.ts`
- **Verification Evidence:** Added `'OutboxEvent'` and `'_prisma_migrations'` so all `34` Prisma models + `_prisma_migrations` (`35` tables) have RLS enabled and `anon`/`authenticated` privileges revoked both in `supabase-rls.sql` and automatically during `prisma migrate deploy`; added automated schema-vs-RLS parity test, live PostgreSQL `anon` denial test, and `pg_tables` RLS check in `scripts/doctor.ts`.
- **Assigned Phase:** Phase 01 (`READY_FOR_REVIEW`; operator must apply migration to production Supabase)

---

## High Findings (7 — 3 `COMPLETE`, 4 Open on `origin/main` `6ff886d`)

### H-1. OTP Purpose Confusion Across Verification Callers + Client-Selectable `purpose` — `COMPLETE` (Merged PR #5 `6ff886d`)
- **Files:** `src/lib/auth/emailVerification.ts`, `src/app/api/auth/{login-otp,verify-college,register,send-otp}/route.ts`
- **Verification Evidence:** `expectedPurpose` is mandatory in `verifyEmailVerificationOTP`, hardcoded per route (`LOGIN_OTP` in `send-otp`/`login-otp`, `REGISTRATION` in `register`/`verify-college`), and regression-tested in `src/tests/phase03-auth-otp-security.test.ts` (passing `2026-12-26`).

### H-2. Non-Atomic OTP Failed-Attempt Increment (Concurrent Brute-Force Race) — `COMPLETE` (Merged PR #5 `6ff886d`)
- **Files:** `src/lib/auth/emailVerification.ts`
- **Verification Evidence:** Verification and issuance serialized via PostgreSQL `pg_advisory_xact_lock` inside `$transaction` with atomic conditional attempt enforcement; verified under 8 concurrent guesses in `src/tests/phase03-auth-otp-security.test.ts` (passing `2026-12-26`).

### H-3. Silent MFA Disabling & Secret Overwrite via Unprotected `POST /api/auth/mfa/setup` — `PENDING` *(Staged on `origin/upgrade/03-auth-otp` `b40f443`)*
- **Files:** `src/app/api/auth/mfa/setup/route.ts:35-44`
- **Evidence on `main`:** Calling `POST /api/auth/mfa/setup` with an active session immediately sets `mfaEnabled: false` and overwrites `mfaSecret` and `mfaRecoveryCodes` without checking whether MFA is already enabled.
- **Proposed Resolution:** Reject `POST /api/auth/mfa/setup` with `409 Conflict` (`MFA_ALREADY_ENABLED`) whenever `mfaEnabled === true` (already implemented & tested on `origin/upgrade/03-auth-otp` `b40f443`).
- **Assigned Phase:** Phase 03

### H-4. Optional Admin MFA, `CAMPUS_SECURITY` OTP Bypass & Non-MFA Staff Google OAuth — `PENDING` *(Part 1 `COMPLETE` in PR #5; Parts 2–3 staged on `origin/upgrade/03-auth-otp` `b40f443`)*
- **Files:** `src/lib/auth/tenant.ts`, `src/app/api/auth/google/callback/route.ts`, `src/app/api/auth/mfa/disable/route.ts`, `src/app/{platform-admin,college-admin}/page.tsx`
- **Evidence on `main`:** `CAMPUS_SECURITY` OTP bypass is **fixed** on `main` (`6ff886d`). However, non-MFA `COLLEGE_ADMIN`, `COLLEGE_MODERATOR`, and `CAMPUS_SECURITY` accounts can still sign in via passwordless Google OAuth, and `PLATFORM_ADMIN`/`COLLEGE_ADMIN` MFA is still optional in production.
- **Proposed Resolution:** Block all non-`STUDENT` roles from Google OAuth, enforce mandatory production MFA on `PLATFORM_ADMIN` and `COLLEGE_ADMIN` (`isAdminMfaRequired()`), block disabling MFA when mandatory, and surface MFA enrollment banners on admin dashboards (staged on `origin/upgrade/03-auth-otp` `b40f443`).
- **Assigned Phase:** Phase 03

### H-5. Claim Approval & Handover Race Conditions + Brute-Forceable Handover OTP — `PENDING`
- **Files:** `src/app/api/claims/[id]/**`, `src/app/api/college-admin/claims/[id]/route.ts`, `src/app/api/platform-admin/claims/route.ts`, `src/app/api/handovers/**`, `src/app/api/college-admin/handover/route.ts`
- **Evidence:** Missing `SELECT ... FOR UPDATE` row locks and partial unique indexes allow concurrent approval of competing claims; terminal status checks diverge across the 3 claim-approval routes; `handovers`/`regenerate` check `CONFIRMED` outside `$transaction`; `handovers/[id]/confirm` rate-limits `${id}:${ip}` with no persistent `attempts`/`maxAttempts` lockout on `HandoverChallenge`.
- **Proposed Resolution:** Unify claim & handover transitions under a row-locked transactional service, add partial unique indexes and persistent attempt lockout columns via forward migration, and fix `A-2`/`A-3`.
- **Assigned Phase:** Phase 09

### H-6. Cross-Tenant Reported-Message Data Leak in `GET /api/admin/messages/reports` — `PENDING`
- **Files:** `src/app/api/admin/messages/reports/route.ts:28-35`
- **Evidence:** Third `OR` branch `{ message: { sender: { memberships: { some: { collegeId } } } } }` leaks College B conversation reports to College A admins whenever the sender belongs to both institutions.
- **Proposed Resolution:** Remove the `sender.memberships` branch and scope strictly by `conversation.collegeId === collegeId || conversation.item.collegeId === collegeId`.
- **Assigned Phase:** Phase 10 / 11

### H-7. Cloudflare Turnstile Bot-Protection Bypass on Password Login — `COMPLETE` (Merged PR #5 `6ff886d`)
- **Files:** `src/app/api/auth/login/route.ts`
- **Verification Evidence:** Step 1 enforces Turnstile unconditionally and issues a server-signed 3-minute `mfaChallengeToken` bound to user/email/IP; Step 2 skips Turnstile only with a valid `mfaChallengeToken`. Verified in `src/tests/phase03-auth-otp-security.test.ts` (passing `2026-12-26`).

---

## Medium Findings (12 — 1 `COMPLETE`, 11 Open on `origin/main` `6ff886d`)

| ID | File Path & Lines | Status (`6ff886d`) | Summary & Evidence | Assigned Phase |
| --- | --- | --- | --- | --- |
| **M-1** | `src/lib/auth/tenant.ts:154-205`, `api/college-admin/{settings,campuses,locations}`, `api/admin/memberships/[id]` | `PENDING` | **BFLA:** `COLLEGE_MODERATOR` has identical authority to `COLLEGE_ADMIN` (can edit college settings, create campuses/locations, and suspend a `COLLEGE_ADMIN`). | Phase 11 |
| **M-2** | `src/lib/auth/emailVerification.ts`, `src/lib/config/auth.ts` | **`COMPLETE`** (PR #5 `6ff886d`) | Serialized OTP issuance via advisory lock, enforced 5-minute OTP TTL, and required valid active challenge even in local sandbox mode. Verified in `phase03-auth-otp-security.test.ts`. | Complete (PR #5) |
| **M-3** | `api/auth/{resend-otp,verify-college,register,send-otp,login-otp}/route.ts` | `PENDING` *(RL staged on `b40f443`)* | Missing standalone per-IP & per-email rate-limit buckets on `resend-otp`, `verify-college`, and `register`; pre-OTP `403`/`409` responses enumerate account/role state. | Phase 03 |
| **M-4** | `api/items/[id]`, `api/claims/[id]/**`, `api/uploads/**`, `api/conversations/route.ts:217` | `PENDING` | Owner/participant checks omit active verified membership check after suspension; newly registered `PENDING` users receive a live session cookie allowing `shared/` uploads & direct messages to `PLATFORM_ADMIN`. | Phases 04, 07, 13 |
| **M-5** | `src/app/api/uploads/presign/route.ts:10-77`, `src/lib/storage/objectStorage.ts:313-355` | `PENDING` | Direct Supabase signed uploads do not verify uploaded object `Content-Type`, `Content-Length`, or magic bytes server-side before attaching to `StoredFile`. | Phase 07 / 13 |
| **M-6** | `api/college-admin/settings:18`, `api/platform-admin/colleges/**`, `api/platform-admin/applications:20` | `PENDING` | Zod `z.string().url()` and unvalidated `logoUrl` accept `javascript:` / `data:` URIs (stored XSS vector). | Phase 11 / 13 |
| **M-7** | `api/auth/accept-invite:99-165`, `api/platform-admin/colleges/[id]/invite-admin:138`, `colleges:319`, `applications/[id]:208` | `PENDING` | `CollegeAdminInvitation.token` stored plaintext; `accept-invite` skips active-college check, reactivates `SUSPENDED` users, can demote `PLATFORM_ADMIN`, and does not revoke sessions. | Phase 11 / 13 |
| **M-8** | `src/app/api/auth/google/callback/route.ts:195-248` | `PENDING` *(Staged on `b40f443`)* | Google OAuth creates new student accounts without checking `PlatformSetting.openRegistration === 'false'`. | Phase 03 |
| **M-9** | `src/lib/auth/csrf.ts:9-10, 91-98` | `PENDING` *(Staged on `b40f443`)* | Production cookie mutations missing `Origin`, `Referer`, AND `Sec-Fetch-Mode` fall through to `{ valid: true }`; `x-forwarded-host` trusted unconditionally. | Phase 03 / 13 |
| **M-10** | `src/app/api/auth/login/route.ts:181,200-206`, `src/lib/auth/mfa.ts:96-119` | `PENDING` *(Staged on `b40f443`)* | Login TOTP codes replayable within ±30s window; recovery-code removal is non-atomic under concurrency. | Phase 03 |
| **M-11** | `prisma/schema.prisma:388`, `api/college-admin/{overview,claims/[id]}`, `api/platform-admin/claims` | `PENDING` | `Claim.handoverCode` stored plaintext alongside hashed `HandoverChallenge.codeHash`; admin endpoints return raw `Claim` rows including `handoverCode` and encrypted evidence ciphertext. | Phase 09 / 13 |
| **M-12** | `src/app/api/users/me/route.ts:112-171` | `PENDING` | `DELETE /api/users/me` permanently deletes the user without fresh password/OTP/MFA re-authentication and leaves `StoredFile` objects orphaned in cloud storage. | Phase 13 |

---

## Low Findings (5 — All Open on `origin/main` `6ff886d`)

| ID | File Path & Lines | Status (`6ff886d`) | Summary & Evidence | Assigned Phase |
| --- | --- | --- | --- | --- |
| **L-1** | `src/middleware.ts:8-13,154`, `src/lib/config/env.ts:3-12,292-298` | `PENDING` *(Staged on `b40f443`)* | Middleware checks 4 weak-secret placeholder fragments vs 8 in `env.ts`; `from` open-redirect guard omits `/\`; `getAppBaseUrl` trusts `*.vercel.app` Host fallback when `APP_URL`/`VERCEL_URL` unset. | Phase 03 / 13 |
| **L-2** | `api/auth/login:209`, `api/auth/mfa/{verify,disable}`, `api/platform-admin/settings:14,56` | `PENDING` *(Session/MFA staged on `b40f443`)* | Prior DB session not rotated on login/OTP/OAuth; MFA verify/disable does not revoke sibling sessions; `User.mustChangePassword` and `PlatformSetting.maintenanceMode` unenforced. | Phase 03 / 11 |
| **L-3** | `api/platform-admin/{claims,reports,users,colleges,settings}`, `api/college-admin/**`, `api/items/route.ts:33` | `PENDING` | Unvalidated enum query casts & `NaN` pagination cause 500s; unsafe `req.json()` in college-admin routes; `platform-admin/settings` upserts arbitrary keys; `POST /api/items` permits students to set `custodyStatus: 'RETURNED_TO_OWNER'`. | Phases 07 & 11 |
| **L-4** | `api/conversations:334`, `api/handovers/**`, `api/notifications/push`, `lib/crypto/evidenceEncryption.ts:48-75`, `prisma/schema.prisma:297`, `api/colleges/request:137` | `PENDING` | `initialMessage` leaks 80 chars into notifications; missing RL on handover/push; `decryptEvidence` returns raw ciphertext on tampered GCM tag; global `idempotencyKey` collision; `colleges/request` skips email-derived domain conflict check. | Phases 09, 10, 13 |
| **L-5** | `package-lock.json` (`npm audit` freshly run `2026-12-26`) | `PENDING` | 2 moderate devDependency advisories (`postcss-selector-parser` `GHSA-67xj-gfww-g738`, `semver` `GHSA-rfgr-cjwv-66j6`); `npm audit --omit=dev` has **`0` production vulnerabilities**. | Phase 13 / 14 |
