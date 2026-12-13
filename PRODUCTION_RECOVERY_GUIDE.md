# LostLink — Production Recovery Guide (`lostlink-virid.vercel.app` & `lostlink.cv`)

This playbook walks step-by-step through recovering the live LostLink production deployment from the confirmed issues diagnosed on 2026-12-13:
1. `https://lostlink.cv` failing with an infinite `308` redirect loop.
2. Live `/api/colleges` returning `500` and `/api/config/public` returning `defaultInstitution: null` (leaving the `/register` submit button disabled and the footer displaying `"Select Institution"`).
3. Missing or unverified administrator accounts and stale CLI documentation.
4. Unconfigured `mail.lostlink.cv` Resend DNS records.

> **Safety Rule:** Never run `prisma migrate reset`, `prisma db push --force-reset`, or `prisma/seed.ts` against production. Every command below is forward-only and preserves existing student and custody records.

---

## Step 1: Back Up Your Existing Production Database (Before Running Any Migration)

From your local workstation with `DIRECT_URL` set to your Supabase **Direct** PostgreSQL URI (port `5432`):

```bash
export DIRECT_URL="postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres?sslmode=require"
pg_dump "$DIRECT_URL" --format=custom --no-owner --no-acl -f "lostlink-pre-recovery-$(date +%F).dump"
```

Store the backup outside the Git repository (never commit `.dump` files).

---

## Step 2: Check Your Supabase Project Status & Connection Strings

1. Open [Supabase Dashboard](https://supabase.com/dashboard) and select your LostLink project.
2. If the free-tier project is **Paused**, click **Restore project** and wait until status is **Active**.
3. Open **Connect** (or **Project Settings -> Database**) and collect:
   - **`DATABASE_URL`** — Transaction Pooler URI (port **`6543`**) with `?pgbouncer=true&connection_limit=1&sslmode=require`. *(LostLink's `src/lib/db.ts` also auto-appends `pgbouncer=true` on `:6543` URIs as a safety net against PostgreSQL `42P05` prepared-statement errors.)*
   - **`DIRECT_URL`** — Direct connection URI (port **`5432`**) with `?sslmode=require` (used by Prisma CLI migrations).

---

## Step 3: Verify Production Environment Variables in Vercel

Open **Vercel Dashboard -> Project Settings -> Environment Variables** (**Production** scope) and confirm every required variable below is present and free of typos or placeholders:

```bash
# Canonical production URLs
APP_URL="https://lostlink.cv"
NEXT_PUBLIC_APP_URL="https://lostlink.cv"

# Single-university launch mode (IILM University, Greater Noida)
DEFAULT_INSTITUTION_SLUG="iilm-greater-noida"
ENABLE_MULTI_UNIVERSITY="false"
NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY="false"

# Database (Supabase PostgreSQL)
DATABASE_URL="postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1&sslmode=require"
DIRECT_URL="postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres?sslmode=require"

# Strong 64-hex-char cryptographic secrets (generate locally with crypto.randomBytes(32))
AUTH_SECRET="<64-hex-char-secret>"
EVIDENCE_ENCRYPTION_KEY="<64-hex-char-secret>"
OTP_HMAC_SECRET="<64-hex-char-secret>"
CRON_SECRET="<64-hex-char-secret>"

# Production Email (Resend over verified mail.lostlink.cv)
EMAIL_PROVIDER="resend"
RESEND_API_KEY="re_..."
EMAIL_FROM="LostLink <no-reply@mail.lostlink.cv>"

# Production Object Storage (Supabase Storage)
STORAGE_PROVIDER="supabase"
SUPABASE_URL="https://<project-ref>.supabase.co"
SUPABASE_SERVICE_ROLE_KEY="<service-role-key>"   # NEVER prefix with NEXT_PUBLIC_
STORAGE_BUCKET_NAME="lostlink-public"
STORAGE_PRIVATE_BUCKET_NAME="lostlink-private"

# Turnstile Bot Protection (set BOTH keys together, or leave BOTH unset — never set only one!)
NEXT_PUBLIC_TURNSTILE_SITE_KEY=""
TURNSTILE_SECRET_KEY=""

# Strictly disabled in all public deployments
AUTH_SANDBOX_MODE="false"
NEXT_PUBLIC_AUTH_SANDBOX_MODE="false"
NEXT_PUBLIC_DEMO_MODE="false"
```

---

## Step 4: Apply Migrations, RLS Policies, and Safe IILM Initialization

On your local machine (with the same `DATABASE_URL` and `DIRECT_URL` exported in your shell or placed temporarily in `.env.local` — never committed):

```bash
# 1. Install exact lockfile dependencies
npm ci

# 2. Apply all forward Prisma migrations safely (preserves existing data)
npm run db:migrate:deploy
npm run db:migrate:status

# 3. Initialize IILM University, Greater Noida (idempotent; reconciles slug aliases safely)
npm run db:repair-iilm
```

> **Authorizing Institutional Email Domains:** By default, `npm run db:repair-iilm` marks `iilm.edu` as `PENDING_VERIFICATION` until confirmed with IILM University IT. Once you have official confirmation of the institutional student domain(s), approve them inside `/platform-admin` or run:
> ```bash
> APPROVE_IILM_DOMAINS=true npm run db:repair-iilm
> ```

4. In **Supabase Dashboard -> SQL Editor**, run the contents of [`prisma/supabase-rls.sql`](./prisma/supabase-rls.sql) to enforce deny-by-default Row-Level Security across all 33 tables.
5. In **Supabase Dashboard -> Storage**, verify both buckets (`lostlink-public` and `lostlink-private`, keeping `lostlink-private` Private) exist.

---

## Step 5: Provision Your Platform & University Administrators

Use the protected interactive CLI commands (passwords are masked in raw TTY mode and never printed to logs):

```bash
# 1. Create or promote your Platform Administrator
npm run admin:bootstrap -- --email your-admin@example.com --create --name "Primary Platform Admin"

# 2. Optional: Provision your initial IILM University Administrator directly via CLI
npm run admin:college -- --email coordinator@iilm.edu --college iilm-greater-noida --create --name "IILM Campus Coordinator"
```

See [`ADMIN_SETUP_GUIDE.md`](./ADMIN_SETUP_GUIDE.md) for password recovery, session revocation, email invitations, and mandatory TOTP MFA enrollment.

---

## Step 6: Run the Read-Only Production Doctor

Verify that database connectivity, migrations, IILM institution configuration, approved domains, and administrator accounts are all healthy:

```bash
npm run doctor
```

Fix every `[FAIL]` line before promoting to students. `npm run doctor` is strictly read-only and never prints secrets, passwords, or student PII.

---

## Step 7: Push Code to GitHub & Redeploy Vercel

```bash
git status
git push origin main
```

Wait for Vercel to complete the Production deployment (using `npm ci` and `npm run build`). Because the colliding `www.lostlink.cv` redirect has been removed from `next.config.js`, redeploying immediately breaks the `308` redirect loop.

---

## Step 8: Configure Canonical Domain Routing & Email DNS

1. Follow [`DOMAIN_REPAIR_GUIDE.md`](./DOMAIN_REPAIR_GUIDE.md) to:
   - Set **`lostlink.cv`** as the **Primary** domain in **Vercel -> Project Settings -> Domains**, and configure **`www.lostlink.cv`** to redirect (`308`) to `https://lostlink.cv`.
   - Add Resend's exact SPF, DKIM, and DMARC records for `mail.lostlink.cv` at your DNS provider (`hola.cv`) without modifying existing `A` / `CNAME` records.
   - Verify `lostlink.cv` in Google Search Console and submit `https://lostlink.cv/sitemap.xml`.

---

## Step 9: Post-Recovery Verification Checklist

Run these read-only checks after Vercel finishes deploying:

```bash
# 1. Canonical domain responds 200 (no redirect loop)
curl -I https://lostlink.cv/
curl -I https://www.lostlink.cv/         # Expect 308 -> https://lostlink.cv/

# 2. Readiness and public config endpoints confirm IILM is active
curl -s https://lostlink.cv/api/health/ready
curl -s https://lostlink.cv/api/config/public

# 3. Search & PWA endpoints return 200
curl -I https://lostlink.cv/robots.txt
curl -I https://lostlink.cv/sitemap.xml
curl -I https://lostlink.cv/manifest.webmanifest
```

Then manually test in a private browser window on both desktop and mobile:
1. Open `https://lostlink.cv/` -> confirm Footer shows **IILM University, Greater Noida, India.** (never `"Select Institution"`).
2. Open `https://lostlink.cv/register` -> confirm **IILM University, Greater Noida** loads cleanly and submitting a test registration sends a real verification OTP via Resend.
3. Sign in at `https://lostlink.cv/platform-admin/login` and `https://lostlink.cv/college-admin/login`, and enable **Two-Factor Authentication (TOTP MFA)** under `/profile`.
4. If you previously visited an older build on your phone/desktop, reload once so the updated `lostlink-static-v2` Service Worker clears stale caches automatically.
