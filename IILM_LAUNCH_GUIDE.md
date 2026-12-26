# IILM University Launch Guide (`https://lostlink.cv`)

This guide provides beginner-friendly, step-by-step instructions to deploy and responsibly pilot **LostLink** for **IILM University, Greater Noida, India** on `https://lostlink.cv` with zero additional monthly expenditure during an eligible pilot.

> **Authoritative Release Docs:** For LostLink 3.0 release verification, operator credentials, and deployment checklists, see [`docs/release/FINAL_PRODUCTION_READINESS_REPORT.md`](./docs/release/FINAL_PRODUCTION_READINESS_REPORT.md), [`docs/release/DEPLOYMENT_INSTRUCTIONS.md`](./docs/release/DEPLOYMENT_INSTRUCTIONS.md), and [`docs/upgrade/OPERATOR_ACTIONS.md`](./docs/upgrade/OPERATOR_ACTIONS.md).

> **Important Pre-Launch Rule:** Do not represent LostLink as an officially endorsed IILM University service and do not invite real students until formal institutional approval has been granted.

---

## Part 1: Institutional Approval Checklist (Complete Before Real Student Onboarding)

- [ ] **Written university permission** obtained from Student Affairs / Dean's Office / IT Administration.
- [ ] **Designated faculty or staff coordinator** assigned as primary University Administrator (`COLLEGE_ADMIN`).
- [ ] **Verified institutional email domain(s)** confirmed directly with IILM IT (do not guess domains; e.g. confirm whether students use `@iilm.edu`, `@iilm.ac.in`, or another official subdomain).
- [ ] **Actual campus buildings and locations** entered by the University Administrator in `/college-admin` (the starter seed intentionally includes configurable location categories only — never invented room numbers or building names).
- [ ] **Approved supervised handover points** designated (e.g., staffed Main Gate Security Desk or Student Affairs Lost & Found Office — never private residences or hostel rooms).
- [ ] **Campus moderators & security desk staff** assigned (`COLLEGE_MODERATOR` and `CAMPUS_SECURITY` roles) and enrolled in Two-Factor Authentication (TOTP MFA).
- [ ] **Student privacy notice and terms of custody** reviewed by institutional leadership (including guidance if any first-year students are under 18).
- [ ] **Abuse reporting & moderation workflow** tested (message reporting, blocking, disputed claim review).
- [ ] **Data retention schedule** confirmed (active report expiration, returned item archival, image & evidence cleanup).
- [ ] **Support contact address** (`support@lostlink.cv` or designated campus desk email) monitored daily.
- [ ] **Emergency escalation protocol** documented for hazardous/suspicious items or lost government IDs (directing students immediately to campus security).
- [ ] **Controlled pilot cohort** selected (e.g., 30–50 students from one department/hostel wing for week 1) before campus-wide announcement.

---

## Part 2: Step-by-Step Free Infrastructure & Launch Setup (28 Steps)

### 1. Create a Free Supabase Project
1. Visit [https://supabase.com](https://supabase.com) and sign in with GitHub.
2. Click **New Project**, choose an organization, set project name `lostlink-iilm`, generate a strong database password (save it in a password manager), and select the **Mumbai (`ap-south-1`)** region for lowest latency to Greater Noida.
3. Wait ~2 minutes for provisioning to finish.

### 2. Obtain Pooled & Direct PostgreSQL Connection Strings
1. Open **Project Settings -> Database** (or click **Connect** at the top of the Supabase dashboard).
2. Copy the **Transaction Pooler (port `6543`)** URI -> this is your `DATABASE_URL`. Append `?pgbouncer=true&connection_limit=1` if not already included.
3. Copy the **Direct Connection (port `5432`)** URI (or Session Pooler if your deployment environment lacks IPv6) -> this is your `DIRECT_URL` (used for Prisma migrations).

### 3. Apply Prisma Database Migrations
On your local machine (Node.js 24.x installed, repository cloned):
```bash
npm ci
export DATABASE_URL="postgresql://..."   # Transaction pooler URI
export DIRECT_URL="postgresql://..."     # Direct URI
npx prisma generate
npx prisma migrate deploy
npx prisma migrate status
```
Confirm `Database schema is up to date!` with all 7 forward migrations applied (including `pg_trgm` trigram search indexes, 35-table RLS lockdown, handover attempt lockout, messaging attachments, and membership-scoped roles).

### 4. Verify Deny-by-Default Supabase Row-Level Security (RLS)
Forward migration `20261226000000_phase01_db_integrity_indexes_rls_sync` automatically enables and forces RLS across all 35 application tables. As defense in depth, you can also run [`prisma/supabase-rls.sql`](./prisma/supabase-rls.sql) in **Supabase Dashboard -> SQL Editor**:
- This enables and forces Row-Level Security across all 35 public tables (including `OutboxEvent` and `_prisma_migrations`) and revokes `anon` and `authenticated` PostgREST table grants so no browser client can ever bypass LostLink's Next.js API authorization layer.

### 5. Create Supabase Storage Buckets
1. In **Supabase Dashboard -> Storage**, create two buckets matching the application defaults:
   - **`lostlink-media`** — set to **Private** (recommended so report images remain access-controlled to verified campus members via authenticated signed URLs) OR **Public** only if explicitly approved for non-sensitive report thumbnails. LostLink automatically supports private signed URLs when `STORAGE_PUBLIC_URL` is omitted.
   - **`lostlink-private-evidence`** — MUST be **Private** (holds encrypted/restricted ownership evidence such as receipts, proof documents, and private chat attachments; served exclusively via short-lived signed URLs after server-side ownership/claim/conversation authorization).
2. Keep RLS enabled on `storage.objects` with zero public `SELECT`/`INSERT` policies for `lostlink-private-evidence`; server routes authorize requests using `SUPABASE_SERVICE_ROLE_KEY` exclusively on the backend.

### 6. Configure Authentication Strategy (and Optional Google OAuth)
LostLink uses a single authoritative database-backed authentication system (Argon2id passwords, HMAC-SHA256 email OTPs, HTTP-only signed sessions, and RFC 6238 TOTP MFA).
- **Optional Google OAuth**: If you want students to click **Continue with Google**, create a Web OAuth 2.0 Client in Google Cloud Console with redirect URI `https://lostlink.cv/api/auth/google/callback`, then set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `NEXT_PUBLIC_GOOGLE_OAUTH_ENABLED=true`.
- Note: Personal `@gmail.com` accounts are **never** auto-approved as campus members — they are redirected to administrator-reviewed Student ID verification.

### 7. Create a Resend Account for Transactional Emails
1. Sign up at [https://resend.com](https://resend.com) (Free tier: up to 100 emails/day and 3,000 emails/month as of 2026 — verify current limits in Resend's dashboard before launch).
2. Navigate to **Domains -> Add Domain**.

### 8. Verify Dedicated Sending Subdomain (`mail.lostlink.cv`)
1. Enter `mail.lostlink.cv` in Resend (using a dedicated subdomain protects the root domain `lostlink.cv` and preserves any existing MX records).
2. Copy the **exact** SPF (TXT/MX), DKIM (TXT), and DMARC (`_dmarc.mail.lostlink.cv`) DNS records displayed inside your Resend dashboard and add them at your DNS registrar for `lostlink.cv`. Do **not** overwrite existing root DNS records.
3. Click **Verify DNS Records** in Resend until status turns **Verified**.
4. Create an API key restricted to **Sending access** on `mail.lostlink.cv` -> save as `RESEND_API_KEY`.
5. Set `EMAIL_FROM="LostLink <noreply@mail.lostlink.cv>"`.

### 9. Configure Cloudflare Turnstile Bot Protection (Free)
1. Sign in to [https://dash.cloudflare.com](https://dash.cloudflare.com) -> **Turnstile -> Add Widget**.
2. Add hostnames `lostlink.cv` and `www.lostlink.cv` (Managed mode).
3. Save the **Site Key** (`NEXT_PUBLIC_TURNSTILE_SITE_KEY`) and **Secret Key** (`TURNSTILE_SECRET_KEY`).

### 10. Generate Cryptographic Secrets Locally
Generate three independent 32-byte (64 hex character) random secrets — never reuse or commit them:
```bash
node -e "console.log('AUTH_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('EVIDENCE_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('OTP_HMAC_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
node -e "console.log('CRON_SECRET=' + require('crypto').randomBytes(32).toString('hex'))"
```

### 11. Set Local Environment Variables (`.env.local`)
Populate `.env.local` using [`.env.example`](./.env.example) as the template (never commit `.env.local`). Confirm:
- `APP_URL=https://lostlink.cv`
- `NEXT_PUBLIC_APP_URL=https://lostlink.cv`
- `DEFAULT_INSTITUTION_SLUG=iilm-greater-noida`
- `ENABLE_MULTI_UNIVERSITY=false`
- `NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY=false`
- `AUTH_SANDBOX_MODE=false`
- `NEXT_PUBLIC_AUTH_SANDBOX_MODE=false`
- `NEXT_PUBLIC_DEMO_MODE=false`

### 12. Initialize IILM University Record Safely
Run the non-destructive, idempotent initializer (automatically loads `.env.local` and reconciles `iilm-university` / `iilm-greater-noida` slug aliases without duplicating records):
```bash
npm run db:repair-iilm
```
This creates required `PlatformSettings` and the `IILM University, Greater Noida` (`iilm-greater-noida`) tenant with configurable starter location categories (`hasDesk: false` until verified by an authorized campus administrator), zero fake students, zero fake reports, and zero default passwords.

> **Institutional Email Domain Approval:** By default, `iilm.edu` is created as `PENDING_VERIFICATION` so arbitrary domains are never auto-approved without university IT confirmation. Once IILM University IT confirms the authorized student domain(s), either approve the domain in `/platform-admin` or run:
> ```bash
> APPROVE_IILM_DOMAINS=true npm run db:repair-iilm
> ```

### 13. Bootstrap the First Platform Administrator & Verify Readiness
Run the protected interactive CLI (masks password input in raw TTY mode and confirms the sanitized database host before writing):
```bash
npm run admin:bootstrap -- --email your-admin-email@domain.com --create --name "Primary Platform Admin"
```
Optionally provision the initial IILM University Administrator via CLI (or invite them from `/platform-admin` once email delivery is active):
```bash
npm run admin:college -- --email coordinator@iilm.edu --college iilm-greater-noida --create --name "IILM Campus Coordinator"
```
Verify complete configuration readiness with the read-only doctor check (supports `--json` for CI/automation):
```bash
npm run doctor
npm run doctor -- --json
```
Immediately sign in at `/platform-admin/login` (and `/college-admin/login`) after deployment and enable **Two-Factor Authentication (TOTP MFA)** under `/profile`. See [`ADMIN_SETUP_GUIDE.md`](./ADMIN_SETUP_GUIDE.md), [`VERCEL_DEPLOYMENT_RECOVERY.md`](./VERCEL_DEPLOYMENT_RECOVERY.md), [`ENVIRONMENT_SETUP_GUIDE.md`](./ENVIRONMENT_SETUP_GUIDE.md), and [`ROLLBACK_GUIDE.md`](./ROLLBACK_GUIDE.md) for full operational details.

### 14. Push Repository to GitHub
Verify `git status` shows no `.env` or secret files, then push to your GitHub repository:
```bash
git status
git push origin main
```

### 15. Import Repository into Vercel
1. Visit [https://vercel.com](https://vercel.com) and click **Add New -> Project**.
2. Import your GitHub repository (`Mayyank04/lostlink`).
3. Keep Framework Preset as **Next.js** and Node.js Version as **24.x** (matching `package.json` `engines.node`).
4. Verify Hobby plan eligibility in [`FREE_TIER_LIMITATIONS.md`](./FREE_TIER_LIMITATIONS.md) before institutional rollout (Vercel Hobby is strictly for personal/non-commercial projects; see zero-cost institutional alternatives if required).

### 16. Configure Vercel Environment Variables
Add all required production environment variables in **Vercel -> Project Settings -> Environment Variables** (Production scope only — use a separate database for Preview deployments):
- `DATABASE_URL`, `DIRECT_URL`
- `AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, `OTP_HMAC_SECRET`, `CRON_SECRET`
- `APP_URL=https://lostlink.cv`, `NEXT_PUBLIC_APP_URL=https://lostlink.cv`
- `DEFAULT_INSTITUTION_SLUG=iilm-greater-noida`
- `ENABLE_MULTI_UNIVERSITY=false`, `NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY=false`
- `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `EMAIL_FROM`
- `STORAGE_PROVIDER=supabase`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET_NAME=lostlink-media`, `STORAGE_PRIVATE_BUCKET_NAME=lostlink-private-evidence` (legacy aliases `STORAGE_PUBLIC_BUCKET` / `STORAGE_PRIVATE_BUCKET` also work)
- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (optional, for Realtime broadcast messaging; legacy alias `NEXT_PUBLIC_SUPABASE_ANON_KEY` also supported)
- `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`
- `AUTH_SANDBOX_MODE=false`, `NEXT_PUBLIC_AUTH_SANDBOX_MODE=false`, `NEXT_PUBLIC_DEMO_MODE=false`

### 17. Deploy to Production
Click **Deploy** in Vercel. Verify the build finishes with zero TypeScript or Next.js errors.

### 18. Connect Custom Domain `lostlink.cv`
1. Open **Vercel -> Project Settings -> Domains** and add **`lostlink.cv`** as the **Primary** domain (no redirect) and **`www.lostlink.cv`** configured to **Redirect to `https://lostlink.cv`** (`308`).
2. Add the **exact** `A` / `CNAME` records shown in your Vercel dashboard at your domain registrar. Do not invent IP addresses and do not delete your `mail.lostlink.cv` Resend DNS records.
3. **Important:** Canonical apex/www redirects are controlled exclusively in **Vercel Project Settings -> Domains** (not in `next.config.js`), preventing `ERR_TOO_MANY_REDIRECTS` loops. See [`DOMAIN_REPAIR_GUIDE.md`](./DOMAIN_REPAIR_GUIDE.md) for DNS diagnostics and Google Search Console setup.

### 19. Verify HTTPS & Health Endpoints
Once DNS propagates and Vercel issues TLS certificates:
```bash
curl -I https://www.lostlink.cv          # Expect 308 redirect to https://lostlink.cv
curl -s https://lostlink.cv/api/health   # Expect {"status":"ok",...} with no secrets
curl -s https://lostlink.cv/manifest.webmanifest | head -c 200
```

### 20. Test on Real Mobile and Desktop Devices
Test end-to-end on at least one real Android phone (Chrome), one real iPhone (Safari — test Add to Home Screen), and one desktop browser:
- Public landing page, registration, real OTP email delivery, sign-in, password reset.
- Lost report & Found report with camera photo upload, compression, and persistence after reload.
- Matching suggestion, ownership claim submission, private evidence access control, messaging, handover code confirmation.

### 21. Configure Verified IILM Institutional Email Domains
Sign in as Platform Admin (`/platform-admin`), open **IILM University, Greater Noida**, and add only the **confirmed** official email domain(s) verified by IILM IT. Invite the faculty/staff coordinator as `COLLEGE_ADMIN`.

### 22. Enter Actual IILM University Campus Locations & Handover Desks
Have the University Administrator sign in at `/college-admin` -> **Campuses** and enter the actual approved campus buildings, classrooms/labs zones, and staffed security/lost-and-found desk locations.

### 23. Assign Moderators & Campus Security Staff
In `/college-admin` -> **Students**, assign verified staff members to `Campus Security` (`CAMPUS_SECURITY`) or `Moderator` (`COLLEGE_MODERATOR`). Have every privileged staff member enable TOTP MFA in `/profile`.

### 24. Run a Controlled Pilot Group
Onboard an initial batch of 30–50 students (staying well within Resend's 100/day free email quota). If launching to a larger class at once, stagger registration invites across days or use administrator-reviewed batch approval.

### 25. Review Pilot Feedback
Collect feedback on category names, location clarity, matching relevance, and handover desk speed. Adjust configurable weights or campus location labels without touching schema.

### 26. Expand Access Gradually
Once pilot error logs, email deliverability, and desk handover procedures are verified, roll out campus-wide with the university coordinator's approval.

### 27. Monitor Free-Tier Usage & Perform Regular Backups
- Check `/college-admin` -> **Overview** weekly for **Stored Media Usage** and **Email Volume Estimate**.
- Check Supabase Dashboard (database size vs 500 MB free limit, storage vs 1 GB free limit) and Resend Dashboard (daily/monthly emails).
- **Manual Backup Procedure** (Supabase Free tier does not include automated daily backups):
  ```bash
  # Weekly encrypted backup from a trusted machine (using DIRECT_URL)
  pg_dump "$DIRECT_URL" --format=custom --no-owner --no-acl -f "lostlink-backup-$(date +%F).dump"
  # Restore test into a staging/disposable database:
  pg_restore --clean --if-exists --no-owner --no-acl -d "$STAGING_DIRECT_URL" lostlink-backup-YYYY-MM-DD.dump
  ```

### 28. Handle Outages, Quota Exhaustion & Release Rollbacks
- **Email quota reached**: Students see a safe rate-limit/delivery error; temporarily direct new registrations to administrator-reviewed Student ID approval until the daily Resend window resets.
- **Storage quota reached**: Trigger `/api/cron/maintenance` (or review archived reports) to purge expired media per [`PRIVACY_AND_RETENTION.md`](./PRIVACY_AND_RETENTION.md).
- **Bad application release**: In **Vercel -> Deployments**, open the previous healthy deployment and click **Instant Rollback**. Because all Prisma migrations are forward-only and additive, rolling back application code preserves all student and custody data.
