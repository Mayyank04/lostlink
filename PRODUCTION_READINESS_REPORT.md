# LostLink — Production Readiness Report

**Date**: 2026-12-12  
**Target Architecture**: Next.js 15.5 (App Router, Node.js 24.x) on Vercel Functions + Neon PostgreSQL (Prisma 6.12) + Supabase Storage (with S3/R2 adapter) + Resend Email (with institutional SMTP adapter)

---

## 1. Executive Summary

LostLink has been audited, repaired, security-hardened, and migrated from a Docker/local-filesystem/polling-worker academic prototype into a serverless-ready, multi-college production web application directly importable into Vercel.

All locally verifiable build, schema migration, static analysis, unit/integration test, browser E2E, and multi-viewport visual quality checks pass. External production deployment requires only provisioning accounts and environment variables on **Neon**, **Supabase** (or R2/S3), **Resend** (or institutional SMTP), and **Vercel** per [VERCEL_DEPLOYMENT_GUIDE.md](./VERCEL_DEPLOYMENT_GUIDE.md).

---

## 2. Confirmed Root Causes & Implemented Fixes

| # | Original Issue | Root Cause Found | Production Repair Implemented |
| --- | --- | --- | --- |
| 1 | Production OTP emails were never sent | `src/lib/auth/emailVerification.ts` logged OTP dispatch without calling an email API | Implemented real provider abstraction in `src/lib/email/provider.ts` supporting **Resend**, **SMTP**, and local dev test outbox; wired OTPs, password resets, admin invitations, and college application emails; fails safely (`503`) on provider failure without pretending delivery |
| 2 | Prisma schema drifted from migrations | Initial migration lacked `CollegeEmailDomain`, `StudentProfile`, `RateLimitBucket`, `StoredFile`, `Conversation.collegeId`, `ConversationParticipant.isBlocked`, `VerificationToken.purpose`, `PasswordResetToken.consumedAt`, and composite indexes | Synchronized `prisma/schema.prisma` (with `directUrl`) and authored forward migration `prisma/migrations/20261212000000_production_serverless_sync/migration.sql`; verified on both fresh and pre-existing PostgreSQL 16 databases with zero data loss |
| 3 | Mandatory local disk file storage | `src/lib/storage/objectStorage.ts` wrote uploaded files to `./public/uploads` and `./private_uploads` | Rebuilt `objectStorage.ts` with **Supabase Storage** (free-tier default, separate public/private buckets) + S3/R2 support, short-lived signed direct upload grants (`/api/uploads/presign`), magic-byte signature validation, 5 MB cap, randomized UUID keys, `StoredFile` tracking, private signed download URLs (`/api/uploads/private`), and orphan cleanup; blocked local storage in production |
| 4 | Continuous polling worker dependency | `worker/index.ts` and `worker/campusWorker.ts` assumed always-on background processes; `item.service.ts` fired unawaited matching promises | Made `itemService.createItem` await bounded deterministic matching inline inside the serverless request, with durable DB retry jobs drained via daily Vercel cron (`/api/cron/maintenance`) or manual admin trigger (`POST /api/platform-admin/matching`); preserved Docker/worker modes strictly as optional |
| 5 | Hardcoded live worker credential | `worker/campusWorker.ts` and `k8s/overlays/campus/campus-worker-secret.yaml` contained a committed fallback `CAMPUS_WORKER_KEY` | Scrubbed hardcoded credentials, failed fast if unset, replaced K8s secret manifest with template placeholders, and documented rotation guidance in [SECURITY_REPAIR_REPORT.md](./SECURITY_REPAIR_REPORT.md) |
| 6 | In-memory rate limiting + interval leak | `src/lib/auth/rateLimit.ts` held a process-local `Map` and `setInterval` timer unsuitable for serverless | Implemented atomic PostgreSQL upsert-based distributed rate limiting (`RateLimitBucket`) with fail-closed behavior for sensitive auth paths and zero persistent timers |
| 7 | Unsafe production env & middleware defaults | `src/lib/config/env.ts` and `src/middleware.ts` fell back to weak hardcoded secrets and local Postgres URLs | Enforced strict production secret validation (`AUTH_SECRET`, `EVIDENCE_ENCRYPTION_KEY`, `OTP_HMAC_SECRET` >= 32 chars, no placeholder strings), removed middleware dev fallback in production, forcibly disabled sandbox/demo flags in production & Vercel preview, and rewrote `.env.example` |
| 8 | Destructive database seeding | `prisma/seed.ts` executed unconditional `deleteMany()` across tables | Guarded `prisma/seed.ts` to refuse running in production or against non-local databases; created idempotent `prisma/init-production.ts` (`npm run db:init`) and secure CLI `scripts/bootstrap-super-admin.ts` (`npm run admin:bootstrap`) |
| 9 | Docker-only Next.js config & outdated deps | `next.config.js` hardcoded `output: 'standalone'` and `'unsafe-eval'` CSP; vulnerable dependency versions | Upgraded Next.js (`15.5.29`), Prisma (`6.12.0`), ESLint 9, Vitest 4, Node `24.x`; `npm audit` = **0 vulnerabilities**; made `standalone` opt-in (`NEXT_STANDALONE=true`); removed `'unsafe-eval'` from production CSP; added `Cache-Control: no-store` on `/api/*` |
| 10 | Serverless upload buffering | `POST /api/uploads` buffered multipart payloads through serverless functions | Added direct-to-storage presigned upload endpoint (`/api/uploads/presign`) and rebuilt `PhotoUploader.tsx` with client-side canvas resizing, EXIF stripping, XHR progress, cancel, and retry |
| 11 | Cross-tenant authorization & admin API bugs | Unscoped `archiveItem`, unauthenticated `GET /api/items`, non-atomic invite tokens (`Math.random()`), broken Prisma selects (`avatarUrl`, `isPrimary`, `lastSeenAt`, `_count.claims`, `potentialMatchesAsLost`), and broken `claims.client.ts:confirmHandover` | Enforced strict server-side tenant scoping across every query/service/API; fixed all broken Prisma selects caught during static + live browser verification; fixed `refreshSessionCookie` session-row preservation; replaced `Math.random()` with `crypto.randomBytes(32)`; implemented `/auth/accept-invite` and manual admin-reviewed student registration |
| 12 | Unauthenticated root redirect & draft UI | `/` unconditionally redirected to `/login`; pages contained hardcoded demo fallbacks, placeholder `[INSTITUTION_NAME]` text, nested `<Link><Button>` HTML, and broken college logo fallbacks | Built public Server Component landing page at `/` (live active institutions without leaking private reports), wired real fonts (`Inter`, `Plus Jakarta Sans`, `JetBrains Mono`), `icon.svg`, `robots.ts`, `sitemap.ts`, error boundaries, WCAG fixes, admin navbar overflow fix, and college logo fallbacks |

---

## 3. Verification Commands & Actual Executed Results

All commands below were executed locally against Node `v24.15.0` and an isolated PostgreSQL 16 database (`127.0.0.1:5439`):

| Check | Command | Actual Result |
| --- | --- | --- |
| Vulnerability Audit | `npm audit` | **PASSED** — 0 vulnerabilities |
| Prisma Schema Validation | `npx prisma validate` | **PASSED** — schema valid |
| Prisma Client Generation | `npx prisma generate` | **PASSED** — Prisma Client v6.12.0 generated cleanly |
| Fresh DB Migrations | `npx prisma migrate deploy && npx prisma migrate status` (on `lostlink_fresh`) | **PASSED** — all migrations applied, schema up to date |
| Non-Destructive Upgrade | `npx prisma migrate deploy` (on pre-populated `lostlink_upgrade`) | **PASSED** — existing rows preserved, new tables added |
| Production Init Idempotency | `npm run db:init` (run twice) | **PASSED** — idempotent, zero duplicate records |
| Admin Bootstrap CLI | `npm run admin:bootstrap` | **PASSED** — creates/promotes `PLATFORM_ADMIN` with Argon2id hash & audit log |
| TypeScript Check | `npm run typecheck` | **PASSED** — 0 errors |
| Static Lint | `npm run lint` | **PASSED** — 0 errors (15 pre-existing `react-hooks/exhaustive-deps` warnings on untouched hooks) |
| Unit & Integration Suite | `npm run test` (Vitest 4.1.12) | **PASSED** — **27/27 test files, 309/309 tests passed** |
| Production Build | `npm run build` | **PASSED** — Next.js 15.5.29 build succeeded (103 kB shared JS, 40.1 kB middleware, zero build-time DB dependency) |
| Browser E2E Suite | `npm run test:e2e` (Playwright 1.66 + Chrome) | **PASSED** — **12/12 tests passed** across Desktop (`1440×900`) and Mobile (`390×844`) against live `npm run start` server |
| Multi-Viewport Visual QA | Playwright screenshot & DOM audit (`1440×900`, `1280×800`, `768×1024`, `390×844`, `360×800`, light + dark modes, Student + College Admin + Platform Admin) | **PASSED** — `overflowX: false` on all 5 viewports, 0 `pageErrors`, 0 server errors in production log after fixing 3 Prisma select bugs and desktop admin navbar collision |
| Design & Copy Lint | `impeccable detect` & `copy-lint.mjs` | **PASSED** — 0 primary `impeccable` findings; 0 `copy-lint` failures after fixing copy |

---

## 4. Remaining External Prerequisites (Not Locally Testable Without Your Credentials)

The following items cannot be verified without your live external accounts and must be completed during deployment using [VERCEL_DEPLOYMENT_GUIDE.md](./VERCEL_DEPLOYMENT_GUIDE.md):

1. Provisioning live **Neon PostgreSQL** databases (Production + Preview) and running `npx prisma migrate deploy` against `DIRECT_URL`.
2. Provisioning **Supabase Storage** buckets (`lostlink-media` public, `lostlink-private-evidence` private) or Cloudflare R2 / S3 credentials and verifying a real end-to-end signed upload from a browser.
3. Verifying a custom sender domain (SPF/DKIM/DMARC) in **Resend** (or configuring university SMTP credentials) and testing live OTP email delivery to an external student inbox.
4. Importing the GitHub repository into **Vercel**, configuring all production environment variables, disabling Deployment Protection on Production, and verifying the live public HTTPS URL.
5. Running `npm run db:init` and `npm run admin:bootstrap` against the production Neon database to create your first real Platform Administrator.

---

## 5. Architecture & Operational Decisions

- **Runtime Strategy**: All database, Argon2id, crypto, email, and storage routes explicitly declare `export const runtime = 'nodejs'` and `export const dynamic = 'force-dynamic'`. Edge Middleware (`src/middleware.ts`) uses Web Crypto via `jose` strictly for session JWT verification and routing/CSRF enforcement.
- **Matching Without Workers**: Deterministic 6-factor scoring executes synchronously and boundedly inside `POST /api/items`, eliminating the need for a background daemon while recording `MatchingJob` telemetry. Any transient error queues a durable retry processed by the daily Hobby-compatible cron (`/api/cron/maintenance`) or manually from Platform Admin.
- **Messaging Without WebSockets**: Database-backed cursor-paginated conversations with visibility-aware adaptive polling (pauses immediately when the tab is hidden), keeping Vercel function invocations and Neon wake-ups minimal.
- **Optional Self-Hosted Modes Preserved**: Existing Dockerfiles (upgraded to `node:24-slim`), `docker-compose.yml`, Kubernetes manifests, and optional hybrid campus worker remain intact for academic/self-hosted reference, while GitHub Actions Docker/K8s workflows were switched to manual `workflow_dispatch` so normal Vercel CI never fails.
