# LostLink 3.0 — Design Direction, Transformation Plan & Security Gates

Produced ahead of broad frontend changes per Section 39, grounded in Phase 00 audit findings (`docs/upgrade/BASELINE_AUDIT.md`, `SECURITY_FINDINGS.md`) and aligned with installed design skills (`human-quality-frontend`, `taste-skill`, `impeccable`, `humanizer`, `ponytail`).

---

## 1. Visual World & Brand Direction

- **Product Identity:** `lostlink.` — a warm, modern campus lost-and-found service for **IILM University, Greater Noida**.
- **Design Metaphor:** *Editorial Campus Commons* — natural morning light, warm cream linen (`#F5F3EB`), deep botanical forest green (`#163D30`), crisp lime highlight (`#DAF69A`), and honest still-life photography of everyday belongings students actually misplace (earbuds, keys, notebooks, water bottles, chargers, canvas bags).
- **Surface Modes (`impeccable`):**
  - **Persuade** (`/`): Warm cream editorial hero with `"Lost doesn't mean gone."`, natural-light campus still-life photography, clear `"I lost something"` / `"I found something"` paths, 3-step explanation, clearly labeled illustrative product preview, and plainspoken trust & safety section. Zero algorithm weight tables on the homepage (methodology lives in `/help#matching`).
  - **Operate** (`/login`, `/register`, `/dashboard`, `/discover`, `/report/*`, `/claims/*`, `/messages`, admin portals): Calm, focused task completion with crisp 1px boundaries, single elevation declaration, strong input affordances, and clear empty/loading/error states.
- **Database & Service Unavailability UX (Section 14):**
  - Live diagnostic confirmed `https://lostlink-virid.vercel.app/api/config/public` returns `503 schema_not_migrated` because migrations have not yet been applied to the production database.
  - Student-facing UI must NEVER shout `"Database Setup Incomplete"` — it renders **`ServiceStatusNotice`** with calm copy: **"We're getting things ready. Please try again shortly."**, a **Try again** button, a **Campus support** link, and a subtle correlation ID (`ll_...`) for staff diagnostics. Detailed sanitized status (`schemaReady`, `institutionConfigured`, `emailConfigured`, `requestId`) stays inside `/api/health/ready`, `/api/config/public`, and `/platform-admin`.

---

## 2. Route-by-Route Transformation Plan (Zero URL Breaking Changes)

| Route(s) | Visual Shell | Planned Transformation | Phase |
| --- | --- | --- | --- |
| `/` | Public Editorial | Full redesign: warm cream canvas, Manrope display `"Lost doesn't mean gone."`, bespoke still-life photo, 3-step How It Works, illustrative preview, Trust & Safety, warm footer | **02b (Priority)** |
| `/login`, `/auth/login` | Auth Split-Screen | Split desktop (editorial photo + story left, clean un-nested OTP/password form right), keyboard-safe mobile, 6-slot OTP input, hardened `LOGIN_OTP` purpose & Turnstile fix | **02b / 03 (Priority)** |
| `/register`, `/auth/register`, `/auth/verify-college` | Auth Split-Screen | Short guided 3-step journey (1. Email/Method → 2. 6-slot OTP w/ paste/autofill/countdown → 3. Profile/Status), friendly `ServiceStatusNotice` on backend setup state | **02b / 03 (Priority)** |
| `/auth/forgot-password`, `/auth/reset-password`, `/auth/accept-invite` | Auth Split-Screen | Unified split-screen auth shell + token hashing & active-college guards (`M-7`) | **02b / 11** |
| `/about`, `/faq`, `/help`, `/contact`, `/privacy`, `/terms` | Public Editorial | Restyle onto warm cream/forest tokens; move deterministic matching transparency guide to `/help#matching` | **05** |
| `/onboarding/student` | Auth / Student | Expand onboarding fields (enrollment, department, program, year, campus) & IILM membership clarity | **04** |
| `/dashboard`, `/campus/[slug]/dashboard` | Student App | Consolidate into single workspace with collapsible desktop sidebar, real Found + Lost claims/matches, no duplicate sub-nav | **06** |
| `/discover`, `/items/[id]`, `/report/lost`, `/report/found` | Student App | Marketplace card grid with category fallbacks, server-side sorting/filters, full field persistence (`A-10`), user-scoped drafts, owner Edit/Custody/Resolve UI, fix `C-1` | **07** |
| `/matches` | Student App | Fix `MatchComparison` crash (`A-1`), plain-English match reasons, restore dismissed matches, fix client contracts | **08** |
| `/claims`, `/claims/[id]` | Student App | Fix `initiateHandover` (`A-3`) & admin claim 500 (`A-2`), unified state machine (`H-5`), `EVIDENCE_REQUESTED` enum, full action UI & proof gallery | **09** |
| `/messages`, `/notifications` | Student App | Reverse-chronological pagination (`A-18`), `?conversationId=` deep-link, failed-send retry, honest read states, wire notification preferences & fix `H-6` | **10** |
| `/profile`, `/settings` | Student App | Appearance (`light`/`dark`/`system`), security/MFA (`H-3`/`H-4`), re-auth account deletion (`M-12`), export | **11 / 13** |
| `/college-admin`, `/platform-admin`, `/college-admin/login`, `/platform-admin/login` | Admin Operations | Distinct high-density operations shells, `CollegeMembership.role` isolation (`C-2`), unblock `CAMPUS_SECURITY` (`A-4`), full table search/filters/pagination | **11** |
| `/offline` | Public PWA | Self-contained inline-styled offline fallback (`A-11`) + safe SW update prompt | **12** |

---

## 3. Lean Dependency Plan (React 18 / Next 15 / Tailwind 3 Safe)

Following `ponytail` (zero competing libraries, zero unnecessary lockfile churn):
- **Retain & Leverage:** `next@15.5.29`, `react@18.3.1`, `tailwindcss@3.4.14`, `lucide-react@1.66.0`, `clsx`, `tailwind-merge`, `class-variance-authority`, `zod@4.6.7`, `prisma@6.12.0`, `argon2@0.45.1`, `jose@6.2.14`, `resend`, `nodemailer`, `@supabase/supabase-js`.
- **Self-Hosted Fonts (Zero npm deps):** `Manrope`, `Inter`, and `Geist Mono` variable WOFF2 files bundled under `src/app/fonts/` and loaded via `next/font/local`.
- **Accessible Primitives Without Library Bloat:** Purpose-built WCAG 2.2 AA `Modal`, `BottomSheet`, `OtpInput`, `PasswordInput`, `ThemeToggle`, `ServiceStatusNotice`, `StatusBadge`, `EmptyState`, and `ConfirmDialog` implemented directly in TypeScript/Tailwind with full keyboard navigation, Tab/Shift+Tab focus traps, focus restoration, `Escape` handling, and `prefers-reduced-motion` support.
- **Do Not Add Unnecessarily:** Avoid adding overlapping animation frameworks (`framer-motion` + `gsap` + `aceternity` + `magic-ui`) or `storybook` until a concrete component justifies it.

---

## 4. Branch Transition Plan (Continuing Cleanly from Merged Phase 00 `c0cc6e3`)

1. `upgrade/01-architecture` (from `origin/main` `c0cc6e3`) — Dead-file pruning, shared `serviceStatus` + `requestId` correlation layer, `DESIGN.md`, `DESIGN_DIRECTION.md`, `COMPONENT_MANIFEST.md`.
2. `upgrade/02a-brand-system` (chained from `upgrade/01-architecture`) — `lostlink.` brand mark/wordmark/icons/manifest, self-hosted `Manrope` + `Inter` + `Geist Mono`, warm forest/lime/cream/sage semantic CSS tokens (`src/styles/tokens.css`), `light`/`dark`/`system` theme with no-FOUC script, bespoke editorial photography (`public/images/*.webp`), accessible primitives (`Modal`, `OtpInput`, `PasswordInput`, `ThemeToggle`, `ServiceStatusNotice`, `Button`, `Input`, `Select`, `Textarea`), and redesigned global shells (`Navbar`, `Footer`, `MobileBottomNav`).
3. `upgrade/02b-homepage-auth` (chained from `upgrade/02a-brand-system`) — Priority early visual review: complete Homepage (`/`) editorial redesign + split-screen Authentication redesign (`/login`, `/register`, `/auth/verify-college`, `/auth/forgot-password`, `/auth/reset-password`) + Phase 00 critical OTP & Turnstile security hardening (`H-1`, `H-2`, `H-7`, `M-2`).
4. Subsequent Phases (`04` through `15`) proceed strictly sequentially from merged `main` per `docs/upgrade/IMPLEMENTATION_TRACKER.md`.

---

## 5. Security Dependency Checklist (Enforced Before Public Launch)

- [ ] **C-1 (`ItemImage.objectKey` Private Evidence Exfiltration):** Phase 07/13 — remove `ItemImage` fallback in `/api/uploads/private` and validate `StoredFile` ownership in `item.service.ts`.
- [ ] **C-2 (`User.role` Cross-Tenant Escalation & PlatAdmin Demotion):** Phase 11 — move staff roles onto `CollegeMembership.role`, protect `PLATFORM_ADMIN`/`COLLEGE_ADMIN`, revoke sessions on suspend.
- [ ] **C-3 (`OutboxEvent` Missing RLS):** Phase 13 — add `OutboxEvent` to `prisma/supabase-rls.sql` + automated schema-vs-RLS parity test.
- [ ] **H-1 (OTP Purpose Confusion):** **Fixed immediately in `upgrade/02b-homepage-auth` (Phase 03 gate)** — require explicit `purpose` in `verifyEmailVerificationOTP` across all callers and lock `send-otp` to `LOGIN_OTP`.
- [ ] **H-2 (Non-Atomic OTP Attempt Race):** **Fixed immediately in `upgrade/02b-homepage-auth`** — atomic pre-comparison attempt increment inside `$transaction` / conditional SQL.
- [ ] **H-3 (Silent MFA Disable in `mfa/setup`):** Phase 03/11 — block re-setup while `mfaEnabled === true` without password + TOTP.
- [ ] **H-4 (Optional Admin MFA & `CAMPUS_SECURITY` OTP Bypass):** **Block `CAMPUS_SECURITY` from OTP immediately in `upgrade/02b-homepage-auth`**; enforce admin MFA enrollment in Phase 03/11.
- [ ] **H-5 (Claim/Handover Races & Handover OTP Brute-Force):** Phase 09 — DB partial unique indexes, `Item` row locks, unified state machine, persistent attempt cap.
- [ ] **H-6 (Cross-Tenant Reported-Message Leak):** Phase 10/11 — remove `sender.memberships` branch from `/api/admin/messages/reports`.
- [ ] **H-7 (Turnstile Bypass via Dummy `totpCode`):** **Fixed immediately in `upgrade/02b-homepage-auth`** — verify Turnstile before password check unless a valid signed server `mfaChallengeToken` is presented.
