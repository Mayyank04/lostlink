# LostLink 3.0 — Persistent Security Findings Register

- **Initial Audit Date:** 2026-12-25 (`79a20e1`)
- **Last Reconciled:** 2026-12-26 (baseline `origin/main` `6ff886d` + active branch `upgrade/03-auth-otp`)
- **Scope:** Direct static & runtime-code verification across all 107 API handlers, Edge middleware, auth/OTP/MFA/session libraries, storage, encryption, RLS SQL, and dependency tree.
- **Summary Count:** **3 Critical** · **7 High** · **12 Medium** · **5 Low** (27 total).
  - **Closed & Merged (`COMPLETE`):** `H-1`, `H-2`, `H-7`, `M-2` (PR #5, `6ff886d`).
  - **Fixed on `upgrade/03-auth-otp` (`READY_FOR_REVIEW`):** `H-3`, `H-4`, `M-3`, `M-8`, `M-9`, `M-10`, `L-1`, `L-2` *(session rotation & MFA revocation; `mustChangePassword`/`maintenanceMode` enforcement tracked for Phase 11)*.
  - **Open (`PENDING` — must reach `COMPLETE` before public launch):** `C-1`, `C-2`, `C-3`, `H-5`, `H-6`, `M-1`, `M-4`, `M-5`, `M-6`, `M-7`, `M-11`, `M-12`, `L-3`, `L-4`, `L-5`.

**Status Values:** `PENDING` | `IN_PROGRESS` | `AUDITING` | `TESTING` | `BLOCKED` | `READY_FOR_REVIEW` | `COMPLETE`

---

## Critical Findings (3)

### C-1. Cross-Tenant Private Evidence Exfiltration via Unvalidated `ItemImage.objectKey` Injection
- **Status:** `PENDING` (Target: Phase 07)
- **Severity:** CRITICAL
- **Files:** `src/server/services/item.service.ts:204-215`, `src/app/api/items/route.ts:43-47`, `src/app/api/uploads/private/route.ts:69-90`
- **Evidence:** `POST /api/items` accepts arbitrary client-supplied `images[].objectKey` and persists it in `ItemImage` with `uploaderId: user.id` without verifying ownership or visibility in `StoredFile`. `GET /api/uploads/private?key=<rawKey>` falls through to `ItemImage` if `StoredFile` denies.
- **Proposed Resolution:** Remove the `ItemImage` fallback in `/api/uploads/private/route.ts` (require `StoredFile` with `visibility === 'PRIVATE_EVIDENCE'`), and validate in `item.service.ts` that every `images[].objectKey` matches a `StoredFile` owned by `user.id` in the same `collegeId` with `visibility === 'PUBLIC'`.

### C-2. Cross-Tenant Privilege Escalation & `PLATFORM_ADMIN` Demotion via Global `User.role` Mutation
- **Status:** `PENDING` (Target: Phase 11)
- **Severity:** CRITICAL
- **Files:** `src/app/api/college-admin/students/[id]/route.ts:27-97`, `src/lib/auth/tenant.ts:154-164`
- **Evidence:** `User.role` is global while `isCollegeAdminFor` checks verified membership + global role. `PATCH /api/college-admin/students/[id]` does not guard against modifying `PLATFORM_ADMIN`/`COLLEGE_ADMIN` or elevating a multi-college user globally.
- **Proposed Resolution:** Add institution-scoped `role` onto `CollegeMembership` via forward migration, authorize college staff strictly from that membership row, guard against modifying `PLATFORM_ADMIN`/peer `COLLEGE_ADMIN`/self, and revoke sessions on `SUSPENDED`/`REJECTED`.

### C-3. Missing Row-Level Security (RLS) on `OutboxEvent` Table in Supabase SQL
- **Status:** `PENDING` (Target: Phase 13)
- **Severity:** CRITICAL
- **Files:** `prisma/supabase-rls.sql:23-58`, `prisma/schema.prisma:532-546`
- **Evidence:** `OutboxEvent` is defined in `prisma/schema.prisma` but omitted from `sensitive_tables[]` in `prisma/supabase-rls.sql`.
- **Proposed Resolution:** Add `'OutboxEvent'` (and any new tables) to `sensitive_tables[]` in `prisma/supabase-rls.sql` and add an automated Vitest schema-vs-RLS parity test.

---

## High Findings (7)

### H-1. OTP Purpose Confusion Across All Verification Callers + Client-Selectable `purpose`
- **Status:** `COMPLETE` (Merged PR #5, `794222a` / `6ff886d`)
- **Severity:** HIGH
- **Files:** `src/lib/auth/emailVerification.ts`, `src/app/api/auth/{send-otp,login-otp,verify-college,register}/route.ts`
- **Resolution & Evidence:** Enforced explicit OTP purpose binding across all callers; hardcoded `LOGIN_OTP` in `send-otp` and `login-otp`; bound `register` to `REGISTRATION` and excluded `LOGIN_OTP` in `verify-college`. Regression-tested in `src/tests/phase03-auth-otp-security.test.ts`.

### H-2. Non-Atomic OTP Failed-Attempt Increment (Concurrent Brute-Force Race)
- **Status:** `COMPLETE` (Merged PR #5, `794222a` / `6ff886d`)
- **Severity:** HIGH
- **Files:** `src/lib/auth/emailVerification.ts`
- **Resolution & Evidence:** Serialized OTP issuance and verification inside PostgreSQL `pg_advisory_xact_lock` transactions with atomic attempt increments prior to HMAC result return. Verified under 8 concurrent wrong guesses in `src/tests/phase03-auth-otp-security.test.ts`.

### H-3. Silent MFA Disabling & Secret Overwrite via Unprotected `POST /api/auth/mfa/setup`
- **Status:** `READY_FOR_REVIEW` (`upgrade/03-auth-otp`)
- **Severity:** HIGH
- **Files:** `src/app/api/auth/mfa/setup/route.ts`
- **Resolution & Evidence:** Rejects `POST /api/auth/mfa/setup` with HTTP `409 Conflict` (`MFA_ALREADY_ENABLED`) whenever `dbUser.mfaEnabled === true`, preserving active `mfaEnabled`, `mfaSecret`, and `mfaRecoveryCodes`. Regression-tested in `src/tests/phase03-auth-otp-security.test.ts`.

### H-4. Optional Admin MFA, `CAMPUS_SECURITY` OTP Bypass & Non-MFA Staff Google OAuth
- **Status:** `READY_FOR_REVIEW` (`upgrade/03-auth-otp`; `CAMPUS_SECURITY` OTP block already merged in PR #5)
- **Severity:** HIGH
- **Files:** `src/app/api/auth/{send-otp,login-otp,verify-college,google/callback,mfa/disable}/route.ts`, `src/lib/auth/tenant.ts`, `src/app/{platform-admin,college-admin}/page.tsx`
- **Resolution & Evidence:** Blocked `CAMPUS_SECURITY` from OTP endpoints (PR #5); blocked all non-`STUDENT` roles and MFA-enabled users from Google OAuth in `google/callback`; added `isAdminMfaRequired()` enforcing active MFA for `PLATFORM_ADMIN` and `COLLEGE_ADMIN` in production (or `REQUIRE_ADMIN_MFA=true`) across `requirePlatformAdmin`/`requireCollegeAdmin` and blocking MFA disable; added guided MFA setup callout banners on admin dashboards. Regression-tested in `src/tests/phase03-auth-otp-security.test.ts`.

### H-5. Claim Approval & Handover Race Conditions + Brute-Forceable Handover OTP
- **Status:** `PENDING` (Target: Phase 09)
- **Severity:** HIGH
- **Files:** `src/app/api/claims/[id]/route.ts`, `src/app/api/college-admin/claims/[id]/route.ts`, `src/app/api/platform-admin/claims/route.ts`, `src/app/api/handovers/**`
- **Proposed Resolution:** Partial unique indexes + `Item` row locks (`FOR UPDATE`) in unified transactional claim/handover service + persistent `HandoverChallenge` attempt lockout.

### H-6. Cross-Tenant Reported-Message Data Leak in `GET /api/admin/messages/reports`
- **Status:** `PENDING` (Target: Phase 10)
- **Severity:** HIGH
- **Files:** `src/app/api/admin/messages/reports/route.ts:28-35`
- **Proposed Resolution:** Remove the `sender.memberships` OR branch and filter strictly by `conversation.collegeId === collegeId || conversation.item.collegeId === collegeId`.

### H-7. Cloudflare Turnstile Bot-Protection Bypass on Password Login
- **Status:** `COMPLETE` (Merged PR #5, `794222a` / `6ff886d`)
- **Severity:** HIGH
- **Files:** `src/app/api/auth/login/route.ts`, `src/context/AuthContext.tsx`
- **Resolution & Evidence:** Replaced `if (!totpCode)` skip with a server-signed 3-minute HMAC `mfaChallengeToken` bound to `userId`, `email`, and `ip`. Verified in `src/tests/phase03-auth-otp-security.test.ts`.

---

## Medium Findings (12)

| ID | File Path(s) | Summary | Target Phase | Status |
| --- | --- | --- | --- | --- |
| **M-1** | `src/lib/auth/tenant.ts`, `api/college-admin/{settings,campuses,locations}`, `api/admin/memberships/[id]` | `COLLEGE_MODERATOR` authorized identically to `COLLEGE_ADMIN`. | Phase 11 | `PENDING` |
| **M-2** | `src/lib/auth/emailVerification.ts`, `src/lib/config/auth.ts` | Concurrent OTP issuance race, sandbox without active challenge, and 10m TTL lowered to 5m. | Phase 02b | `COMPLETE` (PR #5) |
| **M-3** | `api/auth/{resend-otp,verify-college,register}/route.ts` | Added standalone per-IP and per-email distributed rate-limit buckets preventing IP-rotation and single-IP spraying. | Phase 03 | `READY_FOR_REVIEW` |
| **M-4** | `api/items/[id]`, `api/claims/[id]/**`, `api/uploads/**`, `api/conversations/route.ts` | Enforce active verified membership on tenant mutations/uploads and isolate `PENDING` user sessions. | Phase 07 / 13 | `PENDING` |
| **M-5** | `src/app/api/uploads/presign/route.ts`, `src/lib/storage/objectStorage.ts` | Verify uploaded MIME/size/magic-bytes server-side before attaching `StoredFile`. | Phase 07 | `PENDING` |
| **M-6** | `api/college-admin/settings`, `api/platform-admin/colleges/**`, `applications` | Enforce `validateSafeUrl` (`http:`/`https:` only) on `website` and `logoUrl`. | Phase 11 | `PENDING` |
| **M-7** | `api/auth/accept-invite`, `invite-admin`, `colleges`, `applications` | Hash `CollegeAdminInvitation.token`, check active college, reject suspended/`PLATFORM_ADMIN`, revoke sessions. | Phase 11 | `PENDING` |
| **M-8** | `src/app/api/auth/google/callback/route.ts` | Enforced `PlatformSetting.openRegistration === 'false'` guard before auto-creating accounts via Google OAuth. | Phase 03 | `READY_FOR_REVIEW` |
| **M-9** | `src/lib/auth/csrf.ts` | Rejected production cookie-authenticated mutations missing `Origin`+`Referer` unconditionally; restricted `X-Forwarded-Host` trust to `VERCEL=1`. | Phase 03 | `READY_FOR_REVIEW` |
| **M-10** | `src/lib/auth/mfaGuard.ts`, `src/app/api/auth/login/route.ts` | Added atomic PostgreSQL monotonic TOTP step anti-replay (`totp-last-step:<userId>`) and advisory-locked atomic single-use recovery code consumption. | Phase 03 | `READY_FOR_REVIEW` |
| **M-11** | `prisma/schema.prisma`, `api/college-admin/{overview,claims/[id]}`, `api/platform-admin/claims` | Encrypt `Claim.handoverCode` at rest and use explicit `select` projections on admin endpoints. | Phase 09 | `PENDING` |
| **M-12** | `src/app/api/users/me/route.ts` | Require fresh re-authentication (password/OTP + MFA) and clean up `StoredFile` objects on account deletion. | Phase 13 | `PENDING` |

---

## Low Findings (5)

| ID | File Path(s) | Summary | Target Phase | Status |
| --- | --- | --- | --- | --- |
| **L-1** | `src/middleware.ts`, `src/lib/config/env.ts` | Synced all 8 secret placeholder fragments in `middleware.ts` and blocked `/\` open-redirect payloads on `from` query parameter. | Phase 03 | `READY_FOR_REVIEW` |
| **L-2** | `src/lib/auth/session.ts`, `api/auth/{login,login-otp,google/callback,mfa/verify,mfa/disable}` | Rotated prior DB session record on login/OAuth and revoked other active sessions on MFA enable/disable (`mustChangePassword` & `maintenanceMode` enforcement tracked for Phase 11). | Phase 03 / 11 | `READY_FOR_REVIEW` (session/MFA subset) |
| **L-3** | `api/platform-admin/**`, `api/college-admin/**`, `api/items/route.ts` | Validate enum query params, safe `req.json()`, allowlist settings keys, block student `RETURNED_TO_OWNER` on `POST /api/items`. | Phase 07 / 11 | `PENDING` |
| **L-4** | `matching`, `overview`, `conversations`, `handovers`, `evidenceEncryption.ts`, `colleges/request` | Fix `retryFailed` column (`A-6`), `OPEN`→`PENDING` (`A-7`), notification snippet leak, GCM tamper throw, per-user `idempotencyKey`. | Phase 08–13 | `PENDING` |
| **L-5** | `package-lock.json` | 2 moderate devDependency advisories (`postcss-selector-parser`, `semver` under ESLint plugins); `npm audit --omit=dev` has 0 production vulnerabilities. | Phase 13 | `PENDING` |
