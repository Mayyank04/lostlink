# LostLink 3.0 — Phase 00 Security Findings Register

- **Audit Date:** 2026-12-25
- **Baseline Commit:** `79a20e1bf2a8ebf293ba6a3b7a3ca66de0071d30` (branch `upgrade/00-repository-audit`)
- **Scope:** Direct static & runtime-code verification across all 107 API handlers, Edge middleware, auth/OTP/MFA/session libraries, storage, encryption, RLS SQL, and dependency tree.
- **Summary Count:** **3 Critical** · **7 High** · **12 Medium** · **5 Low** (27 confirmed findings total). No unresolved Critical or High findings may be accepted for production launch.

---

## Critical Findings (3)

### C-1. Cross-Tenant Private Evidence Exfiltration via Unvalidated `ItemImage.objectKey` Injection
- **Severity:** CRITICAL
- **Files:** `src/server/services/item.service.ts:204-215`, `src/app/api/items/route.ts:43-47`, `src/app/api/uploads/private/route.ts:69-90`
- **Evidence:** `POST /api/items` accepts arbitrary client-supplied `images[].objectKey` and persists it in `ItemImage` with `uploaderId: user.id` without verifying ownership or visibility in `StoredFile`. When `GET /api/uploads/private?key=<rawKey>` fails the `StoredFile` authorization check (lines `39-67`), it falls through to `prisma.itemImage.findFirst({ where: { objectKey: rawKey } })` (line `70`) and grants a signed private download redirect if `itemImage.uploaderId === user.id`.
- **Reproduction Steps:**
  1. Victim uploads private ownership evidence, creating a `StoredFile` with `objectKey = K` (no `ItemImage` row).
  2. Attacker (any verified student in any institution) calls `POST /api/items` with `images: [{ url: "https://example.com/a.jpg", objectKey: K }]`.
  3. Attacker requests `GET /api/uploads/private?key=K` → `StoredFile` denies, `ItemImage` fallback matches attacker's row, server returns `302` to signed private evidence URL.
- **Proposed Resolution:** Remove the `ItemImage` fallback in `/api/uploads/private/route.ts` (make `StoredFile` strictly authoritative and require `visibility === 'PRIVATE_EVIDENCE'`), and validate in `item.service.ts` that every `images[].objectKey` matches a `StoredFile` owned by `user.id` in the same `collegeId` with `visibility === 'PUBLIC'`.
- **Target Phase:** Phase 07 / 13 (prioritize immediately with Phase 03/07 security patches)

### C-2. Cross-Tenant Privilege Escalation & `PLATFORM_ADMIN` Demotion via Global `User.role` Mutation
- **Severity:** CRITICAL
- **Files:** `src/app/api/college-admin/students/[id]/route.ts:27-97`, `src/lib/auth/tenant.ts:154-164`
- **Evidence:** `User.role` is a single global column while `isCollegeAdminFor(user, collegeId)` grants administrative access to *any* college where the user has a verified membership and global `role` is `COLLEGE_ADMIN` or `COLLEGE_MODERATOR`. `PATCH /api/college-admin/students/[id]` does not select `user.role`, does not guard against modifying a `PLATFORM_ADMIN` or peer `COLLEGE_ADMIN`, lets a single-college admin promote a multi-college member globally, and fails to revoke sessions when suspending/rejecting membership (`lines 77-94`).
- **Reproduction Steps:**
  1. User holds verified memberships in College A and College B.
  2. College A's `COLLEGE_ADMIN` calls `PATCH /api/college-admin/students/<membershipAId>` with `{ role: "COLLEGE_MODERATOR" }`.
  3. User's global `User.role` becomes `COLLEGE_MODERATOR`, granting admin/moderator access to College B.
  4. Similarly, if a `PLATFORM_ADMIN` has a membership in College A, College A's admin can demote them to `STUDENT` and delete all their sessions.
- **Proposed Resolution:** Add institution-scoped `role` onto `CollegeMembership` via forward migration and authorize college staff strictly from that membership row. Immediately guard `PATCH /api/college-admin/students/[id]` against mutating `PLATFORM_ADMIN`/`COLLEGE_ADMIN` or self, and revoke user sessions upon `SUSPENDED`/`REJECTED` transitions.
- **Target Phase:** Phase 11 / 13

### C-3. Missing Row-Level Security (RLS) on `OutboxEvent` Table in Supabase SQL
- **Severity:** CRITICAL
- **Files:** `prisma/supabase-rls.sql:23-58`, `prisma/schema.prisma:532-546`
- **Evidence:** `OutboxEvent` is defined in `prisma/schema.prisma` (and created in migrations) but omitted from `sensitive_tables[]` in `prisma/supabase-rls.sql`. On Supabase, PostgREST exposes `public."OutboxEvent"` to `anon`/`authenticated` clients if `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` is configured.
- **Reproduction Steps:** Apply `prisma/supabase-rls.sql` to Supabase PostgreSQL and query `/rest/v1/OutboxEvent` using the publishable key.
- **Proposed Resolution:** Add `'OutboxEvent'` (and any new tables added in Phases 03–11) to `sensitive_tables[]` in `prisma/supabase-rls.sql` and add an automated schema-vs-RLS parity test in Vitest verifying every `model` in `prisma/schema.prisma` is locked down in `prisma/supabase-rls.sql`.
- **Target Phase:** Phase 13 (and update SQL whenever migrations add tables)

---

## High Findings (7)

### H-1. OTP Purpose Confusion Across All Verification Callers + Client-Selectable `purpose` — **FIXED (`upgrade/02b-homepage-auth`)**
- **Severity:** HIGH (Remediated & regression-tested in `src/tests/phase03-auth-otp-security.test.ts`)
- **Files:** `src/lib/auth/emailVerification.ts:173-185, 265-271`, `src/app/api/auth/login-otp/route.ts:99-101`, `src/app/api/auth/verify-college/route.ts:128-130`, `src/app/api/auth/register/route.ts:403`, `src/app/api/auth/send-otp/route.ts:15, 98-102`
- **Evidence:** Zero callers pass `options.purpose` to `verifyEmailVerificationOTP`, so HMAC verification derives purpose from the stored record itself. Meanwhile `POST /api/auth/send-otp` lets the client pick `purpose` (`LOGIN_OTP | REGISTRATION | EMAIL_VERIFICATION`).
- **Reproduction Steps:** Trigger a `REGISTRATION` OTP via `/api/auth/resend-otp`, then submit that code directly to `POST /api/auth/login-otp` — it verifies and creates a full session.
- **Proposed Resolution:** Make `purpose: OtpPurpose` a mandatory parameter in `verifyEmailVerificationOTP`, enforce exact expected purpose per endpoint (`login-otp` → `LOGIN_OTP`, `register` → `REGISTRATION`, `verify-college` → explicit registration/verification purpose), and hardcode `LOGIN_OTP` in `POST /api/auth/send-otp`.
- **Target Phase:** Phase 03

### H-2. Non-Atomic OTP Failed-Attempt Increment (Concurrent Brute-Force Race) — **FIXED (`upgrade/02b-homepage-auth`)**
- **Severity:** HIGH (Remediated via PostgreSQL `pg_advisory_xact_lock` transactional verification & regression-tested under 8 concurrent requests in `src/tests/phase03-auth-otp-security.test.ts`)
- **Files:** `src/lib/auth/emailVerification.ts:179-185, 255-284`
- **Evidence:** `findFirst` reads `attempts`, checks `attempts >= maxAttempts` in JS memory, checks HMAC, and only afterward runs `prisma.verificationToken.update({ data: { attempts: { increment: 1 } } })` without a row lock or conditional pre-check update.
- **Reproduction Steps:** Fire 20 concurrent `POST /api/auth/login-otp` requests with distinct 6-digit guesses; all in-flight requests observe `attempts < 5` before increments commit.
- **Proposed Resolution:** Atomically reserve an attempt *before* comparison via conditional SQL/Prisma `UPDATE "VerificationToken" SET attempts = attempts + 1 WHERE id = $1 AND "consumedAt" IS NULL AND "expiresAt" > NOW() AND attempts < "maxAttempts" RETURNING ...` (or `SELECT ... FOR UPDATE` inside `$transaction`).
- **Target Phase:** Phase 03

### H-3. Silent MFA Disabling & Secret Overwrite via Unprotected `POST /api/auth/mfa/setup`
- **Severity:** HIGH
- **Files:** `src/app/api/auth/mfa/setup/route.ts:35-44`
- **Evidence:** Only requires `requireAuth(req)` and immediately sets `mfaEnabled: false`, overwriting `mfaSecret` and `mfaRecoveryCodes` without checking if MFA is already enabled or verifying password/TOTP.
- **Reproduction Steps:** With any active session of an MFA-enabled admin, call `POST /api/auth/mfa/setup` — MFA is immediately disabled and attacker receives fresh enrollment secret & recovery codes.
- **Proposed Resolution:** Reject `POST /api/auth/mfa/setup` with `409 Conflict` when `mfaEnabled === true`, store unverified setup secrets in a separate `pendingMfaSecret` column until `/api/auth/mfa/verify` confirms a valid TOTP code, and require password + TOTP for re-enrollment.
- **Target Phase:** Phase 03

### H-4. Optional Admin MFA, `CAMPUS_SECURITY` OTP Bypass & Non-MFA Staff Google OAuth
- **Severity:** HIGH
- **Files:** `src/app/api/auth/login/route.ts:168`, `src/app/api/auth/send-otp/route.ts:75-78`, `src/app/api/auth/login-otp/route.ts:82-86`, `src/app/api/auth/verify-college/route.ts:78-82`, `src/app/api/auth/google/callback/route.ts:152-167`, `src/app/api/auth/mfa/disable/route.ts:47-72`
- **Evidence:** Admin MFA is never enforced (`mfaEnabled` defaults `false` and can be disabled freely); `CAMPUS_SECURITY` is omitted from OTP blocklists; `google/callback` allows non-MFA `COLLEGE_ADMIN`, `COLLEGE_MODERATOR`, and `CAMPUS_SECURITY` sign-in and auto-links `googleSub`.
- **Reproduction Steps:** Request OTP for a `CAMPUS_SECURITY` email via `send-otp` + `login-otp`, or sign in via Google OAuth as a non-MFA `COLLEGE_ADMIN`.
- **Proposed Resolution:** Block all non-`STUDENT` roles from passwordless OTP login and Google OAuth; enforce mandatory MFA enrollment for `PLATFORM_ADMIN` and `COLLEGE_ADMIN` before granting dashboard access.
- **Target Phase:** Phase 03 / 11

### H-5. Claim Approval & Handover Race Conditions + Brute-Forceable Handover OTP
- **Severity:** HIGH
- **Files:** `src/app/api/claims/[id]/route.ts:190-217`, `src/app/api/college-admin/claims/[id]/route.ts:48-57, 102-156`, `src/app/api/platform-admin/claims/route.ts:84-156`, `src/app/api/claims/[id]/{cancel,dispute}/route.ts`, `src/app/api/handovers/route.ts:42-120`, `src/app/api/handovers/[id]/{confirm,regenerate}/route.ts`, `src/app/api/college-admin/handover/route.ts:127-150`
- **Evidence:**
  1. Concurrent approval of two claims on the same item can both succeed under `READ COMMITTED` without `SELECT ... FOR UPDATE` or a partial unique index.
  2. `college-admin/claims/[id]` only blocks `COMPLETED` (not `RETURNED`), `platform-admin/claims` has no terminal guard, neither cancels pending `HandoverChallenge`, and `handovers` / `regenerate` check `CONFIRMED` outside `$transaction` (allowing confirmed handovers to be resurrected to `PENDING`).
  3. `handovers/[id]/confirm` rate-limits only `${id}:${ip}` (bypassable via IP rotation and alternating `challenge.id`/`claimId`) with no persistent `attempts`/`maxAttempts` counter on `HandoverChallenge` despite a 24-hour TTL.
- **Proposed Resolution:** Add partial unique indexes on active claims/approved claims/handovers, lock the parent `Item` row (`FOR UPDATE`) in a unified transactional claim/handover service, add persistent `attempts`/`maxAttempts` lockout on `HandoverChallenge` (keyed globally by challenge ID), and fix `college-admin/claims/[id]` invalid select fields.
- **Target Phase:** Phase 09

### H-6. Cross-Tenant Reported-Message Data Leak in `GET /api/admin/messages/reports`
- **Severity:** HIGH
- **Files:** `src/app/api/admin/messages/reports/route.ts:28-35`
- **Evidence:** Third `OR` branch `{ message: { sender: { memberships: { some: { collegeId } } } } }` exposes reports originating in College B's conversations to College A's administrator whenever the message sender belongs to both colleges.
- **Reproduction Steps:** Multi-college student gets reported in a College B claim conversation → College A admin calls `GET /api/admin/messages/reports` and reads College B message content & reporter email.
- **Proposed Resolution:** Remove the `sender.memberships` branch and filter strictly by `conversation.collegeId === collegeId || conversation.item.collegeId === collegeId`.
- **Target Phase:** Phase 10 / 11

### H-7. Cloudflare Turnstile Bot-Protection Bypass on Password Login — **FIXED (`upgrade/02b-homepage-auth`)**
- **Severity:** HIGH (Remediated via server-signed 3-minute `mfaChallengeToken` bound to user/email/IP & regression-tested in `src/tests/phase03-auth-otp-security.test.ts`)
- **Files:** `src/app/api/auth/login/route.ts:89-97`
- **Evidence:** `if (!totpCode)` skips `verifyTurnstileToken(turnstileToken, ip)`. For non-MFA accounts, `totpCode` is completely ignored later in the route.
- **Reproduction Steps:** Send `POST /api/auth/login` with `{ email, password, totpCode: "000000" }` and omit `turnstileToken` — Turnstile is bypassed completely.
- **Proposed Resolution:** Issue a signed, short-lived, single-use `mfaChallengeToken` after Step 1 (password + Turnstile), and only skip Turnstile on Step 2 when a valid `mfaChallengeToken` is presented.
- **Target Phase:** Phase 03

---

## Medium Findings (12)

| ID | File Path & Lines | Summary & Evidence | Proposed Resolution | Target Phase |
| --- | --- | --- | --- | --- |
| **M-1** | `src/lib/auth/tenant.ts:154-205`, `api/college-admin/{settings,campuses,locations}`, `api/admin/memberships/[id]` | **BFLA:** `COLLEGE_MODERATOR` is authorized identically to `COLLEGE_ADMIN` and can edit institution settings, create campuses/locations, and suspend a `COLLEGE_ADMIN`. | Split `requireCollegeAdminOnly` from moderator permissions and block moderators from mutating `COLLEGE_ADMIN` memberships. | Phase 11 |
| **M-2** | `src/lib/auth/emailVerification.ts:62-112, 188-238`, `src/lib/config/auth.ts:21` | Concurrent OTP issuance race bypasses 60s cooldown and creates multiple active challenges; local sandbox OTP succeeds even when no `activeRecord` exists; OTP TTL is 10m vs recommended 5m. | Serialize issuance in a transaction with partial unique active index; require valid `activeRecord` even in sandbox; lower OTP TTL to 5m. | Phase 03 |
| **M-3** | `api/auth/{resend-otp,verify-college,register,send-registration-otp,send-otp,login-otp}/route.ts` | Missing standalone per-IP & per-email buckets on `resend-otp`, `verify-college`, and `register`; pre-OTP `403`/`409` responses enumerate existing emails, admin roles, suspended status, and manual memberships. | Add independent IP + email rate limits on every OTP/register route and normalize unauthenticated error responses. | Phase 03 |
| **M-4** | `api/items/[id]`, `api/claims/[id]/**`, `api/uploads/**`, `api/conversations/route.ts:217` | Owner/participant checks omit active verified membership check after suspension; newly registered `PENDING` users receive a live session cookie allowing uploads to `shared/` and direct messages to `PLATFORM_ADMIN`. | Enforce `requireCollegeMembership` on tenant-scoped mutations/uploads and route unverified support inquiries to `/api/support/contact`. | Phase 03 / 07 / 13 |
| **M-5** | `src/app/api/uploads/presign/route.ts:10-77`, `src/lib/storage/objectStorage.ts:313-355` | Direct Supabase signed upload grants do not enforce declared `contentType` or `fileSize` server-side after upload. | Configure strict Supabase bucket MIME/size rules and verify object `Content-Type`, `Content-Length`, and magic-byte header before marking `StoredFile` attached. | Phase 07 / 13 |
| **M-6** | `api/college-admin/settings:18`, `api/platform-admin/colleges/**`, `api/platform-admin/applications:20` | Zod `z.string().url()` and unvalidated `logoUrl` accept `javascript:` / `data:` URIs (stored XSS vector). | Enforce `validateSafeUrl(..., { allowedProtocols: ['https:', 'http:'] })` across all `website` and `logoUrl` inputs. | Phase 11 / 13 |
| **M-7** | `api/auth/accept-invite:99-165`, `api/platform-admin/colleges/[id]/invite-admin:138`, `colleges:319`, `applications/[id]:208` | `CollegeAdminInvitation.token` stored in plaintext; `accept-invite` skips active-college check, reactivates `SUSPENDED` existing users, can demote `PLATFORM_ADMIN`, and fails to revoke existing sessions. | Store SHA-256 hash only; verify active non-archived college; reject suspended/platform-admin targets; revoke sessions on accept. | Phase 11 / 13 |
| **M-8** | `src/app/api/auth/google/callback/route.ts:195-248` | Google OAuth creates new student accounts without checking `PlatformSetting.openRegistration === 'false'`. | Enforce `openRegistration` check before auto-creating accounts in OAuth callback. | Phase 03 / 04 |
| **M-9** | `src/lib/auth/csrf.ts:9-10, 91-98` | Production cookie mutations missing `Origin`, `Referer`, AND `Sec-Fetch-Mode` fall through to `{ valid: true }`; `x-forwarded-host` trusted unconditionally. | Reject all production cookie-authenticated mutations missing `Origin` and `Referer`; restrict `x-forwarded-host` trust to `VERCEL === '1'`. | Phase 13 |
| **M-10** | `src/app/api/auth/login/route.ts:181, 200-206`, `src/lib/auth/mfa.ts:96-119` | TOTP codes can be replayed within the ±30s window (`lastUsedStep` not persisted); recovery code deletion is non-atomic. | Persist `User.mfaLastUsedStep` with atomic conditional update and consume recovery codes atomically. | Phase 03 |
| **M-11** | `prisma/schema.prisma:388`, `api/college-admin/{overview,claims/[id]}`, `api/platform-admin/claims` | `Claim.handoverCode` stored in plaintext alongside hashed `HandoverChallenge.codeHash`; admin endpoints return raw `Claim` rows including `handoverCode` and raw encrypted evidence ciphertext. | Encrypt `handoverCode` at rest (or store only in encrypted field for authorized claimant retrieval) and use explicit `select` projections on admin endpoints. | Phase 09 / 13 |
| **M-12** | `src/app/api/users/me/route.ts:112-171` | `DELETE /api/users/me` permanently deletes the user without password/OTP/MFA re-authentication and leaves `StoredFile` objects orphaned in cloud storage. | Require fresh password/OTP (+ TOTP if enabled) re-auth and delete associated `StoredFile` objects cleanly. | Phase 13 |

---

## Low Findings (5)

| ID | File Path & Lines | Summary & Evidence | Target Phase |
| --- | --- | --- | --- |
| **L-1** | `src/middleware.ts:8-13`, `src/lib/config/env.ts:3-12, 292-298`, `src/middleware.ts:154` | Middleware checks 4 secret placeholder fragments vs 8 in `env.ts`; `getAppBaseUrl` trusts `*.vercel.app` Host header fallback if `APP_URL`/`VERCEL_URL` unset; open-redirect check should also reject `/\`. | Phase 03 / 13 |
| **L-2** | `api/auth/login:209`, `api/auth/mfa/{verify,disable}`, `api/platform-admin/settings:14,56` | Old DB session not destroyed on re-login; MFA enable/disable does not revoke other sessions; `User.mustChangePassword` and `PlatformSetting.maintenanceMode` are unenforced. | Phase 03 / 11 |
| **L-3** | `api/platform-admin/{claims,reports,users,colleges,settings}`, `api/college-admin/**`, `api/items/route.ts:33` | Unvalidated enum query casts & `NaN` pagination cause 500s; unsafe `req.json()` in college-admin routes; `platform-admin/settings` upserts arbitrary keys; `POST /api/items` lets students set `custodyStatus: 'RETURNED_TO_OWNER'`. | Phase 07 / 11 |
| **L-4** | `api/platform-admin/matching:91`, `api/college-admin/overview:84`, `api/conversations:334`, `api/handovers/**`, `api/notifications/push`, `lib/crypto/evidenceEncryption.ts:48-75`, `prisma/schema.prisma:297`, `api/colleges/request:137` | `retryFailed` references nonexistent `errorMessage`; overview counts `'OPEN'` instead of `'PENDING'`; `initialMessage` leaks 80 chars into notifications; missing RL on handover/push; `decryptEvidence` returns raw ciphertext on tampered GCM tag; global `idempotencyKey` collision; `colleges/request` skips email-derived domain conflict check. | Phase 08 / 09 / 10 / 13 |
| **L-5** | `package-lock.json` (`npm audit` devDependencies) | 2 newly reported moderate devDependency advisories (`postcss-selector-parser` GHSA-67xj-gfww-g738, `semver` GHSA-rfgr-cjwv-66j6 under ESLint plugins); `npm audit --omit=dev` has **0** production vulnerabilities. | Phase 01 / 13 |
