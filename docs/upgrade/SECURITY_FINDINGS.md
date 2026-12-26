# LostLink 3.0 — Reconciled Security Findings Register (`final/05-student-marketplace-experience`)

- **Audit Date:** 2026-12-26
- **Verified Baseline (`origin/main`):** `a202c4e` (PRs #1–#8 merged) + stacked branches `final/03-design-system-shell` (`ebd0ab1`), `final/04-public-auth-onboarding` (`99d5c90`), and `final/05-student-marketplace-experience`
- **Scope:** Direct static & runtime-code verification across all 110 API handlers, Edge middleware, auth/OTP/MFA/session libraries, storage, encryption, RLS SQL, and dependency tree (`npm audit` freshly run `2026-12-26`).
- **Status Summary (`2026-12-26`):**
  - **`COMPLETE` (Merged on `main` via PRs #5–#8 `a202c4e`):** `C-3`, `H-1`, `H-2`, `H-3`, `H-4`, `H-7`, `M-2`, `M-3`, `M-7`, `M-8`, `M-9`, `M-10`, `L-1`, plus `C-2` immediate guard, `H-5` DB locks, `M-4` upload/suspension guards, and `L-2` session/MFA/`mustChangePassword` redirect.
  - **`READY_FOR_REVIEW` (Remediated & regression-tested on `final/05-student-marketplace-experience`, pending merge):** **1 Critical** (`C-1`), **2 Medium** (`M-5`, `M-12`), **1 Low** (`L-3` item `custodyStatus` guard + `L-2` `/profile` password change UI), plus removal of 14 unintended tracked student-upload JPEGs from `public/`.
  - **Still `PENDING` for Phases 06–13:** **1 Critical** (`C-2` full per-membership role migration) · **2 High** (`H-5` app-layer claim/handover state machine & attempt lockout, `H-6`) · **4 Medium** (`M-1`, `M-4` remaining claim/DM owner checks, `M-6`, `M-11`) · **3 Low** (`L-2` `maintenanceMode`, `L-3` admin query/enum validation, `L-4`, `L-5`).
- **Launch Gate:** Zero unresolved Critical or High findings may be accepted for production launch.

---

## Critical Findings (3 — 1 `COMPLETE`, 1 `READY_FOR_REVIEW`, 1 `IN_PROGRESS`)

### C-1. Cross-Tenant Private Evidence Exfiltration via Unvalidated `ItemImage.objectKey` Injection — `READY_FOR_REVIEW` (`final/05-student-marketplace-experience`)
- **Severity:** CRITICAL (Remediated & regression-tested on `final/05-student-marketplace-experience`)
- **Files:** `src/app/api/uploads/private/route.ts`, `src/lib/storage/objectStorage.ts`, `src/server/services/item.service.ts`, `src/server/services/claim.service.ts`, `src/tests/phase05-student-marketplace.test.ts`
- **Verification Evidence:** Removed the `prisma.itemImage.findFirst` fallback in `/api/uploads/private/route.ts` completely and made `StoredFile` with `visibility === 'PRIVATE_EVIDENCE'` and `status !== 'DELETED'` strictly authoritative; enforced `verifyAndActivateStoredFile` ownership/visibility/tenant checks on all public `images[]` and private evidence keys in `item.service.ts` (`createReport` & `updateReport`) and `claim.service.ts`, and blocked `/api/uploads/private` URLs inside public `images[]`. Regression-tested in `phase05-student-marketplace.test.ts` confirming `400` on hijacked key attachment and `403` on `/api/uploads/private` even with a synthetic `ItemImage` row while owner and institutional admin access succeed (`200`).
- **Assigned Phase:** Phase 05 (`READY_FOR_REVIEW`)

### C-2. Cross-Tenant Privilege Escalation & `PLATFORM_ADMIN` Demotion via Global `User.role` Mutation — `IN_PROGRESS` *(Immediate guard & session revocation `READY_FOR_REVIEW` on `final/02-auth-institutional-verification`; full membership-role migration `PENDING` Phase 11/13)*
- **Severity:** CRITICAL
- **Files:** `src/app/api/college-admin/students/[id]/route.ts`, `src/lib/auth/tenant.ts:154-164`
- **Phase 02 Progress (`final/02-auth-institutional-verification`):** Blocked non-`PLATFORM_ADMIN` actors from mutating any `PLATFORM_ADMIN` or peer `COLLEGE_ADMIN` membership/role (`403`), and added immediate `prisma.session.deleteMany` revocation when setting `SUSPENDED` or `REJECTED` (verified in `src/tests/phase02-auth-institutional-verification.test.ts`).
- **Remaining Resolution:** Add institution-scoped `role` onto `CollegeMembership` via forward migration and authorize college staff strictly from the membership row so a single-college moderator/security promotion cannot span multiple institutions.
- **Assigned Phase:** Phase 02 (immediate guard) / Phase 11 & 13 (schema role scoping)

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

### H-3. Silent MFA Disabling & Secret Overwrite via Unprotected `POST /api/auth/mfa/setup` — `READY_FOR_REVIEW` (`final/02-auth-institutional-verification`)
- **Files:** `src/app/api/auth/mfa/setup/route.ts`, `src/tests/phase02-auth-institutional-verification.test.ts`
- **Verification Evidence:** Rejects `POST /api/auth/mfa/setup` with `409 Conflict` (`code: 'MFA_ALREADY_ENABLED'`) whenever `mfaEnabled === true` without touching `mfaSecret` or `mfaRecoveryCodes`; verified in `src/tests/phase02-auth-institutional-verification.test.ts`.

### H-4. Optional Admin MFA, `CAMPUS_SECURITY` OTP Bypass & Non-MFA Staff Google OAuth — `READY_FOR_REVIEW` (`final/02-auth-institutional-verification`)
- **Files:** `src/lib/auth/tenant.ts`, `src/app/api/auth/google/callback/route.ts`, `src/app/api/auth/mfa/disable/route.ts`, `src/app/{platform-admin,college-admin}/page.tsx`, `src/tests/phase02-auth-institutional-verification.test.ts`
- **Verification Evidence:** `CAMPUS_SECURITY` OTP bypass closed on `main` (`6ff886d`). Phase 02 blocks all non-`STUDENT` accounts from Google OAuth (`error=admin_password_mfa_required`), enforces `isAdminMfaRequired()` in `requirePlatformAdmin()` and `requireCollegeAdmin()`, blocks disabling MFA (`403 ADMIN_MFA_MANDATORY`) when mandatory, and adds MFA enrollment banners linking to `/profile` on `/platform-admin` and `/college-admin`. Verified in `src/tests/phase02-auth-institutional-verification.test.ts`. *(Operator must enroll live admin MFA before enabling `REQUIRE_ADMIN_MFA=true` in Vercel Production.)*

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
| **M-3** | `api/auth/{resend-otp,verify-college,register,send-otp,login-otp}/route.ts` | **`READY_FOR_REVIEW`** (`final/02-auth-institutional-verification`) | Standalone per-IP and per-email distributed rate limits added & tested on `register`, `resend-otp`, and `verify-college`; suspended/rejected memberships blocked on `send-otp`. | Phase 02 (`READY_FOR_REVIEW`) |
| **M-4** | `api/uploads/**`, `api/college-admin/students/[id]`, `api/items/[id]`, `api/claims/[id]/**`, `api/conversations/route.ts:217` | `IN_PROGRESS` *(Uploads & suspension revocation `READY_FOR_REVIEW`)* | Phase 02 blocks unverified `PENDING`/`REJECTED`/`SUSPENDED` accounts (`403`) on `/api/uploads` & `/api/uploads/presign` and immediately destroys sessions upon suspension/rejection. Remaining item/claim/DM owner checks scheduled for Phases 07, 10, 13. | Phases 02, 07, 10, 13 |
| **M-5** | `src/app/api/uploads/confirm/route.ts`, `src/lib/storage/objectStorage.ts`, `src/components/reports/PhotoUploader.tsx` | **`READY_FOR_REVIEW`** (`final/05-student-marketplace-experience`) | Added `verifyAndActivateStoredFile()` + `POST /api/uploads/confirm` verifying presigned object size (`<= 5 MB`) and image magic bytes (`Range: bytes=0-63`) before activating/attaching `StoredFile`; invalid uploads are deleted and marked `DELETED` (verified in `phase05-student-marketplace.test.ts`). | Phase 05 (`READY_FOR_REVIEW`) |
| **M-6** | `api/college-admin/settings:18`, `api/platform-admin/colleges/**`, `api/platform-admin/applications:20` | `PENDING` | Zod `z.string().url()` and unvalidated `logoUrl` accept `javascript:` / `data:` URIs (stored XSS vector). | Phase 11 / 13 |
| **M-7** | `src/lib/auth/invitation.ts`, `api/auth/accept-invite`, `api/platform-admin/{colleges,colleges/[id]/invite-admin,applications/[id]}` | **`READY_FOR_REVIEW`** (`final/02-auth-institutional-verification`) | All 3 invitation creation routes now store 64-char SHA-256 hashes (`hashInvitationToken`) while emailing raw tokens; `accept-invite` rejects inactive/archived colleges & `SUSPENDED` users, preserves `PLATFORM_ADMIN`, scrubs legacy raw tokens, and revokes prior sessions. Verified in `phase02-auth-institutional-verification.test.ts`. | Phase 02 (`READY_FOR_REVIEW`) |
| **M-8** | `src/app/api/auth/google/callback/route.ts` | **`READY_FOR_REVIEW`** (`final/02-auth-institutional-verification`) | Google OAuth now checks `PlatformSetting.openRegistration === 'false'` before creating new student accounts (`error=registration_closed`); verified in `phase02-auth-institutional-verification.test.ts`. | Phase 02 (`READY_FOR_REVIEW`) |
| **M-9** | `src/lib/auth/csrf.ts` | **`READY_FOR_REVIEW`** (`final/02-auth-institutional-verification`) | Production cookie-bearing mutations lacking `Origin` & `Referer` now fail closed (`403`) even without `Sec-Fetch-Mode`; `x-forwarded-host` trusted only on `VERCEL=1` or non-production. Verified in `phase02-auth-institutional-verification.test.ts`. | Phase 02 (`READY_FOR_REVIEW`) |
| **M-10** | `src/lib/auth/mfaGuard.ts`, `src/app/api/auth/login/route.ts` | **`READY_FOR_REVIEW`** (`final/02-auth-institutional-verification`) | Monotonic TOTP time-step anti-replay (`consumeLoginTotpStepAtomically`) prevents ±30s code replay, and advisory-locked `consumeRecoveryCodeAtomically` prevents parallel recovery-code reuse (verified under 5-way race in `phase02-auth-institutional-verification.test.ts`). | Phase 02 (`READY_FOR_REVIEW`) |
| **M-11** | `prisma/schema.prisma:388`, `api/college-admin/{overview,claims/[id]}`, `api/platform-admin/claims` | `PENDING` | `Claim.handoverCode` stored plaintext alongside hashed `HandoverChallenge.codeHash`; admin endpoints return raw `Claim` rows including `handoverCode` and encrypted evidence ciphertext. | Phase 09 / 13 |
| **M-12** | `src/app/api/users/me/route.ts`, `src/app/profile/page.tsx` | **`READY_FOR_REVIEW`** (`final/05-student-marketplace-experience`) | `DELETE /api/users/me` now requires explicit `confirm: 'DELETE'` plus fresh `currentPassword` (Argon2id verified) or registered `confirmEmail` for passwordless accounts, deletes uploaded `StoredFile` objects from storage & DB, revokes sessions, and clears cookies (verified in `phase05-student-marketplace.test.ts` & `production-hardening.test.ts`). | Phase 05 (`READY_FOR_REVIEW`) |

---

## Low Findings (5 — All Open on `origin/main` `6ff886d`)

| ID | File Path & Lines | Status (`6ff886d`) | Summary & Evidence | Assigned Phase |
| --- | --- | --- | --- | --- |
| **L-1** | `src/middleware.ts`, `src/lib/config/env.ts` | **`READY_FOR_REVIEW`** (`final/02-auth-institutional-verification`) | Middleware synced to all 8 weak-secret placeholder fragments and blocks `/\` backslash open-redirect payloads on `from`; verified in `phase02-auth-institutional-verification.test.ts`. | Phase 02 (`READY_FOR_REVIEW`) |
| **L-2** | `src/lib/auth/session.ts`, `src/app/api/users/me/password/route.ts`, `src/app/profile/page.tsx`, `api/platform-admin/settings` | `IN_PROGRESS` *(Session rotation, MFA sibling revocation, `mustChangePassword` redirect & `/profile` password-change UI `READY_FOR_REVIEW`)* | Phase 02 rotates sessions & redirects `mustChangePassword` users; Phase 05 adds `POST /api/users/me/password` (clears `mustChangePassword`, revokes prior sessions) & `/profile?passwordChangeRequired=1` Security UI. `PlatformSetting.maintenanceMode` enforcement remains for Phase 11. | Phases 02, 05, 11 |
| **L-3** | `api/platform-admin/{claims,reports,users,colleges,settings}`, `api/college-admin/**`, `src/server/services/item.service.ts` | `IN_PROGRESS` *(Item `RETURNED_TO_OWNER` guard `READY_FOR_REVIEW`)* | Phase 05 blocks students from creating or updating items with `custodyStatus: 'RETURNED_TO_OWNER'` (`403`, verified in `phase05-student-marketplace.test.ts`). Remaining admin pagination/enum validation scheduled for Phase 11. | Phases 05 & 11 |
| **L-4** | `api/conversations:334`, `api/handovers/**`, `api/notifications/push`, `lib/crypto/evidenceEncryption.ts:48-75`, `prisma/schema.prisma:297`, `api/colleges/request:137` | `PENDING` | `initialMessage` leaks 80 chars into notifications; missing RL on handover/push; `decryptEvidence` returns raw ciphertext on tampered GCM tag; global `idempotencyKey` collision; `colleges/request` skips email-derived domain conflict check. | Phases 09, 10, 13 |
| **L-5** | `package-lock.json` (`npm audit` freshly run `2026-12-26`) | `PENDING` | 2 moderate devDependency advisories (`postcss-selector-parser` `GHSA-67xj-gfww-g738`, `semver` `GHSA-rfgr-cjwv-66j6`); `npm audit --omit=dev` has **`0` production vulnerabilities**. | Phase 13 / 14 |
