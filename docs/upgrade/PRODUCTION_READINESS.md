# LostLink 3.0 — Production Launch Readiness Register (`final/00-baseline-audit`)

- **Target Launch Institution:** IILM University, Greater Noida, Uttar Pradesh, India
- **Live URLs Verified (`2026-12-26`):** `https://lostlink.cv` (`308` → `https://www.lostlink.cv/` `HTTP 200`) · `https://lostlink-virid.vercel.app` (`HTTP 200`)
- **Verified Baseline Commit (`origin/main`):** `6ff886ded3831581c579ab62baebcbd4b009da1d` (branch `final/00-baseline-audit`)

**Verified Launch Readiness Score:** **1 / 16 `COMPLETE` (6%)** · **2 `IN_PROGRESS`** · **6 `PENDING`** · **7 `BLOCKED`**  
*(No milestone is marked `COMPLETE` until both code AND live external/production verification succeed.)*

---

## 16-Milestone Launch Gate Inspection (`2026-12-26`)

| # | Launch Milestone | Status | Owner | Verified Evidence (`6ff886d` + Live Checks) & Remaining Gate Condition |
| --- | --- | --- | --- | --- |
| 1 | GitHub repository authenticated and verified | **`COMPLETE`** | Engineering | `origin` (`Mayyank04/lostlink.git`) verified via `git fetch`/`git ls-remote`; PRs #1–#5 merged cleanly to `main` (`6ff886d`) with passing GitHub Actions CI. *(Local `gh` CLI absent; web PR link workflow active.)* |
| 2 | IILM student email domains confirmed | **`BLOCKED`** | IILM IT / Operator | `iilm.edu` held strictly as unverified candidate until written confirmation from an authorized IILM University representative. |
| 3 | University launch permission obtained | **`BLOCKED`** | IILM Leadership / Operator | Written institutional permission required before onboarding real students. |
| 4 | Resend sending domain verified | **`BLOCKED`** | Operator (`hola.cv` DNS) | Live `dig` (`2026-12-26`) confirmed **zero** SPF, DKIM, or DMARC DNS records on `lostlink.cv` or `mail.lostlink.cv`. Must configure DNS and verify in Resend dashboard. |
| 5 | Real OTP delivery tested | **`BLOCKED`** *(Code & isolation tests `READY_FOR_REVIEW`; live mailbox test blocked)* | Operator + Engineering | Full OTP lifecycle (purpose binding, strict institution binding, 5-min TTL, concurrency, atomic 5-attempt lockout, single-use replay, standalone RL) verified in `32/32` Vitest suites on `final/02-auth-institutional-verification`. Live Resend delivery to an authorized test mailbox remains blocked on Milestone 4 (`mail.lostlink.cv` DNS) + `RESEND_API_KEY`. |
| 6 | Production sandbox authentication disabled | **`BLOCKED`** *(Code & regression test `READY_FOR_REVIEW`; Vercel env unverified)* | Operator + Engineering | `isSandboxModeEnabled()` returns `false` under `NODE_ENV=production` / `VERCEL_ENV=production|preview` even when `ALLOW_AUTH_SANDBOX=true` (verified in `phase02-auth-institutional-verification.test.ts`). Operator must verify `AUTH_SANDBOX_MODE=false` & `NEXT_PUBLIC_AUTH_SANDBOX_MODE=false` in Vercel Production env. |
| 7 | Student membership verification working | **`IN_PROGRESS`** *(5-step onboarding & verification `READY_FOR_REVIEW` on Phase 04; live DB pending)* | Engineering + Operator | Unconfirmed `iilm.edu` rejected for auto-verified signup; `/register` defaults to `"No University Email"` when `approvedDomainsCount === 0`; Phase 04 (`final/04-public-auth-onboarding`) E2E-verified all 5 steps (`Method` → `Email OTP` → `Profile` → `Membership Outcome` → `Intended Workflow Redirect`) while strictly keeping `PENDING` memberships blocked from `/api/items` (`403`). Live Vercel DB still awaits Supabase migrations (`503 schema_not_migrated`) and written IILM IT domain confirmation. |
| 8 | Premium UI redesign completed | **`IN_PROGRESS`** *(Design system, public/auth/onboarding & complete student marketplace `READY_FOR_REVIEW` on Phases 03–05)* | Engineering | Brand assets, Warm Forest/Lime tokens, 23 shared primitives (`final/03`), all public + auth + 5-step onboarding surfaces (`final/04`), and the full student marketplace (`/dashboard`, `/campus/[slug]/dashboard`, `/discover`, `/items/[id]`, `/report/lost`, `/report/found`, `/profile`, `/settings` on `final/05`) are visually verified in Light & Dark modes across desktop/tablet/mobile; matches, claims, messaging, and admin consoles follow across Phases 08–11. |
| 9 | Lost and found reporting tested | **`IN_PROGRESS`** *(Code, security & Playwright E2E `READY_FOR_REVIEW` on Phase 05; live Supabase bucket E2E pending)* | Engineering | Phase 05 (`final/05-student-marketplace-experience`) closes `C-1`, `M-5`, `L-3`, `A-10`, `B-9` (items/discover/flag), and `B-10` (`CampusLocation` picker), removes 14 tracked student uploads from `public/`, implements 5-step reporting + owner Edit/Custody/Close/Archive + zero private-evidence leakage, and passes `35/35` Vitest + `20/20` Desktop & Mobile Playwright E2E. Live Supabase Storage upload verification awaits operator production keys (`OPERATOR_ACTIONS.md`). |
| 10 | Claims and handover tested | **`PENDING`** | Engineering | Blocked in UI by `A-3` (`HandoverModal` `exchangeOtp` mismatch), `A-2` (`GET /api/college-admin/claims/[id]` 500), `H-5` (race conditions), `M-11`, and unwired UI controls (`B-10`) — assigned Phase 09 + Phase 14 E2E. |
| 11 | Administrator MFA enabled | **`BLOCKED`** *(Code `READY_FOR_REVIEW` on Phase 02; live enrollment pending)* | Operator + Engineering | `H-3` (`409` active setup guard), `H-4` (`isAdminMfaRequired()`, `403` disable block, staff OAuth block, admin MFA setup banners), and `M-10` (monotonic TOTP anti-replay + atomic recovery codes) are implemented & verified on `final/02-auth-institutional-verification`. Operator must apply migrations, run `admin:bootstrap`, enroll TOTP MFA on `/profile`, then enable `REQUIRE_ADMIN_MFA=true` in Vercel Production. |
| 12 | Mobile and tablet testing completed | **`IN_PROGRESS`** *(Public, auth & Phase 05 student marketplace verified across `320px`–`1440px`)* | Engineering + Operator | Public, auth, onboarding, and all Phase 05 student marketplace routes (`/dashboard`, `/discover`, `/items/[id]`, `/report/lost`, `/report/found`, `/profile`, `/settings`) verified across `360px`–`1440px` Light & Dark with `0` overflow and passing mobile Playwright E2E; `/offline` SW cache (`A-11`) pending Phase 12 + physical iOS Safari & Android Chrome testing. |
| 13 | Security and tenant isolation tests passed | **`IN_PROGRESS`** | Engineering | `C-3`, `H-1`, `H-2`, `H-3`, `H-4`, `H-7`, `M-2`, `M-3`, `M-7`, `M-8`, `M-9`, `M-10`, `L-1` merged on `main` (`a202c4e`); Phase 05 (`final/05-student-marketplace-experience`) closes **`C-1`**, **`M-5`**, **`M-12`**, **`L-3`** (items), removes 14 public student-upload JPEGs, and passes **`35/35` Vitest (`373/373` tests)**. Remaining **1 Critical** (`C-2` schema role scoping) and **2 High** (`H-5` app layer, `H-6`) findings scheduled across Phases 09–13. |
| 14 | Database backups and recovery verified | **`IN_PROGRESS`** *(Staging drill verified; live prod pending)* | Operator + Engineering | `npm run db:backup` & `npm run db:restore:verify` verified on isolated staging PostgreSQL 16 (`final/01-database-infrastructure`); operator must run a verified backup against live production Supabase `DIRECT_URL` before launch. |
| 15 | Campus pilot successfully completed | **`BLOCKED`** | Operator + IILM | Controlled 30–50 student campus pilot blocked until Milestones 1–14 are `COMPLETE`. |
| 16 | Production release approved | **`BLOCKED`** | Operator + IILM | Final go/no-go approval requiring `0` open Critical/High findings, verified live domain alignment (`B-8`), and institutional sign-off. |

---

## Live Production Diagnostic Snapshot (`2026-12-26T12:41Z`–`12:42Z`)

- `dig +short lostlink.cv A` → `216.198.79.1` (Vercel) · `NS` → `ns1.hola.cv.`, `ns2.hola.cv.`
- `dig +short www.lostlink.cv CNAME` → `79d463f728835b2e.vercel-dns-017.com.`
- `curl -IL https://lostlink.cv` → `HTTP/2 308` → `https://www.lostlink.cv/` → **`HTTP/2 200`** (Vercel)
- `GET https://www.lostlink.cv/api/health` → **`HTTP/2 200`** `{"status":"healthy","database":{"status":"connected","latencyMs":20}}`
- `GET https://www.lostlink.cv/api/config/public` → **`HTTP/2 503`** (`X-Request-Id: ll_67a475e4`, `status: "schema_not_migrated"`, `userMessage: "We're getting things ready. Please try again shortly."`, `googleOAuthEnabled: false`, `turnstileEnabled: false`, `webPushEnabled: false`)
- `GET https://www.lostlink.cv/robots.txt` → **`HTTP/2 200`** (`Sitemap: https://lostlink.cv/sitemap.xml` — canonical host mismatch `B-8` vs `www.lostlink.cv`)
- `dig TXT/MX/DKIM/DMARC` on `lostlink.cv` & `mail.lostlink.cv` → **EMPTY** (Resend sending domain DNS not yet added)
- Live security headers verified active on Vercel: `Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(self)`.
