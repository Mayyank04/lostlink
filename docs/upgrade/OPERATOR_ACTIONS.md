# LostLink 3.0 — Operator Actions & External Runbook

This runbook lists every required manual action that cannot be executed from this workspace because production database credentials, Vercel project settings, DNS registrar access (`hola.cv`), Resend API keys, or IILM University approvals live externally.

---

## 1. Apply Production Supabase Migrations, RLS & IILM Setup (CRITICAL — Fixes Live `503 schema_not_migrated`)

Live read-only diagnostics (`2026-12-26`) confirmed:
- `GET https://www.lostlink.cv/api/health` → `200` (`database: connected`, `20ms` latency) — Supabase connection credentials in Vercel are working.
- `GET https://www.lostlink.cv/api/config/public` → `503` (`status: "schema_not_migrated"`) — Prisma migrations and IILM initialization have not yet been applied to production Supabase.

Run from a trusted terminal with your **production** `DATABASE_URL` (pooler `:6543`, `pgbouncer=true&sslmode=require`) and `DIRECT_URL` (direct `:5432`, `sslmode=require`) exported:

```bash
# 1. Read-only connectivity, pooling topology, RLS & production env check
npm run doctor -- --prod

# 2. Take a non-destructive backup before applying migrations (requires DIRECT_URL on port 5432)
npm run db:backup

# 3. Apply all 6 forward Prisma migrations safely (includes automatic 35-table RLS lockdown & Phase 06/07 additive columns; NEVER use db push or reset)
npm run db:migrate:deploy
npm run db:migrate:status

# 4. (Optional defense-in-depth) Re-run standalone Supabase RLS SQL
psql "$DIRECT_URL" -f prisma/supabase-rls.sql

# 5. Idempotently initialize IILM University, Greater Noida + platform settings
DEFAULT_INSTITUTION_SLUG=iilm-greater-noida \
ENABLE_MULTI_UNIVERSITY=false \
npm run db:repair-iilm

# 6. Bootstrap your first Platform Administrator (interactive masked password)
npm run admin:bootstrap
```

Immediately after `admin:bootstrap`, sign in at `https://www.lostlink.cv/platform-admin/login` (or `https://lostlink.cv/platform-admin/login` once canonical domain is aligned below), visit `/profile`, and enroll TOTP Two-Factor Authentication + save your 8 recovery codes.

---

## 2. Align Canonical Custom Domain (`lostlink.cv` vs `www.lostlink.cv` — Resolves `B-8`)

Live diagnostics (`2026-12-26`) confirmed:
- `lostlink.cv` (`A 216.198.79.1`) currently returns `HTTP/2 308` → `https://www.lostlink.cv/`.
- `https://www.lostlink.cv/robots.txt` currently advertises `Sitemap: https://lostlink.cv/sitemap.xml` (because `APP_URL` / `NEXT_PUBLIC_APP_URL` is `https://lostlink.cv`).

Choose **one** consistent canonical origin in **Vercel Project Settings → Domains & Environment Variables**:
- **Option A (Recommended — Apex Canonical `https://lostlink.cv`):** In Vercel Domains, set `lostlink.cv` as the primary production domain and configure `www.lostlink.cv` to `308`-redirect to `https://lostlink.cv`. Keep `APP_URL=https://lostlink.cv` and `NEXT_PUBLIC_APP_URL=https://lostlink.cv`.
- **Option B (`www` Canonical `https://www.lostlink.cv`):** Keep `www.lostlink.cv` as primary and update `APP_URL=https://www.lostlink.cv` and `NEXT_PUBLIC_APP_URL=https://www.lostlink.cv` in Vercel Production env vars so `robots.txt`, `sitemap.xml`, OAuth callbacks, and email verification links match without redirect hops.

---

## 3. Verify Vercel Production Environment Variables

In **Vercel Project Settings → Environment Variables (Production)**, verify every variable is set with strong random values (never placeholder strings):

| Variable | Recommended Value / Requirement |
| --- | --- |
| `APP_URL` / `NEXT_PUBLIC_APP_URL` | Match chosen canonical origin from Section 2 (`https://lostlink.cv` or `https://www.lostlink.cv`) |
| `DEFAULT_INSTITUTION_SLUG` | `iilm-greater-noida` |
| `ENABLE_MULTI_UNIVERSITY` / `NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY` | `false` |
| `DATABASE_URL` | Supabase pooled URL (`:6543`, `pgbouncer=true&sslmode=require`) |
| `DIRECT_URL` | Supabase direct URL (`:5432`, `sslmode=require`) |
| `AUTH_SECRET` | 32+ random bytes |
| `OTP_HMAC_SECRET` | 32+ random bytes (distinct from `AUTH_SECRET`) |
| `EVIDENCE_ENCRYPTION_KEY` | 64-char hex / 32+ random bytes (do NOT rotate without re-encrypting stored evidence) |
| `CRON_SECRET` | 32+ random bytes for `/api/cron/maintenance` |
| `REQUIRE_ADMIN_MFA` | `true` (implemented in Phase 02 `final/02-auth-institutional-verification` — **enroll TOTP MFA on `/profile` BEFORE setting `true`** so admin API routes do not reject your bootstrap session) |
| `AUTH_SANDBOX_MODE` / `NEXT_PUBLIC_AUTH_SANDBOX_MODE` / `NEXT_PUBLIC_DEMO_MODE` | `false` |
| `EMAIL_PROVIDER` | `resend` |
| `RESEND_API_KEY` | Live Resend sending API key |
| `EMAIL_FROM` | `LostLink <noreply@mail.lostlink.cv>` |
| `STORAGE_PROVIDER` | `supabase` |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Server-only Supabase project URL & service role key |
| `STORAGE_BUCKET_NAME` / `STORAGE_PRIVATE_BUCKET_NAME` | `lostlink-media` / `lostlink-private-evidence` |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` & `TURNSTILE_SECRET_KEY` | Set **both** together or **neither** (partial config fails closed) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | **Optional** — generate a P-256 VAPID keypair (`mailto:support@lostlink.cv`) to activate RFC 8291/8292 browser push alerts; leave unset if using in-app + Resend email alerts only |

---

## 4. Configure Resend Sending Subdomain DNS (`mail.lostlink.cv` at `hola.cv`)

Live `dig` (`2026-12-26`) confirmed **zero** SPF, DKIM, or DMARC DNS records exist on `lostlink.cv` or `mail.lostlink.cv`.
1. Add sending subdomain `mail.lostlink.cv` in your Resend dashboard.
2. Add ONLY the exact SPF (`TXT`/`MX`), DKIM (`TXT`), and DMARC (`TXT _dmarc.mail.lostlink.cv`) records displayed by Resend in your `hola.cv` DNS panel — **do not overwrite** existing `A` (`216.198.79.1`) or `www` `CNAME` records.
3. Confirm Resend shows `mail.lostlink.cv` as **Verified**.
4. Send a real registration/login OTP to an authorized test mailbox (`EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM="LostLink <noreply@mail.lostlink.cv>"`), complete OTP entry + expiry/resend verification, and confirm zero OTP plaintext appears in Vercel logs.

---

## 5. Institutional Approval & Campus Setup (IILM University, Greater Noida)

Before opening access to real students:
1. Obtain written launch authorization from IILM University leadership / student affairs.
2. Confirm official student email domain(s) with IILM IT (`iilm.edu` remains unconfirmed until authorized) and mark approved domain(s) `VERIFIED` via `/platform-admin`.
3. Have an authorized IILM administrator configure real approved campus handover desk locations (do not publish unverified building or room names).

---

## 6. Optional Git History Scrub for Previously Committed `public/uploads` Test Assets

Phase 05 (`final/05-student-marketplace-experience`) removed all 14 legacy student-upload JPEG files from `public/items/2026-11-01/` and `public/uploads/2026-11-01/` via authorized `git rm` so future builds and deployments bundle zero public upload assets. Because rewriting protected `main` history is prohibited without explicit owner authorization, if any of those historical `2026-11-01` JPEGs contained real student media, run `git filter-repo --invert-paths --path public/uploads --path public/items` from an authorized maintainer workstation during a planned maintenance window.

---

## 7. Optional Local GitHub CLI Installation (for Automated PR Creation)

`gh` is not installed on this workstation. To allow automated PR creation and CI status inspection in future phases:

```bash
brew install gh
gh auth login
```
