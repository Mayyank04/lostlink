# LostLink Architecture

## 1. Authoritative Architectural Decisions (Section 6)

To avoid maintaining two competing backends or invalidating user ownership records, LostLink standardizes on **one authoritative database/migration strategy** and **one authoritative authentication system**:

1. **Single Database & Migration Strategy — Prisma 6.12 + PostgreSQL (Supabase-Compatible)**
   - **Why retained:** All 33 models, 28 automated test suites, repositories, transactions, and atomic rate-limiting queries are cleanly typed and integrated with Prisma Client.
   - **Serverless connection safety:** `src/lib/db.ts` reuses a singleton `PrismaClient` per warm serverless instance, connecting via Supabase Transaction Pooler (`DATABASE_URL`, port `6543`) for runtime queries and `DIRECT_URL` (port `5432`) for migrations.
   - **Defense-in-depth with Supabase:** `prisma/supabase-rls.sql` enables and forces deny-by-default Row-Level Security on every table and revokes `anon`/`authenticated` PostgREST table grants. Every Next.js API route enforces server-side tenant isolation (`src/lib/auth/tenant.ts`) so privileged Prisma connections cannot cross institution boundaries.

2. **Single Authentication System — Hardened Database-Backed JWT + Argon2id + HMAC OTP + TOTP MFA + Google OAuth (PKCE)**
   - **Why retained:** Migrating password hashes out of Argon2id into an external auth table risks incompatible hashes and fractured user foreign keys across `Item`, `Claim`, `Conversation`, `AuditLog`, and `CollegeMembership`.
   - **Equivalent production controls implemented:**
     - Argon2id password hashing (`src/lib/auth/password.ts`)
     - Database-backed sessions (`Session` table) checked on every authenticated API request so account suspension, role changes, password resets, and deletion immediately revoke all sessions (`src/lib/auth/session.ts`)
     - Cryptographically random 6-digit OTPs hashed with server-side HMAC-SHA256 (`OTP_HMAC_SECRET`), bound to purpose/email/institution, with single-use atomic consumption and attempt limits (`src/lib/auth/emailVerification.ts`)
     - RFC 6238 TOTP MFA (`src/lib/auth/mfa.ts`) with AES-256-GCM encrypted secrets and single-use SHA-256 recovery codes
     - Google OAuth 2.0 + PKCE (`S256`) (`src/app/api/auth/google/*`) with strict institutional membership validation
     - Cloudflare Turnstile server-side bot verification (`src/lib/security/turnstile.ts`)

---

## 2. System Topology

```mermaid
flowchart LR
  Browser["Mobile / Desktop PWA\n(lostlink.cv)"] -->|HTTPS + HttpOnly Cookie| Next["Vercel Serverless\nNext.js 15 App Router"]
  Next -->|Prisma Pooled :6543| PG["Supabase PostgreSQL\n(33 Tables + pg_trgm + RLS)"]
  Next -->|Presigned Grants & Signed URLs| Storage["Supabase Storage\n(Public & Private Buckets)"]
  Next -->|HTTPS API| Resend["Resend Transactional Email\n(mail.lostlink.cv)"]
  Next -->|Broadcast Signal Only| RT["Supabase Realtime\n(Fallback: Adaptive Polling)"]
  Next -->|Server Verify| CF["Cloudflare Turnstile"]
  Cron["Vercel Daily Cron\n(0 3 * * *)"] -->|CRON_SECRET| Next
```

---

## 3. University-First Scope With Multi-Tenant Preservation

- Every tenant-scoped model (`Campus`, `Item`, `Claim`, `Conversation`, `CollegeMembership`, `CollegeEmailDomain`, `AuditLog`, `UploadAsset`) carries a mandatory `collegeId` foreign key and composite indexes.
- `src/lib/config/institution.ts` controls launch scope via `DEFAULT_INSTITUTION_SLUG=iilm-greater-noida` and `ENABLE_MULTI_UNIVERSITY=false`:
  - Public college applications (`POST /api/colleges/request`) return `403` while multi-university expansion is disabled.
  - Student registration and landing pages automatically bind to the active university without college-picker friction.
  - Flipping `ENABLE_MULTI_UNIVERSITY=true` activates the full multi-university directory and onboarding workflow without schema changes.

---

## 4. Serverless Matching & Search Engine

- **Zero background daemon required:** When a student creates (`POST /api/items`) or edits (`PATCH /api/items/[id]`) an active report, `triggerMatchingEngineForItem()` runs as a bounded, awaited serverless operation (capped at `MAX_INLINE_CANDIDATES = 100` active opposite-type items within the same `collegeId`).
- **7 Tunable Deterministic Factors (100 Points Total):**
  - Item Category: **20%**
  - Item Name, Synonyms & Typo Tolerance (Levenshtein + Sørensen–Dice): **20%**
  - Public Description Overlap: **15%**
  - Campus & Building Proximity: **15%**
  - Lost-to-Found Chronological Window: **10%**
  - Brand / Manufacturer: **10%**
  - Color & Alias Family: **10%**
- **Privacy guarantee:** Matching evaluates strictly public item metadata and never reads or exposes `PrivateEvidence` or `finderQuestions`.
- **Search & Pagination:** `/api/items` supports PostgreSQL `pg_trgm` GIN indexes (`Item_name_trgm_idx`, `Item_description_trgm_idx`), cursor pagination (`nextCursor`), color/category/date/custody/`RECENTLY_RESOLVED` filtering, and relevance sorting.

---

## 5. Messaging, Notifications & PWA Caching Contract

- **Messaging:** Database-backed conversations (`Conversation`, `ConversationParticipant`, `Message`) authorized per participant. `src/lib/realtime/supabaseRealtime.ts` broadcasts lightweight metadata-only signals (`new_message` — never private message text) when Supabase Realtime env keys are configured, and automatically falls back to visibility-aware adaptive polling (pauses when `document.hidden === true`).
- **PWA Service Worker (`public/sw.js`):**
  - Caches **only** static public assets (`/offline`, `/icon.svg`, `/icons/*`, `/_next/static/*`).
  - **Explicitly bypasses** all `/api/*`, `/dashboard`, `/discover`, `/items`, `/report`, `/matches`, `/claims`, `/messages`, `/notifications`, `/profile`, `/college-admin`, `/platform-admin`, `/auth`, and private signed storage URLs.
  - Listens for `CLEAR_USER_CACHE` dispatched by `AuthContext.logout()` to purge runtime caches immediately on sign-out.
- **Timezone Consistency:** All database timestamps are stored in UTC; UI display helpers (`src/lib/utils/datetime.ts` and `src/lib/utils.ts`) render dates/times consistently in `Asia/Kolkata` (IST).
