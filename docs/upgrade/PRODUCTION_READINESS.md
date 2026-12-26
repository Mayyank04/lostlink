# LostLink 3.0 — Production Readiness Register

**Target Launch:** IILM University, Greater Noida, Uttar Pradesh, India (`https://lostlink.cv` / `https://lostlink-virid.vercel.app`)  
**Last Verified:** 2026-12-26 (baseline `origin/main` `6ff886d` + Phase 03 `upgrade/03-auth-otp`)

**Current Verified Launch Readiness:** **1 / 16 COMPLETE (6%)** · **3 / 16 Code-Complete / Awaiting External Verification** · **12 / 16 Pending / Blocked**  
*(Zero milestones are marked `COMPLETE` until both code AND live external/production verification succeed.)*

---

## 16-Milestone Launch Gate

| # | Milestone | Status | Owner | Verified Evidence & Remaining Gate Condition |
| --- | --- | --- | --- | --- |
| 1 | GitHub repository authenticated and verified | `COMPLETE` | Engineering | `origin` (`Mayyank04/lostlink.git`) verified; PRs #1–#5 merged cleanly to `main` (`6ff886d`) with green GitHub Actions CI. |
| 2 | IILM student email domains confirmed | `BLOCKED` | IILM IT / Operator | `iilm.edu` held strictly as unverified candidate until written confirmation from authorized IILM University representative. |
| 3 | University launch permission obtained | `BLOCKED` | IILM Leadership / Operator | Written institutional permission required before onboarding real students. |
| 4 | Resend sending domain verified | `BLOCKED` | Operator (`hola.cv` DNS) | Requires SPF/DKIM/DMARC DNS records for `mail.lostlink.cv` and verified status in Resend dashboard. |
| 5 | Real OTP delivery tested | `BLOCKED` | Operator + Engineering | Code hardening complete (`H-1`, `H-2`, `M-2`, `M-3`); live delivery test to an authorized mailbox blocked on Milestone 4 + `RESEND_API_KEY`. |
| 6 | Production sandbox authentication disabled | `BLOCKED` (Code ready; Vercel env pending) | Operator + Engineering | Code forces sandbox off in `NODE_ENV=production` and `VERCEL_ENV=production/preview` and enforces active challenges (`M-2`); operator must verify `AUTH_SANDBOX_MODE=false` & `NEXT_PUBLIC_AUTH_SANDBOX_MODE=false` in Vercel Production env. |
| 7 | Student membership verification working | `PENDING` | Engineering + Operator | Auth/OTP/OAuth hardening complete in Phase 03; requires Phase 04 onboarding & live Supabase migrations (`db:migrate:deploy` + `db:repair-iilm`). |
| 8 | Premium UI redesign completed | `IN_PROGRESS` | Engineering | Brand, tokens, homepage, and all 9 auth portals complete & visually verified (PRs #4–#5); remaining public, dashboard, report, discover, claims, messaging, and admin screens scheduled in Phases 04–12. |
| 9 | Lost and found reporting tested | `PENDING` | Engineering | Scheduled for Phase 07 (`C-1`, `M-5`, `A-10`, `CampusLocation` picker, Edit/Custody/Resolve UI) and Phase 14 E2E. |
| 10 | Claims and handover tested | `PENDING` | Engineering | Scheduled for Phase 09 (`H-5`, `A-2`, `A-3`, `M-11`, atomic state machine & UI) and Phase 14 E2E. |
| 11 | Administrator MFA enabled | `BLOCKED` (Code ready; live enrollment pending) | Operator + Engineering | Phase 03 enforces mandatory Admin MFA in production (`H-3`, `H-4`, `M-10`); operator must run `db:migrate:deploy`, `admin:bootstrap`, and enroll TOTP MFA on live admin accounts via `/profile`. |
| 12 | Mobile and tablet testing completed | `PENDING` | Engineering + Operator | Homepage & auth visually verified across `360px`–`1440px` (Light/Dark); requires Phase 12 (`/offline` fix `A-11`, SW prompt) + physical iOS/Android check. |
| 13 | Security and tenant isolation tests passed | `IN_PROGRESS` | Engineering | `H-1`, `H-2`, `H-7`, `M-2` merged; `H-3`, `H-4`, `M-3`, `M-8`, `M-9`, `M-10`, `L-1`, `L-2` ready in Phase 03; must still close `C-1`, `C-2`, `C-3`, `H-5`, `H-6` across Phases 07–13. |
| 14 | Database backups and recovery verified | `PENDING` | Operator + Engineering | Requires live `pg_dump` backup + disposable restore verification against production Supabase `DIRECT_URL` (Phase 15). |
| 15 | Campus pilot successfully completed | `BLOCKED` | Operator + IILM | Controlled 30–50 student pilot after Milestones 1–14 are `COMPLETE`. |
| 16 | Production release approved | `BLOCKED` | Operator + IILM | Final go/no-go approval with 0 unresolved Critical/High findings. |

---

## Live Production Diagnostic Snapshot (2026-12-26)
- `GET https://lostlink-virid.vercel.app/api/config/public` → **HTTP `503`**
  - `X-Request-Id: ll_01564dac`
  - `status: "schema_not_migrated"`
  - `userMessage: "We're getting things ready. Please try again shortly."`
  - **Root cause:** Production Supabase database has not yet had `npm run db:migrate:deploy` and `npm run db:repair-iilm` run against it (see [`OPERATOR_ACTIONS.md`](./OPERATOR_ACTIONS.md)).
- Security headers live on Vercel (`HSTS`, `CSP`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Permissions-Policy: camera=(self)`).
