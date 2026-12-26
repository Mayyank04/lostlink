# LostLink Production Deployment Instructions (IILM University, Greater Noida)

This runbook defines the authorized staging-first release sequence for deploying LostLink `v3.0.0` to Vercel (`https://lostlink.cv`) and Supabase PostgreSQL. Do not deploy publicly or invite real students until every launch-blocking prerequisite in [`docs/upgrade/OPERATOR_ACTIONS.md`](../upgrade/OPERATOR_ACTIONS.md) is satisfied.

## Prerequisites

- Local operator workstation with Node.js `24.x` (`node --version` reports `v24.x`), `npm`, `git`, `pg_dump`, and `psql`.
- Authorized access to GitHub (`Mayyank04/lostlink`), Vercel (`maya-0a99/lostlink`), Supabase (`ap-south-1` project), Resend, and the `hola.cv` DNS registrar.
- Written launch authorization and confirmed student email domain list from IILM University, Greater Noida before opening access to real students.

## Stage 1: Verify staging and preview readiness first

Never promote an unverified commit straight to production.

1. Run the GitHub Actions workflow **LostLink Staging Verification & Optional Container Smoke Pipeline** (`.github/workflows/staging-deploy.yml`) against the release candidate branch, confirming green migrations (`7/7`), non-destructive backup/restore drill, `typecheck`, `lint`, `npm test`, and serverless `npm run build`.
2. Inspect the Vercel Preview deployment generated for `final/12-release-preparation` (pointed at a non-production staging database, never the production database) and verify:
   ```bash
   STAGING_URL="https://<preview-deployment>.vercel.app"
   curl -fsS "$STAGING_URL/api/health/live"
   curl -fsS "$STAGING_URL/api/health"
   curl -fsS "$STAGING_URL/api/health/ready"
   curl -fsS "$STAGING_URL/api/config/public"
   ```
3. Confirm in staging that student registration, email OTP verification, membership gating, lost/found reporting, deterministic matching, ownership claims, messaging, notifications, admin portals, and 6-digit desk handover all work end to end.

## Stage 2: Merge approved pull requests into `main`

Merge the remaining release branches in exact stacked order through GitHub pull requests (never push directly to protected `main` and never force-push):

1. Review and merge `final/11-final-qa` into `main` (check that GitHub Actions CI passes).
2. Review and merge `final/12-release-preparation` into `main` (check that GitHub Actions CI passes).
3. Record the exact 40-character release commit SHA on `origin/main`:
   ```bash
   git fetch origin
   RELEASE_SHA=$(git rev-parse origin/main)
   echo "Release commit: $RELEASE_SHA"
   ```

## Stage 3: Align Vercel project settings, domain, and environment variables

Complete these settings in **Vercel Dashboard -> `maya-0a99/lostlink`**:

1. **Runtime alignment:** Under **Settings -> General -> Node.js Version**, switch from `26.x` to **`24.x`** so Vercel matches `package.json` (`"engines": { "node": "24.x" }`) and GitHub Actions CI. Keep Framework Preset as **Next.js** and leave Build/Install/Output overrides unset (default).
2. **Database environment isolation:** Under **Settings -> Environment Variables**, separate Preview and Production database scopes so Preview branches use a staging database and Production exclusively uses production Supabase (`DATABASE_URL` on port `6543` with `?pgbouncer=true&connection_limit=1&sslmode=require`, plus `DIRECT_URL` on port `5432` with `?sslmode=require`).
3. **Required Production environment variables:** Configure every variable listed in [`docs/upgrade/OPERATOR_ACTIONS.md`](../upgrade/OPERATOR_ACTIONS.md) (Action 4):
   - `APP_URL=https://lostlink.cv` and `NEXT_PUBLIC_APP_URL=https://lostlink.cv`
   - `DEFAULT_INSTITUTION_SLUG=iilm-greater-noida`
   - `ENABLE_MULTI_UNIVERSITY=false` and `NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY=false`
   - `DATABASE_URL` (`:6543`) and `DIRECT_URL` (`:5432`)
   - Independent 64-hex random secrets (`openssl rand -hex 32`): `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`, `CRON_SECRET`
   - `REQUIRE_ADMIN_MFA=false` initially during the 10-minute admin bootstrap window, then change to `true` immediately after enrolling TOTP MFA in Stage 5
   - `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM=LostLink <noreply@mail.lostlink.cv>`
   - `STORAGE_PROVIDER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET_NAME=lostlink-media`, `STORAGE_PRIVATE_BUCKET_NAME=lostlink-private-evidence`
   - `AUTH_SANDBOX_MODE=false`, `NEXT_PUBLIC_AUTH_SANDBOX_MODE=false`, `NEXT_PUBLIC_DEMO_MODE=false`
4. **Canonical custom domain (`B-8`):** Under **Settings -> Domains**, configure **`lostlink.cv`** as the primary domain (no redirect) and **`www.lostlink.cv`** as a `308` permanent redirect to `https://lostlink.cv`. Never add host redirects inside `next.config.js`.

## Stage 4: Pre-migration backup, forward migrations, and IILM initialization

From a secure operator workstation on Node `24.x` with production `DATABASE_URL` and `DIRECT_URL` exported:

```bash
export PATH="/opt/homebrew/opt/node@24/bin:$PATH"
git checkout main && git pull --ff-only origin main
npm ci
npm run prisma:generate

# 1. Take a non-destructive backup before touching production schema
npm run db:backup

# 2. Apply all 7 forward additive Prisma migrations (includes 35-table forced RLS)
npm run db:migrate:deploy
npm run db:migrate:status

# 3. Defense-in-depth: verify standalone RLS script
psql "$DIRECT_URL" -v ON_ERROR_STOP=1 -f prisma/supabase-rls.sql

# 4. Idempotently initialize PlatformSettings and IILM University (iilm-greater-noida)
DEFAULT_INSTITUTION_SLUG=iilm-greater-noida \
ENABLE_MULTI_UNIVERSITY=false \
npm run db:repair-iilm
```

Do not set `APPROVE_IILM_DOMAINS=true` until IILM University IT provides written confirmation of the official student email domain(s).

## Stage 5: Bootstrap administrators, enroll TOTP MFA, and lock production MFA

1. Provision the primary Platform Administrator and IILM University Administrator via CLI (masked password prompt):
   ```bash
   npm run admin:bootstrap -- --email <platform-admin-email> --create --name "<Full Name>"
   npm run admin:college -- --email <iilm-coordinator-email> --college iilm-greater-noida --role COLLEGE_ADMIN --create --name "<Coordinator Name>"
   ```
2. Trigger or wait for the Vercel Production deployment of `$RELEASE_SHA` (`Ready` status).
3. Sign in at `https://lostlink.cv/platform-admin/login` and `https://lostlink.cv/college-admin/login`, open `/profile`, enroll TOTP MFA on every executive admin account, and save all 8 single-use recovery codes in a password manager.
4. Set `REQUIRE_ADMIN_MFA=true` in Vercel Production Environment Variables and trigger a clean Production redeploy.
5. In `/college-admin -> Campuses & Locations`, enter real approved Greater Noida campus buildings and mark staffed security/lost-and-found desks with `hasDesk: true`.

## Stage 6: Post-deployment production verification

Run read-only readiness checks from your operator terminal:

```bash
# 1. Run full read-only production doctor check (expect 0 failures, 35/35 RLS tables, MFA PASS)
npm run doctor -- --prod

# 2. Verify canonical HTTPS redirect and SEO alignment
curl -sSI https://www.lostlink.cv/ | grep -iE "^(HTTP/|location:)"
curl -fsS https://lostlink.cv/robots.txt | grep "Sitemap:"

# 3. Verify health, liveness, readiness, and IILM public config
curl -fsS https://lostlink.cv/api/health/live
curl -fsS https://lostlink.cv/api/health
curl -fsS https://lostlink.cv/api/health/ready
curl -fsS https://lostlink.cv/api/config/public

# 4. Verify daily maintenance cron rejects unauthenticated calls (401) and succeeds with CRON_SECRET (200)
curl -sS -o /dev/null -w "%{http_code}\n" https://lostlink.cv/api/cron/maintenance
curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://lostlink.cv/api/cron/maintenance
```

Confirm:
- `https://www.lostlink.cv/` returns `308` -> `https://lostlink.cv/` (zero redirect loop).
- `GET /api/health/ready` returns `HTTP 200` with `"status": "ready"`, `"database": "connected"`, `"schemaReady": true`, `"emailConfigured": true`, `"storageConfigured": true`, and `"registrationReady": true`.
- `GET /api/config/public` returns `HTTP 200` with `"status": "ready"` and `"configuredInstitutionSlug": "iilm-greater-noida"`.
- A real test registration sends a 6-digit OTP via Resend (`noreply@mail.lostlink.cv`) to an authorized test mailbox, arrives cleanly, verifies once, and prints zero OTP plaintext in Vercel Runtime Logs.

## Stage 7: Create the release tag (`v3.0.0`) after operator approval

Only after Stage 6 passes on `main` and the operator approves the production cutover, tag the exact verified commit:

```bash
git checkout main && git pull --ff-only origin main
git tag -a v3.0.0 -m "LostLink 3.0.0 - IILM University Greater Noida production release candidate"
git push origin v3.0.0
```

Proceed to the controlled 30 to 50 student campus pilot described in [`FINAL_PRODUCTION_READINESS_REPORT.md`](./FINAL_PRODUCTION_READINESS_REPORT.md) before announcing campus-wide availability.
