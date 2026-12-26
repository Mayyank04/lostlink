# LostLink 3.0 — Operator Actions & External Runbook

This document lists every required manual action that cannot be executed automatically because credentials, DNS registrars, production databases, or university approvals live outside this workspace.

---

## 1. Apply Production Supabase Migrations, RLS & IILM Setup (CRITICAL — Fixes Live `503 schema_not_migrated`)

Live `https://lostlink-virid.vercel.app/api/config/public` currently returns HTTP `503` (`schema_not_migrated`) because Prisma migrations have not been applied to the production Supabase PostgreSQL database.

Run from a trusted terminal with your **production** `DATABASE_URL` (pooler `:6543` with `pgbouncer=true`) and `DIRECT_URL` (direct `:5432`) exported:

```bash
# 1. Verify environment & DB connectivity (read-only)
npm run doctor -- --json

# 2. Apply all forward Prisma migrations safely (NEVER use prisma db push or migrate reset)
npm run db:migrate:deploy

# 3. Lock down public PostgREST exposure via Row-Level Security
psql "$DIRECT_URL" -f prisma/supabase-rls.sql

# 4. Idempotently initialize IILM University, Greater Noida + platform settings
DEFAULT_INSTITUTION_SLUG=iilm-greater-noida \
ENABLE_MULTI_UNIVERSITY=false \
npm run db:repair-iilm

# 5. Bootstrap your first Platform Administrator (interactive masked password)
npm run admin:bootstrap
```

### Mandatory Next Step Immediately After `admin:bootstrap` (Phase 03 Admin MFA Policy)
In production (`NODE_ENV=production`), `PLATFORM_ADMIN` and `COLLEGE_ADMIN` API routes enforce active TOTP MFA (`H-4`):
1. Sign in at `https://lostlink.cv/platform-admin/login` with your bootstrapped credentials.
2. Navigate directly to `https://lostlink.cv/profile` (accessible via standard authenticated session).
3. Start Two-Factor Authentication setup, scan the secret into your authenticator app, store the 8 single-use recovery codes in a password manager, and confirm with a 6-digit code.
4. Return to `/platform-admin` — full administrative controls are now unlocked.

---

## 2. Verify Vercel Production Environment Variables

In **Vercel Project Settings → Environment Variables** (scope: **Production**), confirm all required variables are present and use strong random secrets (never placeholder strings):

| Variable | Scope | Notes |
| --- | --- | --- |
| `APP_URL` / `NEXT_PUBLIC_APP_URL` | Production | `https://lostlink.cv` |
| `DEFAULT_INSTITUTION_SLUG` | Production | `iilm-greater-noida` |
| `ENABLE_MULTI_UNIVERSITY` / `NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY` | Production | `false` |
| `DATABASE_URL` | Production | Supabase pooled connection (`:6543`, `pgbouncer=true&sslmode=require`) |
| `DIRECT_URL` | Production | Supabase direct connection (`:5432`, `sslmode=require`) |
| `AUTH_SECRET` | Production | 32+ random bytes (do not rotate casually; invalidates active sessions) |
| `OTP_HMAC_SECRET` | Production | 32+ random bytes (distinct from `AUTH_SECRET`) |
| `EVIDENCE_ENCRYPTION_KEY` | Production | 64-char hex / 32+ random bytes (NEVER regenerate without decrypt/re-encrypt migration) |
| `CRON_SECRET` | Production | 32+ random bytes for `/api/cron/maintenance` |
| `REQUIRE_ADMIN_MFA` | Production | `true` (default in production; enforces `H-4`) |
| `AUTH_SANDBOX_MODE` / `NEXT_PUBLIC_AUTH_SANDBOX_MODE` / `NEXT_PUBLIC_DEMO_MODE` | Production | `false` |
| `EMAIL_PROVIDER` | Production | `resend` |
| `RESEND_API_KEY` | Production | Live Resend sending key |
| `EMAIL_FROM` | Production | `LostLink <noreply@mail.lostlink.cv>` (verified sender domain) |
| `STORAGE_PROVIDER` | Production | `supabase` |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Production | Server-only Supabase credentials |
| `STORAGE_BUCKET_NAME` / `STORAGE_PRIVATE_BUCKET_NAME` | Production | `lostlink-media` / `lostlink-private-evidence` |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` & `TURNSTILE_SECRET_KEY` | Production | Set **both** together or **neither** (half-configuration fails closed by design) |

---

## 3. Configure Resend Sending Subdomain DNS (`mail.lostlink.cv` at `hola.cv`)

1. Add sending subdomain `mail.lostlink.cv` in your Resend dashboard.
2. Add ONLY the exact SPF (`TXT`/`MX`), DKIM (`TXT`), and DMARC (`TXT` `_dmarc.mail.lostlink.cv`) records displayed by Resend at your `hola.cv` DNS panel — **do not overwrite** existing `A`, `CNAME`, or root domain records for `lostlink.cv`.
3. Confirm Resend marks `mail.lostlink.cv` as **Verified**.
4. Test real OTP email delivery to an authorized test mailbox and confirm no OTP values appear in Vercel runtime logs.

---

## 4. Institutional Approval & Domain Confirmation (IILM University, Greater Noida)

Before onboarding real students:
1. Obtain written authorization from IILM University leadership / student affairs to launch the campus pilot.
2. Confirm official student email domain(s) with IILM IT (`iilm.edu` is currently treated strictly as an unconfirmed candidate). Mark approved domain(s) `VERIFIED` via `/platform-admin` only after confirmation.
3. Have an authorized IILM administrator enter real approved campus handover desk locations (do not use placeholder building/room names).

---

## 5. Optional Local GitHub CLI Setup (for Automated PR Creation)

`gh` is not currently installed on this workstation. If you want automated PR creation in future phases:

```bash
brew install gh
gh auth login
```
