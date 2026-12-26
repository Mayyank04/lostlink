# LostLink — Environment Variable Setup Guide

This document is the authoritative reference for every environment variable read by LostLink's codebase (`src/lib/config/env.ts`, `src/lib/config/institution.ts`, `src/lib/config/storage.ts`, `src/lib/db.ts`, `src/lib/security/turnstile.ts`, `src/lib/realtime/supabaseRealtime.ts`).

> **Security Rules:**
> - **Never** commit `.env`, `.env.local`, `.env.production.local`, or `.vercel/` to Git.
> - **Never** prefix server-only secrets (`DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`, `CRON_SECRET`, `RESEND_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `TURNSTILE_SECRET_KEY`) with `NEXT_PUBLIC_`.
> - **Always** isolate Local, Preview, and Production databases and secrets.

---

## 1. Required Production Variables (Vercel Production Scope)

| Variable | Scope | Required | Production Value / Format | Purpose |
| --- | --- | --- | --- | --- |
| `APP_URL` | Server | Yes | `https://lostlink.cv` | Canonical origin for email links, OAuth callbacks, CSP/HSTS, and Turnstile hostname validation |
| `NEXT_PUBLIC_APP_URL` | Client + Server | Yes | `https://lostlink.cv` | Public canonical origin metadata & links (inlined at build time) |
| `DEFAULT_INSTITUTION_SLUG` | Server | Yes | `iilm-greater-noida` | Authoritative launch university slug in single-university mode |
| `ENABLE_MULTI_UNIVERSITY` | Server | Yes | `false` | Locks backend to single-university launch mode (`iilm-greater-noida`) |
| `NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY` | Client + Server | Yes | `false` | Hides multi-college picker on frontend (inlined at build time) |
| `DATABASE_URL` | Server | Yes | Supabase Transaction Pooler (`:6543`, `?pgbouncer=true&connection_limit=1&sslmode=require`) | Runtime serverless PostgreSQL queries (`src/lib/db.ts` also auto-appends `pgbouncer=true` on `:6543`) |
| `DIRECT_URL` | Server / CLI | Yes | Supabase Direct PostgreSQL (`:5432`, `?sslmode=require`) | Required by `prisma/schema.prisma` for `npm run db:migrate:deploy` & `pg_dump` backups |
| `AUTH_SECRET` | Server + Middleware | Yes | 64-char random hex (`>= 32` chars) | HS256 JWT signing for HTTP-only session cookies; no fallback in production |
| `EVIDENCE_ENCRYPTION_KEY` | Server | Yes | 64-char random hex (`>= 32` chars) | AES-256-GCM encryption for private ownership evidence and TOTP MFA secrets |
| `OTP_HMAC_SECRET` | Server | Yes | 64-char random hex (`>= 32` chars) | Keyed HMAC-SHA256 hashing of verification OTP codes |
| `CRON_SECRET` | Server | Yes | 64-char random hex | Bearer token authorizing Vercel daily Cron `GET /api/cron/maintenance` |
| `SESSION_EXPIRY_DAYS` | Server | Optional | `7` (integer `1–30`) | Session cookie lifetime in days |
| `EMAIL_PROVIDER` | Server | Yes | `resend` (or `smtp`) | Active transactional email provider (`test` is blocked in production) |
| `RESEND_API_KEY` | Server | If `resend` | `re_...` (sending-only key) | Resend API authentication |
| `EMAIL_FROM` | Server | Yes | `LostLink <noreply@mail.lostlink.cv>` | Must match verified sending domain in Resend/SMTP |
| `STORAGE_PROVIDER` | Server | Yes | `supabase` (or `s3` / `r2`) | Active object storage driver (`local` is blocked in production) |
| `SUPABASE_URL` | Server | If `supabase` | `https://<project-ref>.supabase.co` | Supabase Storage & Realtime server API base URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Server | If `supabase` | Secret service-role key | Issues short-lived signed upload/download URLs after server authorization |
| `STORAGE_BUCKET_NAME` | Server | Yes | `lostlink-media` | Report photos bucket (legacy alias `STORAGE_PUBLIC_BUCKET` also accepted) |
| `STORAGE_PRIVATE_BUCKET_NAME` | Server | Yes | `lostlink-private-evidence` | Strictly private ownership evidence & chat attachment bucket (legacy alias `STORAGE_PRIVATE_BUCKET` also accepted) |
| `REQUIRE_ADMIN_MFA` | Server | Yes | `true` | Enforces mandatory TOTP MFA on `PLATFORM_ADMIN` and `COLLEGE_ADMIN` API routes in production (enroll TOTP MFA on `/profile` first) |
| `AUTH_SANDBOX_MODE` | Server | Yes | `false` | Forcibly disabled in production; explicitly set `false` for audit clarity |
| `NEXT_PUBLIC_AUTH_SANDBOX_MODE` | Client | Yes | `false` | Disables local sandbox OTP banner |
| `NEXT_PUBLIC_DEMO_MODE` | Client | Yes | `false` | Disables local demo controls |

---

## 2. Optional Production Integrations

| Variable(s) | Scope | Rules & Behavior |
| --- | --- | --- |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` | Client + Server | **Must be set together or both omitted.** Setting only one fails closed (`503`) to prevent accidental bot-protection bypass. Add `lostlink.cv` and `www.lostlink.cv` in Cloudflare Turnstile widget settings. |
| `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Client | Enables metadata-only Supabase Realtime message pings (alias `NEXT_PUBLIC_SUPABASE_ANON_KEY` also supported). If omitted, messaging falls back cleanly to visibility-aware adaptive polling. |
| `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` + `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED` | Server + Client | Enables Google OAuth sign-in (`https://lostlink.cv/api/auth/google/callback`). Personal `@gmail.com` accounts are never auto-approved. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | Server | Required only when `EMAIL_PROVIDER=smtp`. |
| `STORAGE_ENDPOINT`, `STORAGE_REGION`, `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`, `STORAGE_PUBLIC_URL` | Server | Required only when `STORAGE_PROVIDER=s3` or `r2`. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Client + Server | Optional standards-based Web Push notifications. |
| `MIN_MATCH_THRESHOLD` (`55`), `HIGH_CONFIDENCE_THRESHOLD` (`80`), `MAX_ACTIVE_REPORTS_PER_USER` (`10`) | Server | Tunable matching and quota bounds. |

---

## 3. Generating Strong Secrets Locally

```bash
node -e "for (const k of ['AUTH_SECRET','EVIDENCE_ENCRYPTION_KEY','OTP_HMAC_SECRET','CRON_SECRET']) console.log(k + '=' + require('crypto').randomBytes(32).toString('hex'))"
```

---

## 4. Consequences of Rotating Existing Secrets

Never rotate production secrets casually without understanding their side effects:

| Secret | Impact of Rotation | Safe Migration Steps |
| --- | --- | --- |
| `AUTH_SECRET` | Immediately invalidates **all** active student and administrator session cookies; everyone must sign in again. | Safe during planned maintenance or emergency incident response; no DB data loss. |
| `OTP_HMAC_SECRET` | Invalidates any currently unexpired 6-digit email OTP codes (10-minute lifetime). | Low impact; students can click **Resend Verification Code** immediately after rotation. |
| `CRON_SECRET` | Rejects scheduled cron invocations until Vercel syncs the updated variable. | Update in Vercel Production Environment Variables and redeploy. |
| `EVIDENCE_ENCRYPTION_KEY` | **BREAKING if rotated without data migration:** Existing encrypted `PrivateEvidence` and `User.mfaSecret` rows cannot be decrypted with a different key. | Never rotate casually. If compromised, write and test a re-encryption script (decrypt with old key, re-encrypt with new key in a transaction) on a staging copy before rotating production. |

---

## 5. Local, Preview & Production Separation

- **Local Development (`.env.local`):** Loaded automatically by Next.js and all standalone CLI scripts (`scripts/load-env.ts`). May use local PostgreSQL, `EMAIL_PROVIDER=test`, `STORAGE_PROVIDER=local`.
- **Vercel Preview:** Use a separate disposable staging database and separate secrets so PR previews never touch live student data.
- **Vercel Production:** Dedicated production database, real `EMAIL_PROVIDER=resend`, real `STORAGE_PROVIDER=supabase`, `APP_URL=https://lostlink.cv`, and `AUTH_SANDBOX_MODE=false`.
- **Build vs. Runtime Validation:** `src/lib/config/env.ts` skips runtime secret throws during `NEXT_PHASE=phase-production-build` so static routes compile cleanly, while failing closed at runtime if required secrets or providers are missing.
