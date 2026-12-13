# LostLink — Vercel Deployment Recovery Guide

This guide restores the live Vercel deployment (`maya-0a99/lostlink`, `prj_YfHoKeGF7m79F4udl0nEMrzAtK0u`) from failed deployment `dpl_8n7AvEKGj5JabEu3piDA2eCNvTg4` to a verified **Ready** state on `https://lostlink.cv`.

---

## 1. Verify Vercel Project Settings

Open **Vercel Dashboard → `lostlink` → Settings → General** and verify:

| Setting | Required Value |
| --- | --- |
| Git Repository | `Mayyank04/lostlink` |
| Production Branch | `main` |
| Root Directory | `.` (empty / default) |
| Framework Preset | `Next.js` |
| Node.js Version | **`24.x`** (change from `26.x` to match `package.json` `engines.node` and GitHub CI) |
| Install Command | Default (`npm ci` / automatic) |
| Build Command | Default (`npm run build`, which runs `prisma generate && next build`) |
| Output Directory | Default (`.next` — **never** static export) |
| Deployment Protection (Production) | Disabled / Public so students can open `https://lostlink.cv` |

---

## 2. Configure Missing Production Environment Variables

Audit (`npx vercel env ls` on 2026-12-13) showed only 6 variables configured on Production (`APP_URL`, `NEXT_PUBLIC_APP_URL`, `DATABASE_URL`, `DATABASE_URL_POOLED`, `POSTGRES_URL`, `PRISMA_DATABASE_URL`).

Follow [`ENVIRONMENT_SETUP_GUIDE.md`](./ENVIRONMENT_SETUP_GUIDE.md) to add all remaining required Production variables in **Vercel → Settings → Environment Variables** (**Production** scope):
- `DIRECT_URL`
- `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`, `CRON_SECRET`
- `DEFAULT_INSTITUTION_SLUG=iilm-greater-noida`
- `ENABLE_MULTI_UNIVERSITY=false`, `NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY=false`
- `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM`
- `STORAGE_PROVIDER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET_NAME`, `STORAGE_PRIVATE_BUCKET_NAME`
- `AUTH_SANDBOX_MODE=false`, `NEXT_PUBLIC_AUTH_SANDBOX_MODE=false`, `NEXT_PUBLIC_DEMO_MODE=false`
- Optional: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY` (both or neither), `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

---

## 3. Migrate & Initialize the Production Database Safely

Live Vercel runtime logs confirmed `The table public.College does not exist in the current database.`

Before applying migrations, confirm your target database and create a backup if any tables exist:
```bash
export DATABASE_URL="postgresql://..."   # Pooled runtime URI (port 6543, ?pgbouncer=true&connection_limit=1&sslmode=require)
export DIRECT_URL="postgresql://..."     # Direct migration URI (port 5432, ?sslmode=require)

# 1. Optional pre-change backup (if database already contains data)
pg_dump "$DIRECT_URL" --format=custom --no-owner --no-acl -f "lostlink-backup-$(date +%F).dump"

# 2. Apply all forward Prisma migrations (non-destructive)
npm run db:migrate:deploy
npm run db:migrate:status

# 3. Apply deny-by-default RLS policies (Supabase SQL Editor)
# Run prisma/supabase-rls.sql in Supabase Dashboard -> SQL Editor

# 4. Initialize IILM University, Greater Noida safely (idempotent)
npm run db:repair-iilm
# After IILM University IT approves student email domain(s):
# APPROVE_IILM_DOMAINS=true npm run db:repair-iilm

# 5. Create your Platform Administrator (and optional IILM University Administrator)
npm run admin:bootstrap -- --email your-admin@example.com --create --name "Primary Platform Admin"
npm run admin:college -- --email coordinator@iilm.edu --college iilm-greater-noida --create --name "IILM Campus Coordinator"

# 6. Verify readiness (read-only; prints zero secrets or student PII)
NODE_ENV=production npm run doctor -- --json
```

---

## 4. Merge & Deploy the Repaired Build

The repair branch `fix/production-recovery-vercel` eliminates the `next/font/google/loader.js:122:78` failure by self-hosting SIL-OFL WOFF2 variable fonts via `next/font/local` and passes `npx vercel build --prod` locally.

1. Merge `fix/production-recovery-vercel` into `main` (via PR or fast-forward merge) and push to GitHub:
   ```bash
   git checkout main
   git merge --no-ff fix/production-recovery-vercel
   git push origin main
   ```
2. Monitor the new Vercel deployment until status reaches **Ready**:
   ```bash
   npx vercel ls lostlink
   ```
   *(If Vercel restores an older corrupted build cache, trigger one clean redeploy with **Redeploy → Uncheck "Use existing Build Cache"**.)*

---

## 5. Post-Deployment Verification (Ordered Safety Rollout)

1. **First verify the Vercel alias URL (`https://lostlink-virid.vercel.app`):**
   ```bash
   curl -s https://lostlink-virid.vercel.app/api/health/ready
   curl -s https://lostlink-virid.vercel.app/api/config/public
   ```
   Confirm `status: "ready"` and `defaultInstitution.slug === "iilm-greater-noida"`.
2. **Next fix canonical domain routing in Vercel Domains** per [`DOMAIN_REPAIR_GUIDE.md`](./DOMAIN_REPAIR_GUIDE.md) (`lostlink.cv` Primary, `www.lostlink.cv` → `308` → `https://lostlink.cv`).
3. **Verify `https://lostlink.cv`:**
   ```bash
   curl -IL --max-redirs 5 https://lostlink.cv/
   curl -IL --max-redirs 5 https://www.lostlink.cv/
   curl -s https://lostlink.cv/api/config/public
   ```
4. **Verify live runtime logs show zero Prisma or auth errors:**
   ```bash
   npx vercel logs --deployment <new-ready-deployment-url> --limit 30
   ```
5. **Verify Cron Protection:** `vercel.json` schedules `/api/cron/maintenance` once daily (`0 3 * * *`, Hobby-compatible). Confirm unauthenticated `GET https://lostlink.cv/api/cron/maintenance` returns `401 Unauthorized`.

If any regression appears after release, follow [`ROLLBACK_GUIDE.md`](./ROLLBACK_GUIDE.md).
