# LostLink 3.0 Operator Action Checklist

This checklist contains only actions that require personal account access, private credentials, external provider dashboards, release approval, or written institutional permission from IILM University, Greater Noida. All repository code, CI/CD pipelines, database migrations, security remediations, automated tests, and operational runbooks have been completed in code.

Execute actions 1 through 8 in order before opening LostLink to real students. Actions 9 and 10 are optional enhancements.

---

## Action 1: Obtain written IILM University launch approval and official student email domains

- **Service:** IILM University, Greater Noida (Student Affairs, Dean's Office, and IT Administration)
- **Dashboard location:** Institutional approval email or signed memo (off-platform governance; no external SaaS dashboard)
- **Exact configuration required:** Obtain written permission to launch LostLink as a student-first campus pilot at IILM University, Greater Noida; confirm the exact official student email domain(s) (do not assume `iilm.edu` is approved without written IILM IT confirmation); designate at least one faculty or staff coordinator (`COLLEGE_ADMIN`) and approved staffed handover desk locations (for example Main Gate Security Desk or Student Affairs office).
- **Relevant environment variable:** `DEFAULT_INSTITUTION_SLUG=iilm-greater-noida`, `ENABLE_MULTI_UNIVERSITY=false`, `NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY=false` (and optionally `INIT_IILM_DOMAINS` + `APPROVE_IILM_DOMAINS=true` only after written confirmation)
- **Reason:** Prevents unauthorized use of university branding, prevents treating unverified domains as proof of enrollment, and ensures physical campus handovers occur at genuinely staffed safe desks.
- **Verification method:** Retain written approval from IILM leadership and IT; verify approved domain status in `/platform-admin -> Institutions -> IILM University, Greater Noida -> Email Domains` and `npm run doctor -- --prod` (`Approved Email Domains`).
- **Launch-blocking status:** YES (Launch-blocking)

---

## Action 2: Verify Resend sending subdomain `mail.lostlink.cv` DNS and create sending API key

- **Service:** Resend and `hola.cv` DNS Registrar
- **Dashboard location:** Resend Dashboard -> Domains -> Add Domain (`mail.lostlink.cv`) + API Keys -> Create API Key; `hola.cv` Domain Manager -> DNS Records for `lostlink.cv`
- **Exact configuration required:** Add `mail.lostlink.cv` in Resend; copy ONLY the exact SPF (`TXT`/`MX`), DKIM (`TXT`), and DMARC (`TXT _dmarc.mail.lostlink.cv`) records displayed by Resend into `hola.cv` DNS without modifying existing `A` (`216.198.79.1`) or `www` `CNAME` (`79d463f728835b2e.vercel-dns-017.com.`) records; wait until Resend status turns **Verified**; create a restricted **Sending access** API key scoped to `mail.lostlink.cv`.
- **Relevant environment variable:** `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM="LostLink <noreply@mail.lostlink.cv>"` (or configured institutional `EMAIL_PROVIDER=smtp` + `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`)
- **Reason:** Live `dig` on `2026-12-27` confirmed zero SPF, DKIM, or DMARC DNS records exist on `lostlink.cv` or `mail.lostlink.cv`. Real 6-digit registration OTP, password recovery, and admin invitation emails cannot be delivered until DNS verification completes.
- **Verification method:** Run `dig +short TXT mail.lostlink.cv`, `dig +short MX mail.lostlink.cv`, and `dig +short TXT _dmarc.mail.lostlink.cv`; confirm Resend dashboard shows **Verified**; confirm `GET https://lostlink.cv/api/health/ready` reports `"emailConfigured": true`.
- **Launch-blocking status:** YES (Launch-blocking)

---

## Action 3: Configure Supabase Storage buckets and separate Preview vs. Production database credentials

- **Service:** Supabase (`ap-south-1` Mumbai project)
- **Dashboard location:** Supabase Dashboard -> Storage -> Buckets; Project Settings -> Database -> Connection String; Project Settings -> API
- **Exact configuration required:** Create two buckets matching application defaults: `lostlink-media` (Private recommended; public thumbnails served via authenticated signed URLs) and `lostlink-private-evidence` (MUST be Private with zero public `SELECT`/`INSERT` RLS policies on `storage.objects`). Obtain the Production Transaction Pooler URI (port `6543` with `?pgbouncer=true&connection_limit=1&sslmode=require`) and Direct/Session URI (port `5432` with `?sslmode=require`), plus `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Provision a separate free staging/preview database (or second Supabase project) for Vercel Preview deployments so Preview branches never connect to the production database.
- **Relevant environment variable:** `DATABASE_URL` (`:6543`), `DIRECT_URL` (`:5432`), `STORAGE_PROVIDER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET_NAME=lostlink-media`, `STORAGE_PRIVATE_BUCKET_NAME=lostlink-private-evidence`
- **Reason:** Live `vercel env ls` on `2026-12-27` showed `DATABASE_URL` is shared across `Preview, Production`, and `DIRECT_URL` / Supabase Storage credentials are not yet configured in Vercel Production (`storageConfigured: false` on live `/api/health/ready`).
- **Verification method:** Confirm both buckets exist in Supabase Storage (`lostlink-private-evidence` marked Private); run `npm run doctor -- --prod` and verify `Object Storage`, `Database Pooling Topology`, and `Direct Migration URL` all report `PASS`; confirm `GET https://lostlink.cv/api/health/ready` reports `"storageConfigured": true`.
- **Launch-blocking status:** YES (Launch-blocking)

---

## Action 4: Align Vercel Node.js `24.x` runtime and configure all Production environment variables

- **Service:** Vercel (`maya-0a99/lostlink`, `prj_YfHoKeGF7m79F4udl0nEMrzAtK0u`)
- **Dashboard location:** Vercel Dashboard -> Project `lostlink` -> Settings -> General (Node.js Version) and Settings -> Environment Variables (Production scope)
- **Exact configuration required:** Change Project **Node.js Version** from `26.x` to **`24.x`** (matching `package.json` `"engines": { "node": "24.x" }`). Generate four independent 64-hex cryptographic secrets locally (`openssl rand -hex 32`) and set all required Production variables in Vercel: `APP_URL=https://lostlink.cv`, `NEXT_PUBLIC_APP_URL=https://lostlink.cv`, `DEFAULT_INSTITUTION_SLUG=iilm-greater-noida`, `ENABLE_MULTI_UNIVERSITY=false`, `NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY=false`, `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`, `CRON_SECRET`, `REQUIRE_ADMIN_MFA=false` (temporarily for Action 7 bootstrap, then flip to `true`), `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM="LostLink <noreply@mail.lostlink.cv>"`, `STORAGE_PROVIDER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET_NAME=lostlink-media`, `STORAGE_PRIVATE_BUCKET_NAME=lostlink-private-evidence`, `AUTH_SANDBOX_MODE=false`, `NEXT_PUBLIC_AUTH_SANDBOX_MODE=false`, `NEXT_PUBLIC_DEMO_MODE=false`. Restrict Production `DATABASE_URL` strictly to the Production scope (assign Preview to your staging DB).
- **Relevant environment variable:** `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`, `CRON_SECRET`, `REQUIRE_ADMIN_MFA`, `APP_URL`, `NEXT_PUBLIC_APP_URL`, `DEFAULT_INSTITUTION_SLUG`, `ENABLE_MULTI_UNIVERSITY`, `NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY`, `DATABASE_URL`, `DIRECT_URL`, `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`, `STORAGE_PROVIDER`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET_NAME`, `STORAGE_PRIVATE_BUCKET_NAME`, `AUTH_SANDBOX_MODE`, `NEXT_PUBLIC_AUTH_SANDBOX_MODE`, `NEXT_PUBLIC_DEMO_MODE`
- **Reason:** Live `vercel env ls` on `2026-12-27` confirmed only 6 variables are currently configured (`APP_URL`, `NEXT_PUBLIC_APP_URL`, and 4 shared DB URLs), and `.vercel/project.json` reported `nodeVersion: "26.x"`. Production runtime fails closed without cryptographic secrets, email credentials, and storage credentials.
- **Verification method:** Run `vercel env ls` (confirm all required Production keys are listed and `DATABASE_URL` is separated from Preview); trigger a Production redeploy and verify `GET https://lostlink.cv/api/health/ready` returns `HTTP 200` and `GET https://lostlink.cv/api/cron/maintenance` returns `401` unauthenticated / `200` with `Authorization: Bearer $CRON_SECRET`.
- **Launch-blocking status:** YES (Launch-blocking)

---

## Action 5: Align canonical custom domain `lostlink.cv` (resolves `B-8`)

- **Service:** Vercel Domains (`maya-0a99/lostlink`)
- **Dashboard location:** Vercel Dashboard -> Project `lostlink` -> Settings -> Domains
- **Exact configuration required:** Set **`lostlink.cv`** as the Primary Production domain (serving directly with `HTTP 200`) and configure **`www.lostlink.cv`** to redirect (`308 Permanent Redirect`) to `https://lostlink.cv`. Verify `APP_URL` and `NEXT_PUBLIC_APP_URL` both equal `https://lostlink.cv`. (Alternatively, if you prefer `https://www.lostlink.cv` as primary, update `APP_URL` and `NEXT_PUBLIC_APP_URL` to `https://www.lostlink.cv` so SEO, OAuth callbacks, and email links match with zero redirect hops.) Do NOT add host redirects in `next.config.js`.
- **Relevant environment variable:** `APP_URL`, `NEXT_PUBLIC_APP_URL`
- **Reason:** Live `curl` on `2026-12-27` confirmed `https://lostlink.cv/` redirects `308` to `https://www.lostlink.cv/` while `/robots.txt` declares `Sitemap: https://lostlink.cv/sitemap.xml`, creating canonical origin drift for search indexing, cookies, and OAuth callbacks.
- **Verification method:** Run `curl -sSI https://lostlink.cv/` (expect `HTTP/2 200`), `curl -sSI https://www.lostlink.cv/` (expect `HTTP/2 308` -> `location: https://lostlink.cv/`), and `curl -fsS https://lostlink.cv/robots.txt` (expect `Sitemap: https://lostlink.cv/sitemap.xml`).
- **Launch-blocking status:** YES (Launch-blocking)

---

## Action 6: Merge final PRs into `main`, back up production DB, apply 7 migrations, and initialize IILM

- **Service:** GitHub (`Mayyank04/lostlink`) and Production Supabase PostgreSQL (via operator workstation)
- **Dashboard location:** GitHub Pull Requests (`https://github.com/Mayyank04/lostlink/pulls`) and local operator terminal with production `DIRECT_URL` exported
- **Exact configuration required:** Review and merge `final/11-final-qa` and `final/12-release-preparation` into `main` after GitHub Actions CI passes. Pull `main` locally on Node `24.x`, export production `DATABASE_URL` and `DIRECT_URL`, run `npm run db:backup` (save the encrypted dump off-site), run `npm run db:migrate:deploy` and `npm run db:migrate:status`, run `psql "$DIRECT_URL" -f prisma/supabase-rls.sql`, and run `DEFAULT_INSTITUTION_SLUG=iilm-greater-noida ENABLE_MULTI_UNIVERSITY=false npm run db:repair-iilm`.
- **Relevant environment variable:** `DATABASE_URL`, `DIRECT_URL`, `DEFAULT_INSTITUTION_SLUG`, `ENABLE_MULTI_UNIVERSITY`
- **Reason:** Live `GET https://www.lostlink.cv/api/health/ready` and `/api/config/public` on `2026-12-27` returned `HTTP 503` (`schema_not_migrated`) because Prisma migrations and IILM initialization have not yet been applied to production Supabase.
- **Verification method:** Confirm `npm run db:migrate:status` shows `7` migrations up to date; run `npm run doctor -- --prod` and confirm `Prisma Migrations`, `Row-Level Security (RLS)` (`35/35`), and `IILM Institution Config` report `PASS`; verify `GET https://lostlink.cv/api/config/public` returns `HTTP 200` with `"status": "ready"`.
- **Launch-blocking status:** YES (Launch-blocking)

---

## Action 7: Bootstrap administrators, enroll TOTP MFA, enforce `REQUIRE_ADMIN_MFA=true`, and enter real campus desks

- **Service:** LostLink Production CLI, Vercel Environment Variables, and LostLink Admin Portals (`https://lostlink.cv`)
- **Dashboard location:** Operator terminal (`npm run admin:bootstrap`, `npm run admin:college`), `https://lostlink.cv/profile`, `https://lostlink.cv/college-admin`, `https://lostlink.cv/platform-admin`, and Vercel -> Settings -> Environment Variables
- **Exact configuration required:** Run `npm run admin:bootstrap -- --email <admin-email> --create --name "<Full Name>"` and `npm run admin:college -- --email <coordinator-email> --college iilm-greater-noida --role COLLEGE_ADMIN --create --name "<Coordinator Name>"` (plus `CAMPUS_SECURITY` / `COLLEGE_MODERATOR` staff). Sign in on `https://lostlink.cv/platform-admin/login` and `/college-admin/login`, enroll TOTP MFA under `/profile`, and store all 8 single-use recovery codes securely. Update Vercel Production `REQUIRE_ADMIN_MFA=true` and redeploy. In `/platform-admin`, approve ONLY the IILM IT confirmed student email domain(s). In `/college-admin -> Campuses & Locations`, enter actual IILM Greater Noida buildings and mark officially staffed handover desks with `hasDesk: true`.
- **Relevant environment variable:** `REQUIRE_ADMIN_MFA=true`
- **Reason:** No default administrator passwords exist in code, TOTP MFA enrollment requires an operator authenticator device before enforcing `REQUIRE_ADMIN_MFA=true`, and starter campus locations are generic placeholders (`hasDesk: false`) until real campus staff enter verified handover points.
- **Verification method:** Run `npm run doctor -- --prod` and confirm `Administrator Accounts`, `Administrator MFA Policy`, `Approved Email Domains`, and `Campuses & Locations` report `PASS`; verify an admin login requires a 6-digit TOTP code and high-risk mutations prompt for 15-minute Sudo reauthentication.
- **Launch-blocking status:** YES (Launch-blocking)

---

## Action 8: Verify live Resend OTP delivery, test campus Wi-Fi and mobile devices, complete pilot, and tag `v3.0.0`

- **Service:** Live Production Application (`https://lostlink.cv`), Resend Logs, Physical Android/iPhone Devices, and GitHub Tags
- **Dashboard location:** `https://lostlink.cv`, Resend Dashboard -> Emails/Logs, Vercel Runtime Logs, and local Git CLI (`git tag -a v3.0.0`)
- **Exact configuration required:** Register an authorized test student account and confirm a real 6-digit OTP arrives via `noreply@mail.lostlink.cv` with zero OTP plaintext in Vercel logs. Run the end-to-end journey (register -> OTP -> membership -> lost & found reports with camera photo -> deterministic match -> claim with private proof -> approval -> messaging -> 6-digit desk handover -> returned) on physical Android Chrome and iPhone Safari devices over both **IILM Greater Noida campus Wi-Fi** and **4G/5G mobile cellular networks** per [`docs/release/FINAL_PRODUCTION_READINESS_REPORT.md`](../release/FINAL_PRODUCTION_READINESS_REPORT.md). Complete the controlled 30 to 50 student pilot with IILM coordinator sign-off, then create and push the annotated Git release tag `v3.0.0` on the verified `main` commit.
- **Relevant environment variable:** None (verifies full production stack)
- **Reason:** Local and staging tests cannot validate live Resend inbox deliverability, IILM campus Wi-Fi firewall/captive-portal behavior, physical iPhone Safari Home Screen PWA installation, or real student handover operations.
- **Verification method:** Real OTP delivered and verified in under 60 seconds; zero `5xx` or CSP failures across campus Wi-Fi and cellular tests; end-to-end claim handover recorded in `AuditLog`; `git ls-remote --tags origin` lists `refs/tags/v3.0.0`.
- **Launch-blocking status:** YES (Launch-blocking)

---

## Action 9: Configure optional Cloudflare Turnstile, Google OAuth, Supabase Realtime, and Web Push VAPID keys

- **Service:** Cloudflare Turnstile, Google Cloud Console, Supabase Project API, and Web Push VAPID
- **Dashboard location:** Cloudflare Dashboard -> Turnstile -> Add Widget (`lostlink.cv`); Google Cloud Console -> APIs & Services -> Credentials (OAuth 2.0 Web Client callback `https://lostlink.cv/api/auth/google/callback`); Supabase -> Project Settings -> API; Vercel -> Settings -> Environment Variables
- **Exact configuration required:** Configure whichever optional integrations you want active in production:
  - **Turnstile (recommended for public launch):** Set BOTH `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` together (setting only one intentionally fails closed).
  - **Google OAuth:** Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED=true`.
  - **Supabase Realtime chat pings:** Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (if omitted, messaging automatically uses visibility-aware polling).
  - **Browser Web Push:** Generate a P-256 keypair (`npx web-push generate-vapid-keys`) and set `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT=mailto:support@lostlink.cv`.
- **Relevant environment variable:** `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
- **Reason:** Adds bot protection on public forms, optional Google sign-in, instant WebSocket chat pings, and optional browser push notifications while keeping core workflows functional if left unset.
- **Verification method:** Redeploy and check `GET https://lostlink.cv/api/config/public` flags (`turnstileEnabled`, `turnstileMisconfigured: false`, `googleOAuthEnabled`, `webPushEnabled`) and `npm run doctor -- --prod`.
- **Launch-blocking status:** NO (Optional enhancement; Cloudflare Turnstile is strongly recommended before campus-wide expansion)

---

## Action 10: Optional historical Git purge of legacy `2026-11-01` upload fixtures and local `gh` CLI setup

- **Service:** GitHub Repository History (`Mayyank04/lostlink`) and Operator Workstation
- **Dashboard location:** Local maintainer terminal (`git filter-repo`, `brew install gh && gh auth login`)
- **Exact configuration required:** Phase 05 removed all 14 legacy `2026-11-01` JPEG assets from `public/uploads` and `public/items` via `git rm` so current and future builds contain zero uploaded files. Only if any historical pre-Phase-05 commit contained real student photos, schedule an authorized maintenance window to run `git filter-repo --invert-paths --path public/uploads --path public/items` and coordinate team re-clones. Separately, install `gh` (`brew install gh && gh auth login`) if you want automated CLI pull-request creation in future maintenance cycles.
- **Relevant environment variable:** None
- **Reason:** History rewrites on protected `main` require explicit repository-owner authorization and cannot be performed by automated engineering branches.
- **Verification method:** `git log --all --stat -- public/uploads public/items` shows no sensitive blobs if purged; `gh auth status` reports authenticated if installed.
- **Launch-blocking status:** NO (Optional enhancement; current HEAD already ships zero tracked upload assets)
