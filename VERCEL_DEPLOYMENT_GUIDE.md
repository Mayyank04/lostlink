# Vercel Production Deployment Guide (`https://lostlink.cv`)

LostLink is architected for 100% serverless execution on **Vercel** with zero mandatory Docker containers, Kubernetes clusters, Redis servers, or continuously running background workers.

---

## 1. Prerequisites & External Accounts

1. **GitHub** repository hosting this codebase.
2. **Vercel** account ([https://vercel.com](https://vercel.com)).
3. **Supabase** free-tier project ([https://supabase.com](https://supabase.com)) for managed PostgreSQL, private/public Object Storage, and optional Realtime broadcast. (Neon PostgreSQL + Cloudflare R2/S3 also work via the retained storage adapter.)
4. **Resend** account ([https://resend.com](https://resend.com)) with verified sending subdomain `mail.lostlink.cv`.
5. **Cloudflare Turnstile** free widget ([https://dash.cloudflare.com](https://dash.cloudflare.com)) for bot protection on auth & contact forms.
6. Custom domain **`lostlink.cv`** DNS access.

> **Vercel Hobby Terms Check:** Vercel's free Hobby plan is restricted to personal, non-commercial use. Before launching an official institutional university service, review Vercel's current Fair Use & Hobby Plan Terms ([https://vercel.com/docs/limits/fair-use-guidelines](https://vercel.com/docs/limits/fair-use-guidelines)). If institutional deployment requires an alternative zero-cost host, see Section 7 below — do not evade provider restrictions.

---

## 2. Database & Storage Setup (Supabase)

1. Provision a Supabase PostgreSQL project (recommended region: `ap-south-1` Mumbai for IILM University Greater Noida).
2. Record:
   - `DATABASE_URL` = Transaction pooler URI (port `6543`, `?pgbouncer=true&connection_limit=1` — `src/lib/db.ts` also auto-appends `pgbouncer=true` on `:6543` pooler URIs as a safety net against PostgreSQL `42P05` prepared-statement errors).
   - `DIRECT_URL` = Direct PostgreSQL connection URI (port `5432`) for migrations.
3. Run controlled forward migrations from your workstation or CI release step (never `prisma db push` in production):
   ```bash
   export DATABASE_URL="postgresql://..."
   export DIRECT_URL="postgresql://..."
   npx prisma migrate deploy
   npx prisma migrate status
   ```
4. Execute [`prisma/supabase-rls.sql`](./prisma/supabase-rls.sql) in Supabase SQL Editor to enable deny-by-default Row-Level Security across all 33 tables.
5. Create buckets `lostlink-public` and `lostlink-private` (keep `lostlink-private` strictly Private).
6. Run safe idempotent initialization, administrator bootstrap, and the read-only doctor check:
   ```bash
   npm run db:repair-iilm
   npm run admin:bootstrap -- --email your-admin@example.com --create
   npm run doctor
   ```
   (See [`ADMIN_SETUP_GUIDE.md`](./ADMIN_SETUP_GUIDE.md) and [`PRODUCTION_RECOVERY_GUIDE.md`](./PRODUCTION_RECOVERY_GUIDE.md) for details.)

---

## 3. Email Domain Setup (`mail.lostlink.cv`)

1. Add `mail.lostlink.cv` in Resend -> **Domains**.
2. Add the exact SPF, DKIM, and DMARC records shown in Resend to your `lostlink.cv` DNS zone (never overwrite unrelated root DNS records).
3. Verify the domain and generate a sending-only `RESEND_API_KEY`.
4. Set `EMAIL_PROVIDER=resend` and `EMAIL_FROM="LostLink <no-reply@mail.lostlink.cv>"`.

---

## 4. Vercel Project & Build Configuration

| Setting | Value |
| --- | --- |
| Framework Preset | Next.js |
| Node.js Version | `24.x` (declared in `package.json`) |
| Install Command | `npm ci` |
| Build Command | `npm run build` (runs `prisma generate && next build`) |
| Output Directory | `.next` (default; **never** use static export) |

`vercel.json` is preconfigured with a single Hobby-compatible daily maintenance cron (`0 3 * * *` -> `/api/cron/maintenance`, secured via `CRON_SECRET`) that cleans expired rate-limit buckets, expired sessions/OTPs, and retries pending matching jobs.

---

## 5. Production Environment Variables

Set these in **Vercel -> Settings -> Environment Variables** (use **separate** database and secrets for Preview vs Production):

| Variable | Scope | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Server | Supabase Transaction Pooler (`:6543`) |
| `DIRECT_URL` | Server | Direct PostgreSQL URI (`:5432`) |
| `AUTH_SECRET` | Server | 64-char random hex (no fallback in prod) |
| `EVIDENCE_ENCRYPTION_KEY` | Server | 64-char random hex (AES-256-GCM key) |
| `OTP_HMAC_SECRET` | Server | 64-char random hex (HMAC-SHA256 OTP key) |
| `CRON_SECRET` | Server | 64-char random hex (authorizes Vercel Cron) |
| `APP_URL` | Server | `https://lostlink.cv` |
| `NEXT_PUBLIC_APP_URL` | Public | `https://lostlink.cv` |
| `DEFAULT_INSTITUTION_SLUG` | Server | `iilm-greater-noida` |
| `ENABLE_MULTI_UNIVERSITY` | Server | `false` for IILM launch |
| `NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY` | Public | `false` for IILM launch |
| `EMAIL_PROVIDER` | Server | `resend` |
| `RESEND_API_KEY` | Server | Resend API key |
| `EMAIL_FROM` | Server | `LostLink <no-reply@mail.lostlink.cv>` |
| `STORAGE_PROVIDER` | Server | `supabase` |
| `SUPABASE_URL` | Server | `https://<project-ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Server | **Server-only — NEVER expose via `NEXT_PUBLIC_`** |
| `STORAGE_BUCKET_NAME` | Server | `lostlink-public` (alias `STORAGE_PUBLIC_BUCKET` also supported) |
| `STORAGE_PRIVATE_BUCKET_NAME` | Server | `lostlink-private` (alias `STORAGE_PRIVATE_BUCKET` also supported) |
| `NEXT_PUBLIC_SUPABASE_URL` | Public | Optional — enables Realtime broadcast messaging |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public | Optional — safe publishable key (RLS denies direct DB access) |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Public | Cloudflare Turnstile site key |
| `TURNSTILE_SECRET_KEY` | Server | Cloudflare Turnstile secret key |
| `AUTH_SANDBOX_MODE` | Server | `false` |
| `NEXT_PUBLIC_AUTH_SANDBOX_MODE` | Public | `false` |
| `NEXT_PUBLIC_DEMO_MODE` | Public | `false` |

---

## 6. Custom Domain (`lostlink.cv` & `www.lostlink.cv`)

1. In **Vercel -> Project Settings -> Domains**, assign **`lostlink.cv`** as the **Primary** production domain (serving the app directly) and configure **`www.lostlink.cv`** to **Redirect to `https://lostlink.cv`** (`308`).
2. Configure the exact `A` and `CNAME` records displayed by Vercel inside your DNS registrar without modifying your `mail.lostlink.cv` Resend records.
3. `next.config.js` intentionally delegates apex/www canonical redirects exclusively to Vercel Domains so application redirects can never collide with Vercel domain settings and trigger an `ERR_TOO_MANY_REDIRECTS` loop. Security headers (including HSTS and `upgrade-insecure-requests` when `APP_URL` is HTTPS) remain enforced in `next.config.js`.
4. See [`DOMAIN_REPAIR_GUIDE.md`](./DOMAIN_REPAIR_GUIDE.md) for DNS verification commands and Google Search Console indexing steps.

---

## 7. Zero-Cost Institutional Hosting Alternatives (If Vercel Hobby Terms Do Not Fit)

Because LostLink is standard Next.js 15 + Prisma + PostgreSQL with zero Vercel-only lock-in:
- **University On-Premise Server / Institutional Cloud VM**: Deploy with the retained `Dockerfile` + `docker-compose.yml` behind Nginx/Caddy HTTPS, pointing to Supabase or university PostgreSQL.
- **Render / Railway / Koyeb / Fly.io** or **Cloudflare Workers (OpenNext)**: Supported with minimal environment/adapter adjustment if official university sponsorship is not using Vercel Pro/Education plans.

---

## 8. Updating Without Data Loss & Rollback

1. **Zero-data-loss updates**: Always apply additive Prisma migrations (`npx prisma migrate deploy`) before promoting new code. Never run `prisma migrate reset` or `prisma db push --force-reset` against production.
2. **Rollback**: Use **Vercel -> Deployments -> Instant Rollback** on the last verified deployment. Forward-only migrations ensure older builds keep operating cleanly without dropping student data.

---

## 9. Common Vercel Troubleshooting

| Symptom | Cause & Fix |
| --- | --- |
| `ERR_TOO_MANY_REDIRECTS` on `https://lostlink.cv` | Vercel Domains is redirecting apex to `www` while an older build redirected `www` back to apex. Deploy the latest commit (conflicting `next.config.js` redirect removed) and set `lostlink.cv` as Primary in Vercel Domains (`www.lostlink.cv` -> redirect to `lostlink.cv`). See [`DOMAIN_REPAIR_GUIDE.md`](./DOMAIN_REPAIR_GUIDE.md). |
| `/register` shows "University configuration not initialized" or "Database unavailable" | Check `GET /api/config/public` and `GET /api/health/ready`, then run `npm run db:migrate:deploy`, `npm run db:repair-iilm`, and `npm run doctor`. See [`PRODUCTION_RECOVERY_GUIDE.md`](./PRODUCTION_RECOVERY_GUIDE.md). |
| `503 Service Unavailable` on login/OTP | Missing `AUTH_SECRET`/`OTP_HMAC_SECRET`, half-configured Turnstile keys, or unreachable `DATABASE_URL`. Verify Vercel env vars and Supabase pooler URI (`pgbouncer=true`). |
| `PrismaClientInitializationError` or `42P05 prepared statement` | `prisma generate` skipped, wrong `DATABASE_URL` SSL mode, or missing `pgbouncer=true` on port `6543`. Ensure `npm run build` runs `prisma generate && next build`, `DATABASE_URL` includes `sslmode=require&pgbouncer=true`, and migrations were applied via `DIRECT_URL`. |
| Session cookie not saved on login | `APP_URL` mismatch or accessing over non-HTTPS. Verify `https://lostlink.cv` and `APP_URL=https://lostlink.cv`. Cookies created on `lostlink-virid.vercel.app` do not transfer to `lostlink.cv` — sign in again on the canonical domain. |
| Upload fails with `500` or `403` | `SUPABASE_SERVICE_ROLE_KEY` missing or storage bucket names (`STORAGE_BUCKET_NAME` / `STORAGE_PRIVATE_BUCKET_NAME`) not created. |
| Email verification fails | `mail.lostlink.cv` not verified in Resend or `EMAIL_FROM` domain does not match verified domain. Pending accounts are preserved and can request a fresh code once Resend is ready. |
