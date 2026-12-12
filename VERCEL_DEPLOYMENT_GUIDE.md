# LostLink — Free-Tier Vercel Production Deployment Guide

This guide walks through deploying LostLink as a public, multi-college, serverless web application on **Vercel**, backed by **Neon PostgreSQL**, **Supabase Storage**, and **Resend** transactional email. No Docker host, Kubernetes cluster, Redis server, or always-on background worker is required.

> **Important licensing note before you start**: Vercel's free **Hobby** plan is restricted by Vercel's Fair Use Guidelines to personal, non-commercial projects and academic prototypes. An individual student or faculty pilot qualifies on Hobby, while official university-operated campus production deployments should move to **Vercel Pro** (or apply for Vercel's educational/non-profit sponsorship). See [FREE_TIER_LIMITATIONS.md](./FREE_TIER_LIMITATIONS.md) for verified provider terms and quota caps.

---

## Architecture Overview

| Layer | Provider | Role |
| --- | --- | --- |
| Web App & API Functions | **Vercel** (Next.js 15.5, Node.js 24.x) | Server Components, App Router API routes, Edge Middleware, daily cron (`/api/cron/maintenance`) |
| Relational Database | **Neon PostgreSQL** (PostgreSQL 16+) | Pooled runtime queries (`DATABASE_URL`), direct migrations (`DIRECT_URL`), atomic rate limiting, messaging, notifications |
| File & Evidence Storage | **Supabase Storage** (or optional S3 / Cloudflare R2) | Separate public bucket (`lostlink-media`) for item photos and private bucket (`lostlink-private-evidence`) for ownership proof |
| Transactional Email | **Resend** (or optional institutional SMTP) | Registration OTPs, login OTPs, password resets, college admin invitations, institution application decisions |

---

## Step 1: Create a Managed PostgreSQL Database (Neon)

1. Sign up or sign in at [https://neon.tech](https://neon.tech).
2. Click **New Project**:
   - **Project name**: `lostlink-prod`
   - **PostgreSQL version**: `16` (or `17`)
   - **Region**: Choose the region closest to your primary student campus (for Indian campuses such as Greater Noida / NCR, choose **AWS Asia Pacific (Singapore) `ap-southeast-1`** or Mumbai if available on your plan).
3. Create a second project or separate Neon branch (`preview`) for Vercel Preview deployments so staging/PR previews never touch production student data.

## Step 2: Obtain Pooled and Direct Connection Strings

1. In your Neon project dashboard, open **Connection Details**.
2. Copy the **Pooled connection** string (hostname contains `-pooler`, e.g., `ep-xxx-pooler.ap-southeast-1.aws.neon.tech`). Append `&connection_limit=5` if not already set. This is your **`DATABASE_URL`**.
3. Uncheck **Connection pooling** and copy the **Direct connection** string (no `-pooler` suffix). This is your **`DIRECT_URL`** (used exclusively by `prisma migrate deploy` and schema DDL operations).

Example format (replace credentials with your real values):

```env
DATABASE_URL="postgresql://neondb_owner:PASSWORD@ep-example-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&connection_limit=5"
DIRECT_URL="postgresql://neondb_owner:PASSWORD@ep-example.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"
```

## Step 3: Create Object Storage Buckets (Supabase Storage)

1. Sign up or sign in at [https://supabase.com](https://supabase.com) and create a new project (`lostlink-storage`) in the region closest to your campus.
2. Open **Storage** in the left navigation and create **two separate buckets**:
   - Bucket 1: `lostlink-media` — enable **Public bucket** (used strictly for public lost/found item photographs).
   - Bucket 2: `lostlink-private-evidence` — leave **Public bucket OFF (Private)** (used strictly for ownership proof receipts, serial-number photos, and private claim attachments).
3. Under **Project Settings -> API**, copy:
   - **Project URL** -> `SUPABASE_URL` (e.g. `https://<project-ref>.supabase.co`)
   - **service_role secret** -> `SUPABASE_SERVICE_ROLE_KEY` (server-side only; **never** expose with `NEXT_PUBLIC_`).

## Step 4: Configure Storage Bucket Limits and Policies

1. In Supabase **Storage -> Configuration** for both buckets:
   - Set **File size limit** to `5 MB` (`5242880` bytes).
   - Set **Allowed MIME types** to `image/jpeg, image/png, image/webp`.
2. In **Storage -> Policies**:
   - On `lostlink-media`: allow public `SELECT` (read) only; do **not** allow anonymous `INSERT`, `UPDATE`, or `DELETE`. All uploads go through short-lived server-authorized signed upload URLs issued by `/api/uploads/presign`.
   - On `lostlink-private-evidence`: allow **zero** public or anonymous policies. Access is exclusively mediated by the server using `SUPABASE_SERVICE_ROLE_KEY` after verifying session ownership, claim participation, or verified college admin authority inside `/api/uploads/private`.

*(Optional alternative: if you prefer Cloudflare R2 or AWS S3, set `STORAGE_PROVIDER=r2` or `s3` and configure `STORAGE_ENDPOINT`, `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY`, `STORAGE_BUCKET_NAME`, `STORAGE_PRIVATE_BUCKET_NAME`, and `STORAGE_PUBLIC_URL` as documented in `.env.example`.)*

## Step 5: Create a Transactional Email Account (Resend)

1. Sign up at [https://resend.com](https://resend.com).
2. Create an API key with **Sending access** under **API Keys -> Create API Key** -> save as `RESEND_API_KEY`.

*(Optional alternative: if your university IT office provides an SMTP relay, set `EMAIL_PROVIDER=smtp` along with `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, and `SMTP_SECURE=true`.)*

## Step 6: Verify Your Sender Domain

1. On Resend's free tier, sending from `onboarding@resend.dev` is restricted to your own account email address and **cannot deliver OTPs to students**.
2. To send real OTP verification codes, password reset emails, and admin invitations to students:
   - Go to **Resend -> Domains -> Add Domain** (e.g., `mail.yourlostlinkdomain.org` or an institutional subdomain approved by college IT).
   - Add the **SPF**, **DKIM**, and **DMARC** DNS records provided by Resend in your DNS registrar (Cloudflare, Namecheap, institutional DNS, etc.).
   - Wait for status **Verified**.
   - Set `EMAIL_FROM="LostLink <noreply@mail.yourlostlinkdomain.org>"`.

## Step 7: Generate Cryptographically Strong Application Secrets

Run the following command locally four times to generate four distinct 256-bit (64-hex-character) secrets:

```bash
openssl rand -hex 32   # -> AUTH_SECRET
openssl rand -hex 32   # -> EVIDENCE_ENCRYPTION_KEY
openssl rand -hex 32   # -> OTP_HMAC_SECRET
openssl rand -hex 32   # -> CRON_SECRET
```

Never reuse the same value across secrets, and never commit any secret to Git.

## Step 8: Configure Local Release Environment (One-Time Setup Machine)

On your local machine (for running migrations, safe initialization, and platform admin bootstrap), create an untracked `.env.production.local` (never committed; excluded by `.gitignore`) or export variables in your current terminal session:

```bash
export DATABASE_URL="postgresql://..."
export DIRECT_URL="postgresql://..."
export AUTH_SECRET="<64-hex>"
export EVIDENCE_ENCRYPTION_KEY="<64-hex>"
export OTP_HMAC_SECRET="<64-hex>"
export CRON_SECRET="<64-hex>"
export EMAIL_PROVIDER="resend"
export RESEND_API_KEY="re_..."
export EMAIL_FROM="LostLink <noreply@mail.yourlostlinkdomain.org>"
export STORAGE_PROVIDER="supabase"
export SUPABASE_URL="https://<project-ref>.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="<service-role-key>"
export STORAGE_BUCKET_NAME="lostlink-media"
export STORAGE_PRIVATE_BUCKET_NAME="lostlink-private-evidence"
export APP_URL="https://<your-project>.vercel.app"
```

## Step 9: Apply Production Database Migrations

Run the controlled forward-only Prisma migration step against your production Neon database (uses `DIRECT_URL` automatically):

```bash
npm ci
npx prisma generate
npx prisma migrate deploy
npx prisma migrate status
```

Confirm the output reads: `Database schema is up to date!`

> **Never** run `prisma db push`, `prisma migrate reset`, or `npm run db:seed` against production. `prisma/seed.ts` is explicitly guarded to abort when `NODE_ENV=production` or when `DATABASE_URL` points to a non-local host.

## Step 10: Run Safe Idempotent Production Initialization

Initialize core platform settings (matching thresholds, registration policy) and optionally seed your first approved institution (e.g., IILM University Greater Noida) without creating fake students, fake items, or default passwords:

```bash
# Optional: initialize settings AND bootstrap your first approved institution
INIT_FIRST_COLLEGE_NAME="IILM University" \
INIT_FIRST_COLLEGE_SLUG="iilm-university" \
INIT_FIRST_COLLEGE_SHORT_NAME="IILM" \
INIT_FIRST_COLLEGE_DOMAINS="iilm.edu" \
INIT_FIRST_COLLEGE_CITY="Greater Noida" \
INIT_FIRST_COLLEGE_STATE="Uttar Pradesh" \
INIT_FIRST_COLLEGE_COUNTRY="India" \
INIT_FIRST_CAMPUS_NAME="Greater Noida Campus" \
INIT_FIRST_CAMPUS_CODE="IILM-GN" \
INIT_FIRST_DESK_LOCATION="Central Security & Lost-Found Desk" \
npm run db:init
```

If you prefer to onboard all colleges strictly through the Platform Admin UI, run `npm run db:init` without the `INIT_FIRST_*` variables — it safely initializes required platform settings only. Re-running `npm run db:init` is fully idempotent.

## Step 11: Bootstrap the First Platform Administrator

Create the initial `PLATFORM_ADMIN` account securely via the interactive/env CLI bootstrap script (there is intentionally **no** public admin signup HTTP endpoint):

```bash
BOOTSTRAP_ADMIN_EMAIL="admin@yourdomain.edu" \
BOOTSTRAP_ADMIN_NAME="Platform Administrator" \
BOOTSTRAP_ADMIN_PASSWORD="<StrongUniquePassword-14+chars>" \
npm run admin:bootstrap
```

Or run `npm run admin:bootstrap` without password env vars to enter credentials interactively with masked terminal input. After bootstrap completes, immediately unset `BOOTSTRAP_ADMIN_PASSWORD` from your shell history/environment.

## Step 12: Push Repository to GitHub

1. Initialize Git (if not already initialized) and verify no secrets are tracked:
   ```bash
   git init
   git status
   ```
   Confirm `.env`, `.env.local`, `.env.production.local`, `.next`, `node_modules`, and `uploads` are ignored.
2. Create a private or public repository on GitHub and push `main`:
   ```bash
   git add .
   git commit -m "Prepare LostLink for serverless Vercel production deployment"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<repo-name>.git
   git push -u origin main
   ```
3. Verify the GitHub Actions workflow `.github/workflows/ci.yml` passes (clean install, Prisma schema validation, forward migrations on Postgres 16, typecheck, lint, Vitest suite, and Next.js build).

## Step 13: Import Repository into Vercel

1. Sign in at [https://vercel.com](https://vercel.com).
2. Click **Add New -> Project** and import your GitHub repository.

## Step 14: Select Correct Framework and Node.js Settings

1. **Framework Preset**: `Next.js` (auto-detected via `vercel.json`).
2. **Root Directory**: `./`
3. **Build Command**: leave default (`npm run build`, which runs `prisma generate && next build`).
4. **Install Command**: leave default (`npm install` / `npm ci`; `postinstall` automatically runs `prisma generate`).
5. **Node.js Version** (Project Settings -> General -> Node.js Version): **`24.x`** (matches `"engines": { "node": "24.x" }` in `package.json`).

## Step 15: Configure Vercel Environment Variables

In **Project Settings -> Environment Variables**, add the following variables to **Production** (and add separate database/storage credentials to **Preview** if using PR previews):

| Variable | Environment | Required | Description |
| --- | --- | --- | --- |
| `DATABASE_URL` | Production, Preview | Yes | Neon pooled PostgreSQL URL (`-pooler`, `?sslmode=require&connection_limit=5`) |
| `DIRECT_URL` | Production, Preview | Yes | Neon direct PostgreSQL URL (for migrations) |
| `APP_URL` | Production | Yes | Canonical HTTPS origin (e.g., `https://lostlink.vercel.app` or your custom domain) |
| `AUTH_SECRET` | Production, Preview | Yes | 64-hex random secret (JWT signing) |
| `EVIDENCE_ENCRYPTION_KEY` | Production, Preview | Yes | 64-hex random secret (AES-256-GCM evidence encryption) |
| `OTP_HMAC_SECRET` | Production, Preview | Yes | 64-hex random secret (keyed HMAC-SHA256 OTP verifiers) |
| `CRON_SECRET` | Production | Yes | 64-hex random secret (authenticates Vercel daily maintenance cron) |
| `EMAIL_PROVIDER` | Production, Preview | Yes | `resend` (or `smtp`) |
| `RESEND_API_KEY` | Production, Preview | Yes (if Resend) | Resend sending API key |
| `EMAIL_FROM` | Production, Preview | Yes | Verified sender identity (e.g., `LostLink <noreply@mail.yourdomain.org>`) |
| `STORAGE_PROVIDER` | Production, Preview | Yes | `supabase` (or `r2` / `s3`) |
| `SUPABASE_URL` | Production, Preview | Yes (if Supabase) | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Production, Preview | Yes (if Supabase) | Supabase service role key (server-side only) |
| `STORAGE_BUCKET_NAME` | Production, Preview | Yes | `lostlink-media` |
| `STORAGE_PRIVATE_BUCKET_NAME` | Production, Preview | Yes | `lostlink-private-evidence` |
| `SESSION_EXPIRY_DAYS` | Production, Preview | Optional | Default `7` |
| `MIN_MATCH_THRESHOLD` | Production, Preview | Optional | Default `55` |
| `HIGH_CONFIDENCE_THRESHOLD` | Production, Preview | Optional | Default `80` |
| `AUTH_SANDBOX_MODE` | Production, Preview | Must be `false` | Always forcibly ignored in production/preview |
| `NEXT_PUBLIC_AUTH_SANDBOX_MODE` | Production, Preview | Must be `false` | Always disabled publicly |
| `NEXT_PUBLIC_DEMO_MODE` | Production, Preview | Must be `false` | Always disabled publicly |

> Never put secrets in any `NEXT_PUBLIC_*` variable.

## Step 16: Deploy the Application

1. Click **Deploy** in Vercel.
2. Monitor the build logs to verify:
   - `prisma generate` succeeds.
   - `next build` completes with zero TypeScript or ESLint errors.
   - `vercel.json` registers the daily cron job (`0 3 * * *` -> `/api/cron/maintenance`).
3. Once deployed, copy the assigned public HTTPS URL (e.g., `https://your-project.vercel.app`), set `APP_URL` to that exact URL (or your custom domain), and trigger one redeploy so email links and canonical metadata match the exact live origin.

## Step 17: Configure Public Deployment Access

1. In Vercel **Project Settings -> Deployment Protection**:
   - Ensure **Vercel Authentication** is **disabled** for **Production Deployments** so students on phones and laptops can open the public URL directly without a Vercel login wall.
   - You may optionally leave Deployment Protection enabled for **Preview Deployments** to keep staging private.

## Step 18: Verify Production Health

Open or curl the three safe health endpoints against your public Vercel URL:

```bash
curl -sS https://<your-domain>/api/health
curl -sS https://<your-domain>/api/health/live
curl -sS https://<your-domain>/api/health/ready
```

All three must return HTTP `200` with JSON status (`ok` / `ready`) and **zero** exposed connection strings or secrets.

Also confirm the landing page (`/`), `/robots.txt`, and `/sitemap.xml` return HTTP `200`, and `/dashboard` redirects unauthenticated browsers (`307`) to `/login`.

## Step 19: Test Registration & Email Delivery from an External Device

1. Open your public Vercel URL on a mobile phone (over cellular data, separate from your desktop).
2. Navigate to **Register** (`/register`), enter a real institutional email belonging to your approved college, and click **Send Verification Code**.
3. Verify the 6-digit OTP email arrives from your verified `EMAIL_FROM` address.
4. Complete OTP verification, student academic onboarding, and confirm you land on `/campus/<slug>/dashboard`.
5. Submit a test lost item with a real photo from your phone camera, confirm the image persists across a hard refresh (stored in Supabase Storage, not local disk), and archive/delete the test item afterward.

## Step 20: Onboard the First College (If Not Seeded via `db:init`)

1. Sign in at `https://<your-domain>/platform-admin/login` using the Platform Admin credentials bootstrapped in Step 11.
2. Open **Add Institution**, enter the college name (e.g., `IILM University`), slug (`iilm-university`), verified institutional email domains (`iilm.edu`), city/state/country, initial campus, and central security desk location.
3. Click **Approve & Verify Domain** on the institution record so its status transitions to `ACTIVE` and domain verification status transitions to `VERIFIED`.
4. Send a **College Administrator Invitation** to the designated campus coordinator's institutional email. They receive a real single-use invitation link (`/auth/accept-invite?token=...`) to set their password and enter `/college-admin`.

## Step 21: Onboard Additional Colleges

1. Representatives from other universities can visit `https://<your-domain>/colleges` and click **Request College** to submit an institutional application.
2. Platform Administrators review pending applications under **Platform Admin -> College Applications**, verify institutional identity and email domain ownership, and click **Approve**.
3. Approving an application atomically provisions the college, its primary campus, its verified `CollegeEmailDomain` entries, and dispatches an administrator invitation email.
4. For colleges that do not issue student email addresses, students can select **No institutional email? Request administrator verification** on `/register` with their official Roll Number / Student ID. College Administrators review and approve/reject those memberships under **College Admin -> Students**.

## Step 22: Updating the Application Without Losing Data

Follow this controlled release sequence for every future update:

1. **Take a manual database snapshot/branch** in Neon Console before schema changes (Neon supports instant copy-on-write branches).
2. **Apply forward migrations first** (never destructive `db push`):
   ```bash
   DATABASE_URL="<prod-pooled>" DIRECT_URL="<prod-direct>" npx prisma migrate deploy
   ```
3. **Push code to `main`** on GitHub -> GitHub CI validates tests & build -> Vercel builds and promotes the new serverless deployment atomically.
4. **Verify `/api/health/ready`** after promotion.

## Step 23: Rolling Back a Failed Release

1. **Application code rollback (instant, <10 seconds)**:
   - Open Vercel **Project -> Deployments**, locate the previous healthy Production deployment, open the `...` menu, and click **Instant Rollback**.
2. **Database recovery**:
   - Because Prisma migrations are strictly additive/forward-only, rolling back application code generally works without touching data.
   - If a migration caused data corruption, restore from your pre-release Neon branch or Point-in-Time Restore (PITR) window (note free-tier PITR history limits in [FREE_TIER_LIMITATIONS.md](./FREE_TIER_LIMITATIONS.md)).

## Step 24: Troubleshooting Common Vercel Errors

| Symptom | Root Cause | Resolution |
| --- | --- | --- |
| `PrismaClientInitializationError` or `Can't reach database server` | Missing `?sslmode=require` or Neon project paused/wrong host | Use Neon's `-pooler` URL with `?sslmode=require&connection_limit=5` in `DATABASE_URL` and direct URL in `DIRECT_URL`. |
| `503 Service Unavailable` on login/OTP | `RateLimitBucket` table missing or DB unreachable (fail-closed protection) | Run `npx prisma migrate deploy` against `DIRECT_URL` and confirm `/api/health/ready` returns `200`. |
| `Email delivery unavailable` / `503` on registration | `RESEND_API_KEY` missing, sender domain unverified, or daily 100-email Resend quota exhausted | Verify domain DNS records in Resend, check `EMAIL_FROM` matches verified domain, or switch `EMAIL_PROVIDER=smtp` with institutional relay. |
| Image upload fails with `403` / `500` | `SUPABASE_SERVICE_ROLE_KEY` invalid or buckets `lostlink-media` / `lostlink-private-evidence` not created | Create both buckets in Supabase Storage and confirm exact bucket names in Vercel env vars. |
| `CRITICAL SECURITY CONFIGURATION ERROR` in function logs | `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, or `OTP_HMAC_SECRET` missing, `< 32` chars, or placeholder | Generate fresh 64-hex values via `openssl rand -hex 32` in Vercel Production env vars and redeploy. |
| `argon2` native module error during Vercel build | Wrong Node.js runtime version selected in Vercel Settings | Set Vercel **Node.js Version** to **`24.x`** and confirm `serverExternalPackages: ['@prisma/client', 'argon2', '@aws-sdk/client-s3']` is intact in `next.config.js`. |
| Cron `/api/cron/maintenance` returns `401` | `CRON_SECRET` not set in Vercel Production env vars | Set `CRON_SECRET` (`openssl rand -hex 32`) in Vercel Production env vars and redeploy. |
| Supabase project paused after inactivity | Supabase Free projects pause after 7 days without requests | Daily `/api/cron/maintenance` touches storage/DB health, or manually click **Restore project** in Supabase dashboard. |
