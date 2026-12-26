# LostLink — Campus Lost & Found Platform (`https://lostlink.cv`)

LostLink is a free, privacy-first university lost-and-found Progressive Web App (PWA) launching first for **IILM University, Greater Noida, India**, with full multi-tenant database isolation preserved behind a feature flag (`ENABLE_MULTI_UNIVERSITY=false`) for future university onboarding.

> **Launch Status Notice:** LostLink is built as a free student-first campus service and does not claim official university endorsement unless formally approved by IILM University. Do not onboard real student data before institutional approval is in place.

---

## Core Capabilities

- **University-First Student Experience**: Direct onboarding for IILM University students without multi-college picker friction, with verified institutional email OTP login/registration, optional Google OAuth (gated strictly by institutional membership — never treating personal Gmail as proof of enrollment), and administrator-reviewed Student ID verification for students without institutional email addresses.
- **Lost & Found Reporting**: 15 configurable item categories with privacy warnings for sensitive items (electronics, wallets, student ID cards, documents), campus safety guidance for potentially hazardous objects, 4 custody statuses (`WITH_FINDER`, `DEPOSITED_SECURITY_DESK`, `DEPOSITED_LOST_FOUND_OFFICE`, `RETURNED_TO_OWNER`), client-side image compression (~1280px max edge, WebP/JPEG), offline local draft auto-saving with idempotency deduplication, and encrypted private ownership details.
- **Deterministic 7-Factor Matching (Zero Paid AI)**: Tunable rule-based matching across Category (20%), Item Name & Synonyms (20%), Description Overlap (15%), Campus Location (15%), Date Window (10%), Brand (10%), and Color (10%) with typo tolerance (Levenshtein edit distance), plain-English explanations, and zero private evidence leakage.
- **Ownership Claims & Supervised Handovers**: Transactional claim lifecycle (`PENDING` -> `UNDER_REVIEW` -> `APPROVED` -> `RETURNED` / `REJECTED` / `DISPUTED`), AES-256-GCM encrypted ownership evidence stored in private object storage with short-lived signed URLs, and single-use expiring 6-digit handover codes verified at approved campus security desks.
- **In-App Messaging & Alerts**: Tenant-scoped item and claim conversations with Supabase Realtime broadcast + adaptive polling fallback (pauses when tab is hidden), report/block moderation, in-app notifications, and optional standards-based Web Push alerts (never revealing private evidence on lock screens).
- **Progressive Web App (PWA)**: Installable on Android Chrome, iOS Safari (Add to Home Screen guide), and desktop browsers, with a privacy-safe Service Worker that caches only static assets, clears user caches on logout, and never caches `/api/*`, private evidence, or authenticated dashboards.
- **Least-Privilege Roles & Administration**: `STUDENT`, `CAMPUS_SECURITY`, `COLLEGE_MODERATOR`, `COLLEGE_ADMIN`, and `PLATFORM_ADMIN` roles, RFC 6238 TOTP two-factor authentication with single-use recovery codes, real-time storage & email usage estimates, and audit logs.

---

## Technology Stack (Zero-Budget Pilot Target)

| Layer | Technology |
| --- | --- |
| Frontend & API | Next.js 15.5 (App Router), React 18.3, TypeScript 6.0, Tailwind CSS 3.4 |
| Hosting | Vercel Serverless Functions (Node.js 24.x runtime) |
| Database & ORM | Supabase PostgreSQL (or Neon PostgreSQL) + Prisma 6.12 (`7` forward migrations) + 35-table Deny-by-Default RLS SQL |
| Object Storage | Supabase Storage (`lostlink-media` + `lostlink-private-evidence`; S3/R2 adapter retained) |
| Transactional Email | Resend API over verified sending subdomain (`mail.lostlink.cv`) or SMTP |
| Abuse Protection | Atomic PostgreSQL `RateLimitBucket` + optional Cloudflare Turnstile |
| Testing | Vitest 4.1 (`42` suites / `420+` tests) + Playwright 1.66 (Desktop, Tablet & Mobile E2E, `30` active tests) |

---

## Quick Local Setup

```bash
# 1. Install exact lockfile dependencies (requires Node.js 24.x)
npm ci

# 2. Configure local environment variables
cp .env.example .env.local
# Edit .env.local with your local or Supabase PostgreSQL DATABASE_URL and DIRECT_URL

# 3. Apply database migrations & initialize IILM University (idempotent, non-destructive)
npx prisma generate
npx prisma migrate deploy
npm run db:repair-iilm

# 4. Create the first Platform Administrator via protected CLI (never via public HTTP)
npm run admin:bootstrap -- --email your-admin@example.com --create

# 5. Optional: Provision an initial IILM University Administrator via CLI
npm run admin:college -- --email coordinator@iilm.edu --college iilm-greater-noida --create

# 6. Verify production/local readiness (read-only; never prints secrets or student PII)
npm run doctor

# 7. Start development server
npm run dev
```

---

## Essential Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Local Next.js development server |
| `npm run build` | Generate Prisma Client and build production bundle |
| `npm run start` | Run local production server |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm run lint` | Run ESLint checks (`next lint`) |
| `npm run test` | Run all Vitest unit & integration suites |
| `npm run test:e2e` | Run Playwright browser E2E suite |
| `npm run db:migrate:deploy` | Apply pending forward Prisma migrations safely (`7` migrations) |
| `npm run db:migrate:status` | Verify Prisma migration state against target database |
| `npm run db:backup` | Create a compressed non-destructive `pg_dump` archive using `DIRECT_URL` |
| `npm run db:restore:verify` | Run an isolated backup restore drill into a disposable verification database |
| `npm run db:init` | Safe, idempotent production initialization (requires `INIT_COLLEGES=iilm`) |
| `npm run db:repair-iilm` | Idempotent IILM University initialization & slug alias reconciliation (`iilm-greater-noida`) |
| `npm run admin:bootstrap` | Interactive masked-password CLI to create, promote, reset, or revoke a `PLATFORM_ADMIN` |
| `npm run admin:college` | Authorized CLI to provision/assign `COLLEGE_ADMIN`, `COLLEGE_MODERATOR`, or `CAMPUS_SECURITY` |
| `npm run doctor` | Read-only production readiness diagnostic (config, DB, migrations, 35-table RLS, MFA, IILM setup, admin count) |

---

## Authoritative Release & Operational Runbooks (`docs/release/`)

Use the Phase 12 release runbooks below for the LostLink 3.0 launch at IILM University, Greater Noida:

- [Final Production Readiness Report](./docs/release/FINAL_PRODUCTION_READINESS_REPORT.md): 16-domain readiness audit, live vs. staging evidence, and controlled campus pilot protocol.
- [Operator Action Checklist](./docs/upgrade/OPERATOR_ACTIONS.md): Required manual actions needing personal account credentials, external dashboards, or IILM University approval.
- [Deployment Instructions](./docs/release/DEPLOYMENT_INSTRUCTIONS.md): Staging-first verification, PR merge order, Vercel Node 24 + env setup, migrations, and `v3.0.0` tagging.
- [Rollback Guide](./docs/release/ROLLBACK_GUIDE.md): Vercel Instant Rollback, Git forward reverts, and additive 7-migration compatibility matrix.
- [Database Recovery Guide](./docs/release/DATABASE_RECOVERY_GUIDE.md): `DIRECT_URL` backups, isolated `db:restore:verify` drills, 35-table RLS verification, and emergency restore steps.
- [Administrator Setup Guide](./docs/release/ADMINISTRATOR_SETUP_GUIDE.md): CLI bootstrap, mandatory TOTP MFA rollout, 15-minute Sudo Mode, domain approval, and custody desk operations.
- [Student Onboarding Guide](./docs/release/STUDENT_ONBOARDING_GUIDE.md): Registration paths, 6-digit OTP verification, reporting, matching, claiming, messaging, and safe desk handover.
- [Incident Response Guide](./docs/release/INCIDENT_RESPONSE_GUIDE.md): Severity playbooks, `maintenanceMode` write freeze, secret rotation, and `X-Request-Id` / `AuditLog` forensics.

## Historical & Supplemental Documentation Index

- [PRODUCTION_INCIDENT_REPORT.md](./PRODUCTION_INCIDENT_REPORT.md) — Root-cause postmortem of failed deployment `dpl_8n7AvEKGj5JabEu3piDA2eCNvTg4`, live DB runtime logs, and GitHub CI vs. Vercel comparison.
- [VERCEL_DEPLOYMENT_RECOVERY.md](./VERCEL_DEPLOYMENT_RECOVERY.md) — Step-by-step Vercel project recovery, Node.js `24.x` alignment, DB migration, and post-deploy verification.
- [ENVIRONMENT_SETUP_GUIDE.md](./ENVIRONMENT_SETUP_GUIDE.md) — Authoritative variable-by-variable configuration reference, scopes, and secret rotation consequences.
- [ROLLBACK_GUIDE.md](./ROLLBACK_GUIDE.md) — Vercel Instant Rollback, forward-only Prisma migration rules, and `pg_dump` / `pg_restore` disaster recovery.
- [PRODUCTION_RECOVERY_GUIDE.md](./PRODUCTION_RECOVERY_GUIDE.md) — End-to-end recovery checklist for `lostlink-virid.vercel.app` and `lostlink.cv`.
- [ADMIN_SETUP_GUIDE.md](./ADMIN_SETUP_GUIDE.md) — Secure Platform Administrator (`npm run admin:bootstrap`) and University Administrator (`npm run admin:college` + invites) setup, MFA, and recovery.
- [DOMAIN_REPAIR_GUIDE.md](./DOMAIN_REPAIR_GUIDE.md) — Root-cause analysis and repair steps for `https://lostlink.cv`, Vercel Domains canonical routing, Resend `mail.lostlink.cv` DNS, and Google Search Console indexing.
- [REGISTRATION_TROUBLESHOOTING.md](./REGISTRATION_TROUBLESHOOTING.md) — Complete guide to `/register` states, Method A vs Method B flows, email delivery failures, and Turnstile checks.
- [IILM_LAUNCH_GUIDE.md](./IILM_LAUNCH_GUIDE.md) — Step-by-step zero-budget launch guide for IILM University (`https://lostlink.cv`) and institutional approval checklist.
- [VERCEL_DEPLOYMENT_GUIDE.md](./VERCEL_DEPLOYMENT_GUIDE.md) — Vercel project configuration, custom domain DNS, environment variables, Hobby plan eligibility, and rollback procedures.
- [PRODUCTION_READINESS_REPORT.md](./PRODUCTION_READINESS_REPORT.md) — Consolidated audit, root-cause fixes, verification summary, and external prerequisites.
- [ARCHITECTURE.md](./ARCHITECTURE.md) — Authoritative architectural decisions, serverless execution model, matching weights, PWA caching contract, and schema overview.
- [SECURITY_REPORT.md](./SECURITY_REPORT.md) — Security audit, fixed vulnerabilities, RLS policies, MFA, Turnstile, CSP, and rate limiting.
- [PRIVACY_AND_RETENTION.md](./PRIVACY_AND_RETENTION.md) — Privacy-by-design rules, data retention schedule, JSON export, account deletion, and Indian institutional compliance considerations.
- [FREE_TIER_LIMITATIONS.md](./FREE_TIER_LIMITATIONS.md) — Verified free-tier provider quotas, application quotas, capacity limits, and mitigation steps.
- [TEST_RESULTS.md](./TEST_RESULTS.md) — Exact verification commands executed, pass counts, multi-viewport visual QA summary, and unverified external/device scope.
- [FUTURE_EXPANSION_GUIDE.md](./FUTURE_EXPANSION_GUIDE.md) — How to activate `ENABLE_MULTI_UNIVERSITY=true` and onboard additional universities without redesigning the schema.
