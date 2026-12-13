# LostLink Security Report

This document summarizes the security architecture, concrete defects discovered and repaired through code audit and automated testing, OWASP mitigation controls, and ongoing operational security requirements for `https://lostlink.cv`.

---

## 1. Confirmed Defects Identified & Repaired

### Production Recovery & Registration Security Hardenings (Dec 2026)
1. **Half-Configured Cloudflare Turnstile Fail-Closed Guard (`src/lib/security/turnstile.ts` — Fixed):**
   - Previously, setting only `NEXT_PUBLIC_TURNSTILE_SITE_KEY` or only `TURNSTILE_SECRET_KEY` could silently bypass bot protection or break forms unpredictably.
   - **Fix:** Added `getTurnstileConfigState()` detecting partial key misconfiguration and failing closed (`503`) server-side while surfacing an explicit administrator alert on `/register`. Server verification now also checks the returned `hostname` (matching `APP_URL`) and optional `expectedAction` when provided by Cloudflare.
2. **Registration Mode Integrity & Safe Pending-Account Recovery (`src/app/api/auth/register/route.ts` — Fixed):**
   - Previously, institutional domain resolution ran before checking whether the student selected manual review mode, and email delivery failures after user creation could strand accounts in an unrecoverable state.
   - **Fix:** Server strictly enforces explicit `registrationMode` (`university_email` vs `manual_review`), blocks approved institutional emails inside manual mode with `400 USE_UNIVERSITY_EMAIL_MODE` (preventing silent workflow escalation), handles concurrent duplicate races (`P2002`), separates account creation from email dispatch (`emailDispatched: false` -> safe resend recovery), and permits pending-account retry ONLY when the submitted password matches the existing Argon2id hash AND no active unexpired `VerificationToken` exists (returning `409 PENDING_VERIFICATION_EXISTS` otherwise, without leaking credentials).
3. **Hardened Administrator CLI Provisioning & Invite Authorization (`scripts/bootstrap-super-admin.ts`, `scripts/provision-college-admin.ts`, `src/app/api/platform-admin/colleges/[id]/invite-admin/route.ts` — Fixed):**
   - Added true raw-TTY hidden password entry (zero echo to stdout/scrollback), explicit sanitized DB host confirmation before writing, rejection of `SUSPENDED` account promotion/invitation, rejection of invitations to archived/inactive institutions, automatic revocation of prior sessions on role/password changes, and immutable `AuditLog` entries. Administrator creation remains strictly CLI/authenticated-admin only — never exposed via a public HTTP endpoint.
4. **Strict Single-University Isolation Without Fallback (`src/lib/config/institution.ts` — Fixed):**
   - Removed the fallback to the first active college when `ENABLE_MULTI_UNIVERSITY=false`, ensuring single-university deployments never silently bind students to an unintended tenant if `DEFAULT_INSTITUTION_SLUG` is uninitialized.
5. **Privacy-Safe PWA Service Worker Cache & Update Guard (`public/sw.js`, `src/components/pwa/PwaManager.tsx` — Fixed):**
   - Bumped cache version to `lostlink-static-v2`, excluded `/_next/*` build chunks, `/api/*`, authenticated dashboards, messages, private evidence, and signed URLs from SW caching, and guarded `controllerchange` reloads with `hadController === true` so first-visit installs never abort form submissions or navigation.
6. **Self-Hosted Fonts & Least-Privilege Camera Permissions Policy (`src/app/layout.tsx`, `next.config.js`, `src/components/reports/PhotoUploader.tsx` — Hardened):**
   - Replaced third-party Google Fonts network loading (`next/font/google`) with self-hosted SIL-OFL WOFF2 variable fonts via `next/font/local`, removing external font CDN requests from student browsers and tightening CSP (`style-src 'self' 'unsafe-inline'; font-src 'self' data:`).
   - Updated `Permissions-Policy` from `camera=()` to `camera=(self), microphone=(), geolocation=(), browsing-topics=()` so user-initiated mobile camera photo capture works on LostLink's own origin while microphone and geolocation remain strictly disabled.

### Earlier Critical Security Fixes Retained & Verified
6. **TOTP MFA Verification Object Truthiness & Argument Order (`login`, `mfa/verify`, `mfa/disable` — Fixed):**
   - Fixed `Boolean(verifyTotp(...))` truthiness bypass and reversed `(token, secret)` arguments; verified with negative, positive, and recovery-code replay tests.
7. **Real Production Email Delivery & HMAC-SHA256 OTPs (`src/lib/email/provider.ts`, `src/lib/auth/emailVerification.ts`):**
   - Replaced no-op logging with Resend/SMTP dispatch, server-keyed HMAC-SHA256 OTP hashing (`OTP_HMAC_SECRET`), atomic single-use consumption, attempt caps, resend cooldowns, and zero production OTP logging.
8. **Strict Secret Validation & Sandbox Lockout (`src/lib/config/env.ts`, `src/middleware.ts`):**
   - Production fails closed if `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, or `OTP_HMAC_SECRET` are missing, under 32 chars, or contain placeholder strings. Sandbox auth and demo mode are forcibly disabled in production and Vercel preview deployments.
9. **Distributed Atomic Rate Limiting (`src/lib/auth/rateLimit.ts`):**
   - Replaced process-local in-memory maps and `setInterval` timers with PostgreSQL atomic `RateLimitBucket` upserts failing closed (`503`) on sensitive auth paths when the DB is unavailable.
10. **Direct-to-Storage Uploads & Private Evidence Escrow (`src/lib/storage/objectStorage.ts`):**
    - Blocked local disk storage in production; separated public report media (`STORAGE_BUCKET_NAME`) and strictly private ownership evidence (`STORAGE_PRIVATE_BUCKET_NAME`), with AES-256-GCM encryption for private text attributes and short-lived authorized signed download URLs (`GET /api/uploads/private`).
11. **Hardcoded Worker Credentials Removed (`worker/campusWorker.ts`, K8s manifests):**
    - Removed hardcoded fallback keys; matching executes inline inside bounded serverless transactions without requiring continuously running worker processes.

---

## 2. OWASP & Application Security Control Matrix

| Risk Area | Implemented Control |
| --- | --- |
| **Broken Access Control & IDOR** | Centralized `requireAuth`, `requireVerifiedCollegeAccess`, `isCollegeAdminFor`, `isCampusCustodyStaffFor`, `requirePlatformAdmin` (`src/lib/auth/tenant.ts`) on every API route; cross-tenant tests pass. |
| **Privilege Escalation** | Least-privilege role matrix (`STUDENT`, `CAMPUS_SECURITY`, `COLLEGE_MODERATOR`, `COLLEGE_ADMIN`, `PLATFORM_ADMIN`). Students cannot self-promote; `CAMPUS_SECURITY` cannot alter university settings (`403`); `COLLEGE_ADMIN` cannot promote users to `COLLEGE_ADMIN`/`PLATFORM_ADMIN`; role changes immediately revoke sessions. |
| **Direct Supabase PostgREST Bypass** | `prisma/supabase-rls.sql` enables and forces deny-by-default RLS on all 33 tables and revokes `anon`/`authenticated` grants. `SUPABASE_SERVICE_ROLE_KEY` is strictly server-only (never `NEXT_PUBLIC_`). |
| **CSRF** | `src/middleware.ts` validates `Origin` / `Referer` / `Sec-Fetch-Site` on all state-changing API requests (`src/lib/auth/csrf.ts`), plus `SameSite=Lax` HTTP-only cookies. |
| **XSS & Clickjacking** | Restrictive Content Security Policy in `next.config.js` (no `unsafe-eval` in production, `object-src 'none'`, `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`). |
| **SQL Injection** | Parameterized Prisma ORM queries throughout; raw SQL uses tagged Prisma templates (`$queryRaw` / `$executeRaw`) exclusively. |
| **Authentication & Session Fixation** | Argon2id password hashing, DB-backed opaque `sessionToken` inside HS256 JWT, `HttpOnly` + `Secure` (prod) + `SameSite=Lax` cookies, immediate session revocation on suspension, password reset, role change, or account deletion. |
| **Google OAuth Safety** | PKCE (`S256`) + cryptographic `state` cookie validation; personal `@gmail.com` accounts are **never** accepted as proof of university membership. |
| **Bot & Abuse Protection** | Optional Cloudflare Turnstile server-side verification (with hostname & action validation + half-config fail-closed guard) plus atomic PostgreSQL rate limits across auth, OTP, password reset, contact, messaging, and reporting endpoints. |
| **File Upload Attacks** | Magic-byte signature inspection (JPEG/PNG/WebP/PDF only — blocks executables & SVG), MIME allowlist, size limits, randomized tenant-scoped keys, client-side EXIF/GPS stripping. |
| **PWA Cache Leaks** | `public/sw.js` (`lostlink-static-v2`) refuses to cache `/_next/*`, `/api/*`, authenticated routes, messages, or signed storage URLs, and purges caches on logout (`CLEAR_USER_CACHE`). |
| **Dependency Vulnerabilities** | `npm ci` + `npm audit --omit=dev` verified **0 vulnerabilities** (`Next.js 15.5.29`, `Prisma 6.12.0`). |

---

## 3. Security Operational Requirements

- Rotate `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`, `RESEND_API_KEY`, or `SUPABASE_SERVICE_ROLE_KEY` immediately if ever exposed. (Rotating `EVIDENCE_ENCRYPTION_KEY` requires decrypting and re-encrypting stored `PrivateEvidence` and `User.mfaSecret` fields.)
- Require every `PLATFORM_ADMIN`, `COLLEGE_ADMIN`, `COLLEGE_MODERATOR`, and `CAMPUS_SECURITY` account to enable TOTP MFA in `/profile` before onboarding real students.
- Never enable `AUTH_SANDBOX_MODE=true` or `NEXT_PUBLIC_DEMO_MODE=true` in any public deployment.
- Keep `npm run doctor` strictly read-only and never commit `.env.local`, database dumps, or administrator passwords to Git.
