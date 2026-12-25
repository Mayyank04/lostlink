# LostLink 3.0 — Phase 00 Baseline Audit

- **Audit Date:** 2026-12-25
- **Repository:** `https://github.com/Mayyank04/lostlink.git`
- **Baseline Commit (`origin/main`):** `79a20e1bf2a8ebf293ba6a3b7a3ca66de0071d30` (`Merge pull request #1 from Mayyank04/fix/production-recovery-vercel`)
- **Audit Branch:** `upgrade/00-repository-audit` (branched directly from `origin/main`)
- **Methodology:** Direct live inspection of all source files, Prisma schema/migrations/RLS, infrastructure configs, and fresh execution of clean install, audit, Prisma, lint, typecheck, unit/integration tests, and production build. Prior root markdown reports were treated strictly as historical context.

---

## 1. GitHub Connectivity & Environment Baseline

| Check | Command | Observed Result |
| --- | --- | --- |
| Inside Git work tree | `git rev-parse --is-inside-work-tree` | `true` |
| Remote repository | `git remote -v` | `origin https://github.com/Mayyank04/lostlink.git` (fetch & push verified via `git fetch --all --prune` & `git ls-remote`) |
| Remote vs Archive Commit | `git rev-parse origin/main` | `79a20e1bf2a8ebf293ba6a3b7a3ca66de0071d30` — exact match with supplied archive commit |
| Remote Branches | `git ls-remote --heads origin` | `main`, `fix/production-recovery-vercel`, `phase-2-backend`, `phase-3-recovery`, `phase-4-cloud-native`, `phase-5-hybrid-cloud` |
| GitHub CLI (`gh`) | `gh auth status` | **Unavailable (`command not found: gh`)** — Git HTTPS remote authentication works; PR creation via CLI is blocked until `gh` is installed/authenticated (PR can be opened via GitHub web URL printed after push) |
| Node.js Runtime | `/usr/local/bin/node --version` | `v26.15.0` (`npm 11.21.3`); `/opt/homebrew/bin/node` (`26.13.0_2`) fails to launch due to Homebrew `llhttp` 9.5.0 vs `libllhttp.9.4.dylib` mismatch. `package.json` pins `engines.node: "24.x"` (used by Vercel & GitHub CI) |
| Repo Instructions | `ls AGENTS.md CLAUDE.md DESIGN.md` | `DESIGN.md` exists (University Blue `#2563EB` v2 spec; will evolve to LostLink 3.0 Indigo `#4F46E5` in Phase 02); no `AGENTS.md` or `CLAUDE.md` |

---

## 2. Installed Agent Skills & Component Discovery

Only verified, accessible skills present on this host are listed below:

| Upgrade Domain | Installed & Accessible Skills |
| --- | --- |
| Frontend Design & Design Systems | `human-quality-frontend`, `taste-skill` (`design-taste-frontend`), `impeccable`, `awesome-design-md`, `design-engineering`, `humanizer`, `motion-design` |
| Codebase Architecture & Restraint | `codebase-design`, `improve-codebase-architecture`, `ponytail`, `ponytail-audit`, `ponytail-review`, `safe-refactor`, `lean-build`, `domain-modeling` |
| Testing, Debugging & QA | `tdd`, `test-driven-development`, `diagnosing-bugs`, `systematic-debugging`, `investigate-first`, `verification-before-completion`, `verify-and-stop` |
| Docs, Library Lookup & Git Safety | `context7-mcp`, `find-docs`, `git-guardrails-claude-code`, `pr`, `code-review`, `requesting-code-review`, `receiving-code-review` |
| Browser Automation & Visual QA | Built-in `browser` subagent + local Playwright `1.66.0` (System Chrome channel) |

**Explicitly Unavailable / Not Pre-Installed:**
- No dedicated `shadcn/ui` or `21st.dev` MCP server/skill is installed locally; Radix UI / shadcn-compatible primitives and any externally referenced components will be vetted manually for license (MIT), accessibility, bundle footprint, and React 18 / Tailwind 3 compatibility during Phase 02 before installation.
- Playwright Firefox and WebKit browser binaries are not pre-installed locally (only System Chrome is verified locally).

---

## 3. Baseline Verification Execution Results (2026-12-25)

Executed against isolated local PostgreSQL 16 (`127.0.0.1:5439/lostlink_test`) using `/usr/local/bin/node` (`v26.15.0`):

| Check | Command | Outcome | Observed Evidence |
| --- | --- | --- | --- |
| Clean Install | `npm ci` | **PASS** (with warnings) | 512 packages installed in 14s; `EBADENGINE` warning (`24.x` vs `26.15.0`); `eslint@9.39.5` deprecation warning |
| Prod Vulnerability Audit | `npm audit --omit=dev` | **PASS** | `found 0 vulnerabilities` |
| Full Dependency Audit | `npm audit` | **2 MODERATE (dev)** | `postcss-selector-parser` (`4.0.0-rc.0 - 6.1.5`, GHSA-67xj-gfww-g738); `semver` (`6.0.0 - 6.3.1`, GHSA-rfgr-cjwv-66j6 under `eslint-plugin-import` / `eslint-plugin-react` / `node-exports-info`) |
| Prisma Client & Schema | `npm run prisma:generate && npm run prisma:validate` | **PASS** | Prisma `6.12.0` generated in 80ms; schema valid (requires `DIRECT_URL` set) |
| TypeScript Check | `npm run typecheck` | **PASS** | `0` compiler errors (`tsc --noEmit`), though Prisma nested select typing missed invalid `handoverChallenge` fields in `college-admin/claims/[id]/route.ts:47-55` |
| Static Linting | `npm run lint` | **PASS** (with warnings) | `0` errors; `15` `react-hooks/exhaustive-deps` warnings; `next lint` deprecation notice |
| Unit & Full Vitest Suite | `npm run test` | **PASS** | **29 / 29 test files, 330 / 330 tests passed** |
| Integration Vitest Suite | `npm run test:integration` | **PASS** | **28 / 28 test files, 323 / 323 tests passed** (7.31s) |
| Production Build | `npm run build` | **PASS** | Next.js `15.5.29`, `40/40` static pages + dynamic API routes + `40.2 kB` middleware; `103 kB` shared First Load JS |

---

## 4. Dependency Compatibility Audit (`package.json` & `package-lock.json`)

| Dependency | Installed | Compatibility & Risk Notes | Proposed Phase |
| --- | --- | --- | --- |
| `next` / `eslint-config-next` | `15.5.29` | Stable with `react@18.3.1`. `next lint` is deprecated; migrate to ESLint CLI flat config. | Phase 01 / 14 |
| `react` / `react-dom` | `18.3.1` | Clean match with `@types/react@18.3.12` and Radix UI primitives. Keep on React 18 unless full ecosystem upgrade is justified. | Retain |
| `typescript` | `6.0.3` | Ahead of official `next@15.5.29` and `prisma@6.12.0` TS 5.x support matrix; verify strictness carefully before bumping further. | Phase 01 |
| `eslint` | `9.39.5` | Deprecated EOL notice on `npm ci`; pulls `semver@6.x` moderate ReDoS advisory via `eslint-plugin-import` / `eslint-plugin-react`. | Phase 01 / 13 |
| `tailwindcss` | `3.4.14` | Stable v3; `tailwind.config.ts:43-55` aliases `brandTeal` to `#2563eb` (blue), conflicting semantically with class names and `DESIGN.md`. | Phase 02 |
| `zod` | `4.6.7` | Works, but 10+ API routes still call deprecated Zod v3 `z.nativeEnum()` and `error.flatten()`. | Phase 01 |
| `prisma` / `@prisma/client` | `6.12.0` | Stable; requires `DIRECT_URL` env var even during `prisma validate` (breaks Docker/legacy CI workflows omitting `DIRECT_URL`). | Phase 01 / 15 |
| `argon2` | `0.45.1` | Properly marked in `serverExternalPackages` (`next.config.js:87`); relies on Node 24 LTS prebuilt binaries on Vercel. | Retain |
| `recharts` | `3.10.1` | **Unused in production** — only imported by dead `src/components/analytics/AnalyticsCharts.tsx`. Remove unless used in Phase 11 analytics. | Phase 01 / 11 |
| `react-hook-form` / `@hookform/resolvers` | `7.91.0` / `7.0.1` | **0 production imports** — currently unused bloat unless adopted in Phase 02/07 forms. | Phase 01 / 07 |
| `vitest` / `@playwright/test` | `4.1.12` / `1.66.0` | Working cleanly; Playwright is not yet wired into `.github/workflows/ci.yml`. | Phase 14 |

---

## 5. High-Impact Architectural, Runtime & Infrastructure Findings

*(Security-specific findings are cataloged in [`SECURITY_FINDINGS.md`](./SECURITY_FINDINGS.md). Below are confirmed non-security runtime crashes, architecture drift, dead code, and infrastructure defects.)*

| ID | Severity | File Path & Line | Evidence & Impact | Target Phase |
| --- | --- | --- | --- | --- |
| **A-1** | **CRITICAL** | `src/components/matching/MatchComparison.tsx:35-42, 167` | Reads `breakdown.timePlausibility` (which is `undefined` — server `matchEngine.ts:442-449` emits `breakdown.chronology` & `breakdown.description`), causing a runtime `TypeError` on `/matches`. Also `src/app/matches/page.tsx:96-98` filters `high`/`medium` instead of server values `strong`/`possible`/`low`. | Phase 08 |
| **A-2** | **CRITICAL** | `src/app/api/college-admin/claims/[id]/route.ts:47-55` | `GET` selects non-existent Prisma fields `attempts`, `maxAttempts`, `completedAt` on `HandoverChallenge` — guaranteed runtime HTTP `500`. | Phase 09 / 11 |
| **A-3** | **CRITICAL** | `src/lib/services/claims.client.ts:251-255` | `initiateHandover()` reads `data.handoverCode` instead of `data.handover.exchangeOtp` returned by `POST /api/handovers:181-194`; generating a handover code in `HandoverModal.tsx:53` always errors in UI despite rotating the OTP on the server. | Phase 09 |
| **A-4** | **CRITICAL** | `src/middleware.ts:154`, `src/app/college-admin/page.tsx:66`, `src/lib/auth/tenant.ts:183-197` | `CAMPUS_SECURITY` is routed into `/college-admin`, which fires 8 GET APIs gated by `requireCollegeAdmin()` — all return `403 Forbidden`, breaking the security desk workflow. | Phase 11 |
| **A-5** | **CRITICAL** | `worker/index.ts:183-210`, `worker/campusWorker.ts:132-160` | Both background workers omit `type` and `locationBuilding` when calling `evaluateItemMatch()`, so every pair fails eligibility and scores `0`; `worker/index.ts:99` `EMAIL` handler is a `console.log` stub. | Phase 01 / 15 |
| **A-6** | **HIGH** | `src/app/api/platform-admin/matching/route.ts:91` | `retryFailed: true` updates non-existent `MatchingJob.errorMessage` (schema column is `error` at `prisma/schema.prisma:554`) — runtime Prisma error. | Phase 08 / 11 |
| **A-7** | **HIGH** | `src/app/api/college-admin/overview/route.ts:84-90` | Counts `messageReport` where `status: 'OPEN'`, whereas `POST /api/messages/[id]/report:81` inserts `status: 'PENDING'` — reported-message counter always reads `0`. | Phase 11 |
| **A-8** | **HIGH** | `src/components/platform-admin/StudentsSection.tsx:135, 194` | Renders `u._count?.items` (always `0`; API returns `_count.reportedItems`); `<option value="PENDING_VERIFICATION">` sends invalid `UserStatus` enum directly to Prisma → HTTP `500`. | Phase 11 |
| **A-9** | **HIGH** | `src/components/platform-admin/SettingsSection.tsx:200` | Input asks for `defaultMatchThreshold` on `0.1–1.0` scale, while `matchEngine.ts:474` and `init-production.ts:144` use `25–95` integer percentages (`55`). | Phase 11 |
| **A-10** | **HIGH** | `src/app/api/items/route.ts:15-56`, `src/components/reports/MultiStepReportForm.tsx` | Form collects `secondaryColor`, `locationRoomOrSpecifics`, `timeOccurred`, `officeLocationNotes`, and `finderQuestions`, but backend strips the first 4 fields and `ClaimForm.tsx` ignores `finderQuestions`. | Phase 07 / 09 |
| **A-11** | **HIGH** | `public/sw.js:62, 90-103`, `src/app/offline/page.tsx` | `/offline` is a `'use client'` page requiring `/_next/static/*` CSS/JS chunks that `sw.js` excludes from caching, resulting in unstyled HTML and a broken `"Try Again"` button offline. `sw.js:21` unconditional `self.skipWaiting()` bypasses `PwaManager`'s update prompt. | Phase 12 |
| **A-12** | **HIGH** | `src/components/ui/Modal.tsx`, `src/components/common/MobileBottomNav.tsx:46-54` | Neither `Modal` nor the mobile report bottom sheet implements Tab/Shift+Tab focus traps or focus restoration on close; mobile sheet also lacks `Escape` dismissal and scroll lock. | Phase 02 / 12 |
| **A-13** | **HIGH** | `.github/workflows/production-deploy.yml`, `.github/workflows/staging-deploy.yml` | `production-deploy.yml` uses Node 20, omits `DIRECT_URL`, hardcodes legacy Vultr IP `108.61.202.125`, and curls unauthenticated `/api/items?limit=1` (401). `staging-deploy.yml` points to missing `docker/Dockerfile` and dead `event_name == 'push'` guard on `workflow_dispatch`. | Phase 15 |
| **A-14** | **MEDIUM** | `src/data/colleges.ts` (642 lines) + `src/data/mockData.ts` (484 lines) | 1,126 lines of static mock data are imported at top-level by `AuthContext.tsx`, `colleges.client.ts`, `localStore.ts`, and `RoleSwitcher.tsx`, inflating production client bundles. | Phase 01 |
| **A-15** | **MEDIUM** | Dead code & duplicated modules | 14+ zero-reference files (`AnalyticsCharts.tsx`, `SearchableCollegeSelector.tsx`, `Pagination.tsx`, `Badge.tsx`, `Card.tsx`, `lib/api/response.ts`, `lib/validation/schemas.ts`, `lib/auth/college-resolution.ts`, `lib/services/analytics.client.ts`, `server/repositories/user.repository.ts`, `server/services/college.service.ts`, `server/services/handover.service.ts`, `lib/matching/engine.ts`, `src/scripts/verify-all.ts`), duplicated barrels (`lib/services/api.ts` vs `index.ts`), and duplicated Docker/K8s manifests (`Dockerfile` vs `docker/Dockerfile.web`, `k8s/base/web-hpa.yaml` vs `k8s/autoscaling/web-hpa.yaml`). | Phase 01 / 15 |
| **A-16** | **MEDIUM** | `prisma/schema.prisma` vs Migration 3 & `init-production.ts` | Migration `20261213000000` creates 4 indexes (`Item_custodyStatus_idx`, `Item_expiresAt_idx`, `Item_name_trgm_idx`, `Item_description_trgm_idx`) undeclared in `schema.prisma`. `init-production.ts:217` writes `domainVerificationStatus: 'PENDING_VERIFICATION'` conflicting with `schema.prisma:106` (`'PENDING'`). Campuses/locations have no `PATCH`/`DELETE` APIs. | Phase 04 / 09 |
| **A-17** | **MEDIUM** | `src/app/layout.tsx:140-144` | `pb-20 md:pb-0` wraps `<main>` rather than `<Footer />`, causing the fixed 64px `MobileBottomNav` to overlap footer links on mobile viewports. | Phase 02 / 12 |
| **A-18** | **MEDIUM** | `src/app/messages/page.tsx`, `src/app/api/conversations/[id]/messages/route.ts:56-65` | Messages order ascending with `take: 50` and zero pagination UI — messages #51+ are permanently unreachable. `?conversationId=` deep-links from notifications are ignored; read receipts & unread counts are not rendered. | Phase 10 |
| **A-19** | **LOW** | `src/app/campus/[slug]/dashboard/page.tsx` + 14 admin/page hooks | 15 `react-hooks/exhaustive-deps` lint warnings, duplicated student dashboard routes (`/dashboard` vs `/campus/[slug]/dashboard`), duplicated auth routes (`/login` vs `/auth/login`, `/register` vs `/auth/register`), and sub-12px copy (`text-[9px]`/`text-[10px]`). | Phase 01 / 02 / 06 |
