# LostLink Security Report

This document summarizes the security architecture, threat mitigations, concrete vulnerabilities discovered and fixed during verification, and ongoing security requirements for `https://lostlink.cv`.

---

## 1. Confirmed Defects Identified & Repaired

### Critical MFA Bugs Caught & Fixed During Integration Testing
1. **TOTP Verification Object Truthiness Bypass (Critical — Fixed):**
   - `verifyTotp()` returns `{ valid: boolean; matchedStep?: number }`. Calling `Boolean(verifyTotp(...))` evaluated every non-null object as truthy, which would have accepted invalid codes during MFA verification/login/disable.
   - **Fix:** Updated `src/app/api/auth/login/route.ts`, `src/app/api/auth/mfa/verify/route.ts`, and `src/app/api/auth/mfa/disable/route.ts` to strictly check `verifyTotp(code, secret).valid`.
2. **Swapped `(token, secret)` Argument Order in TOTP Verification (High — Fixed):**
   - `verifyTotp(token, secret)` expects the 6-digit user token first and the Base32 secret second; the initial route wiring reversed those arguments.
   - **Fix:** Corrected argument order across all three routes and added an end-to-end integration test (`src/tests/university-first-pwa.test.ts`) asserting rejection of invalid TOTP (`400`/`401`), acceptance of valid TOTP (`200`), single-use consumption of recovery codes, and rejection of replayed recovery codes (`401`).

### Earlier Production & Security Repairs Retained & Verified
3. **Production OTP Email Delivery:** Replaced no-op production logging with real Resend / SMTP provider dispatch (`src/lib/email/provider.ts`), HMAC-SHA256 OTP hashing (`OTP_HMAC_SECRET`), single-use consumption, atomic attempt tracking, and zero production OTP logging.
4. **Removal of Unsafe Defaults & Fallback Secrets:** `src/lib/config/env.ts` and `src/middleware.ts` fail closed in production if `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, or `OTP_HMAC_SECRET` are missing, shorter than 32 bytes, or contain placeholder fragments. Public sandbox auth and demo mode are disabled in production.
5. **Distributed Atomic Rate Limiting:** Replaced in-memory-only throttling and `setInterval` timers with PostgreSQL atomic `RateLimitBucket` upserts (`src/lib/auth/rateLimit.ts`), failing closed (`503`) on sensitive auth endpoints when the database is unavailable.
6. **Direct-to-Storage Uploads & Private Evidence Escrow:** Eliminated local filesystem storage requirements in production; private evidence is stored in a dedicated private bucket (`lostlink-private`) with AES-256-GCM encryption for text evidence and server-authorized short-lived signed URLs (`GET /api/uploads/private`).
7. **Hardcoded Worker Credentials Removed:** Removed hardcoded campus worker tokens; serverless matching runs inline without continuously running external worker daemons.

---

## 2. OWASP & Application Security Control Matrix

| Risk Area | Implemented Control |
| --- | --- |
| **Broken Access Control & IDOR** | Centralized `requireAuth`, `requireVerifiedCollegeAccess`, `isCollegeAdminFor`, `isCampusCustodyStaffFor`, `requirePlatformAdmin` (`src/lib/auth/tenant.ts`) on every API route; cross-tenant tests pass. |
| **Privilege Escalation** | Least-privilege role matrix (`STUDENT`, `CAMPUS_SECURITY`, `COLLEGE_MODERATOR`, `COLLEGE_ADMIN`, `PLATFORM_ADMIN`). Students cannot assign roles; `CAMPUS_SECURITY` cannot alter university settings (`403`); `COLLEGE_ADMIN` cannot promote users to `COLLEGE_ADMIN` or `PLATFORM_ADMIN` (`400`/`403`); role changes revoke user sessions immediately. |
| **Direct Supabase PostgREST Bypass** | `prisma/supabase-rls.sql` enables and forces deny-by-default RLS on all 33 tables and revokes `anon`/`authenticated` table grants. `SUPABASE_SERVICE_ROLE_KEY` is strictly server-only. |
| **CSRF** | `src/middleware.ts` validates `Origin` / `Referer` / `Sec-Fetch-Site` on all state-changing API requests (`src/lib/auth/csrf.ts`), plus `SameSite=Lax` HTTP-only cookies. |
| **XSS & Clickjacking** | Restrictive Content Security Policy in `next.config.js` (no `unsafe-eval` in production, `object-src 'none'`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`). React escapes rendered text; no unsafe HTML injection from user input. |
| **SQL Injection** | Parameterized Prisma ORM queries throughout; raw SQL uses tagged Prisma templates (`$queryRaw` / `$executeRaw`) exclusively. |
| **Authentication & Session Fixation** | Argon2id password hashing, DB-backed opaque `sessionToken` inside HS256 JWT, `HttpOnly` + `Secure` (prod) + `SameSite=Lax` cookies, immediate session revocation on suspension/password reset/role change/deletion. |
| **Google OAuth Safety** | PKCE (`S256`) + cryptographic `state` cookie validation; verified Google email required; personal `@gmail.com` accounts are **never** accepted as proof of university membership. |
| **Bot & Abuse Protection** | Optional Cloudflare Turnstile server-side verification (`src/lib/security/turnstile.ts`) on login, registration, password reset, and contact forms; distributed PostgreSQL rate limits across all sensitive endpoints. |
| **File Upload Attacks** | Magic-byte file signature inspection (JPEG/PNG/WebP/PDF only — blocks executables and SVG), MIME allowlist, size limits, randomized tenant-scoped object keys, client-side EXIF/GPS metadata stripping via canvas re-encoding. |
| **PWA Cache Leaks** | `public/sw.js` strictly refuses to cache `/api/*`, authenticated routes, messages, or signed storage URLs, and purges caches on logout (`CLEAR_USER_CACHE`). |
| **Dependency Vulnerabilities** | `npm audit --omit=dev` verified **0 production vulnerabilities** (Next.js `15.5.29`, Prisma `6.12.0`). |

---

## 3. Security Operational Requirements

- Rotate `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`, `RESEND_API_KEY`, or `SUPABASE_SERVICE_ROLE_KEY` immediately if ever exposed. (Note: rotating `EVIDENCE_ENCRYPTION_KEY` requires decrypting and re-encrypting stored `PrivateEvidence` and `User.mfaSecret` fields.)
- Require every `PLATFORM_ADMIN`, `COLLEGE_ADMIN`, `COLLEGE_MODERATOR`, and `CAMPUS_SECURITY` account to enable TOTP MFA in `/profile` before production student onboarding.
- Never set `AUTH_SANDBOX_MODE=true` or `NEXT_PUBLIC_DEMO_MODE=true` in any public deployment.
