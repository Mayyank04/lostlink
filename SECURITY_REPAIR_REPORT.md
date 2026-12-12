# LostLink — Application Security Repair Report

**Date**: 2026-12-12  
**Scope**: Full-stack OWASP ASVS security audit, credential hygiene review, multi-tenant authorization hardening, cryptographic upgrades, and serverless abuse protection.

---

## 1. Critical Credentials & Git History Audit

### Hardcoded Fallback Worker Key Removed
- **Finding**: `worker/campusWorker.ts` and `k8s/overlays/campus/campus-worker-secret.yaml` previously contained a hardcoded live-looking fallback API key (`ll_camp_live_...`).
- **Fix**: Scrubbed all hardcoded values from both files. `worker/campusWorker.ts` now fails fast if `CAMPUS_WORKER_KEY` is missing, and `k8s/overlays/campus/campus-worker-secret.yaml` uses explicit non-functional `REPLACE_WITH_*` placeholders.
- **Git History & Rotation Advisory**: Scanning `origin/main` history confirmed that the hardcoded `ll_camp_live_...` worker key was previously committed in historical commits `3634f15` and `5b32d2c`. Although removed from `HEAD`, **immediately revoke and rotate any previously issued `CAMPUS_WORKER_KEY` records in your database**, and optionally purge those two historical commits using `git filter-repo` if the repository is public.

### `.gitignore` & Secret Hygiene
- Verified `.gitignore` excludes `.env`, `.env.local`, `.env.*.local`, `.next`, `node_modules`, local SQL dumps (`*.sql`, `*.dump`), local uploads (`public/uploads`, `private_uploads`, `uploads`), and test reports.
- Verified zero server secrets (`DATABASE_URL`, `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`, `RESEND_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`) use the `NEXT_PUBLIC_` prefix or leak into client bundles or health endpoints.

---

## 2. Vulnerability Remediation Matrix

| Category | Vulnerability / Gap Identified | Remediation Implemented | Verification |
| --- | --- | --- | --- |
| **Authentication & Secrets** | Weak dev fallback secrets in `env.ts` and `middleware.ts`; sandbox OTP flag risk in public deployments | Removed all production fallback secrets; enforced >= 32-char non-placeholder validation on `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`; forcibly disabled `AUTH_SANDBOX_MODE` & `NEXT_PUBLIC_DEMO_MODE` whenever `NODE_ENV=production` or `VERCEL_ENV` is `production`/`preview` | Tested in `production-hardening.test.ts` & `sandbox-otp-login-flow.test.ts` |
| **OTP Cryptographic Binding & Replay** | Unsalted SHA-256 OTP storage; weak binding to purpose/institution; race-condition risk | Upgraded OTP verifiers to **keyed HMAC-SHA256** (`OTP_HMAC_SECRET`) bound strictly to `(purpose, normalizedEmail, collegeId, otp)`; constant-time comparison; atomic single-use consumption (`consumedAt`); max 5 attempts lockout; 60s resend cooldown; zero OTP logging in production | Tested in `security-master-repair.test.ts`, `post-implementation-independent-auth-verification.test.ts` |
| **Password Reset & Admin Invites** | Weak `Math.random()` admin invitation tokens; consumed reset tokens lingered | Admin invitations now use 256-bit `crypto.randomBytes(32).toString('hex')` with single-use atomic acceptance (`/api/auth/accept-invite`); password reset tokens are stored as SHA-256 hashes, atomically consumed, deleted immediately upon use, and revoke all existing user sessions | Tested in `security-master-repair.test.ts` & `production-hardening.test.ts` |
| **Session Security & Revocation** | `refreshSessionCookie` previously invalidated concurrent session rows; suspended accounts needed strict enforcement | HTTP-only, `SameSite=Lax`, `Secure` (production) cookies; DB-backed `Session` rows checked on every authenticated request; suspended/inactive users rejected immediately across `getCurrentUser` and all tenant helpers; password reset, role change, suspension, and account deletion revoke all sessions | Tested in `student-auth-onboarding-campus.test.ts`, `security-master-repair.test.ts`, `production-hardening.test.ts` |
| **Cross-Tenant Isolation (IDOR / BOLA)** | Unauthenticated `GET /api/items`; cross-college item views; unscoped `itemService.archiveItem`; silent override instead of denial on cross-college admin queries; missing `collegeId` on conversations | Enforced authentication + verified college membership on `GET /api/items` and `GET /api/items/[id]`; scoped `archiveItem` strictly to item owner or verified same-college admin; returned HTTP `403` when college admins request foreign `collegeId`; added `collegeId` scoping and participant verification on conversations & messages; blocked domain hijacking across institutions | Tested across `comprehensive-audit-verification.test.ts`, `student-auth-onboarding-campus.test.ts`, `production-hardening.test.ts` |
| **Private Evidence Protection** | Potential leakage of private ownership proof in match explanations, item endpoints, or public storage | Private item evidence encrypted at rest using **AES-256-GCM** (`EVIDENCE_ENCRYPTION_KEY`); scrubbed for non-owners/non-admins in API responses and matching explanations; uploaded exclusively to private Supabase/S3 bucket (`lostlink-private-evidence`) and served only via authorized short-lived signed URLs from `/api/uploads/private` | Tested in `comprehensive-audit-verification.test.ts`, `security-remediation-master.test.ts` |
| **Handover Integrity** | Client previously leaked finder code hints and hardcoded fallback codes; risk of self-confirmation or unapproved handover | Removed all hardcoded handover codes and finder hints; enforced `Claim.status === APPROVED` before generating 6-digit single-use hashed handover code; hid plaintext code from finder; blocked claimant self-confirmation (`403`); executed completion inside Prisma transaction | Tested in `production-hardening.test.ts` & `handover.test.ts` |
| **File Upload Security** | Predictable user-supplied filenames; 10 MB limit; server-side upload buffering | Enforced strict MIME allowlist (`image/jpeg`, `image/png`, `image/webp` — rejects `.svg`, `.html`, `.php`, `.sh`, `.exe`), actual file magic-byte validation, 5 MB hard cap, randomized UUID object keys with MIME-derived extensions (zero path traversal), client-side canvas re-encoding (strips EXIF/GPS metadata), and server-authorized presigned uploads | Tested in `storage.test.ts`, `security-owasp.test.ts`, `security-remediation-master.test.ts` |
| **Distributed Rate Limiting & Abuse** | In-memory rate limits bypassed across serverless instances; persistent `setInterval` memory handle | Replaced with atomic PostgreSQL `INSERT ... ON CONFLICT DO UPDATE` rate limits (`RateLimitBucket`); fail-closed (`503`) on sensitive auth endpoints when DB is unavailable; zero background intervals; daily expired bucket pruning | Tested concurrently via `Promise.all` in `production-hardening.test.ts` & `security-remediation-master.test.ts` |
| **CSRF, XSS, SSRF & HTTP Headers** | Production CSP permitted `'unsafe-eval'`; `/api/*` lacked explicit `Cache-Control: no-store` | Enforced CSRF origin & `Sec-Fetch-Site` validation on state-changing API requests in middleware; removed `'unsafe-eval'` from production CSP; restricted `img-src`/`connect-src` to app origin + configured storage provider; added `Cache-Control: no-store, private` on `/api/*`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, and `HSTS` on HTTPS production; preserved `sanitizeUrl` & SSRF host validation | Verified in `security-remediation-master.test.ts`, `next.config.js`, and live production server |
| **Privacy & Data Control** | No self-service account deletion or notification preference persistence; no conversation blocking | Added self-service `DELETE /api/users/me` (requires explicit `DELETE` confirmation, revokes sessions, removes user record), persisted `GET`/`PATCH /api/notifications/preferences`, and implemented `PATCH /api/conversations/[id]` participant blocking + abuse reporting | Tested in `production-hardening.test.ts` |
| **Dependency Vulnerabilities** | Vulnerable transitive packages (`next`, `postcss`, etc.) | Upgraded Next.js (`15.5.29`), Prisma (`6.12.0`), ESLint (`9.39.5`), Vitest (`4.1.12`), and pinned `postcss` override (`^8.5.32`) | `npm audit` reports **0 vulnerabilities** |

---

## 3. Ongoing Operational Security Recommendations

1. **Rotate Secrets Annually or After Staff Turnover**: Rotate `AUTH_SECRET`, `OTP_HMAC_SECRET`, and `CRON_SECRET` via Vercel Environment Variables (note: rotating `EVIDENCE_ENCRYPTION_KEY` requires re-encrypting existing `PrivateItemEvidence` rows first).
2. **Restrict Database & Storage Console Access**: Enable MFA on your Neon, Supabase, Resend, GitHub, and Vercel accounts.
3. **Monitor Audit Logs**: Periodically review `AuditLog` entries in Platform Admin (`/platform-admin`) for anomalous login failures, role changes, or college domain approvals.
4. **Never Enable Sandbox Mode Publicly**: Keep `AUTH_SANDBOX_MODE=false` and `NEXT_PUBLIC_DEMO_MODE=false` across all Vercel environments (enforced in code as defense-in-depth).
