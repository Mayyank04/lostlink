# LostLink Free-Tier Limitations & Resource Management

LostLink is designed to launch an initial eligible pilot for **IILM University, Greater Noida** with **zero additional monthly infrastructure cost**. Free infrastructure is strictly bounded — **this platform does not promise unlimited free usage**. Verify every provider's current pricing and fair-use terms before onboarding real students.

---

## 1. Provider Free-Tier Limits (Reference Baseline — Re-Verify Before Launch)

| Provider | Role | Typical Free-Tier Allowance | Key Operational Caveats |
| --- | --- | --- | --- |
| **Vercel Hobby** | Serverless Next.js Hosting | 100 GB bandwidth/mo, 1M edge requests/mo, daily Cron jobs only (minimum once per day on Hobby), 10s–60s function duration limits | **Non-commercial / personal use only.** Align Vercel Project Settings Node.js version to `24.x` LTS (matching `package.json`) and self-host fonts locally (`next/font/local`) to avoid `iad1` build cache/font-loader flakes. Review Vercel's Fair Use Policy before official institutional deployment; if university policy disallows Hobby, move to an institutional server (Docker) or paid/education hosting rather than evading restrictions. See [`VERCEL_DEPLOYMENT_RECOVERY.md`](./VERCEL_DEPLOYMENT_RECOVERY.md). |
| **Supabase Free** | Managed PostgreSQL + Object Storage + Realtime | 500 MB database storage, 1 GB file storage, 5 GB egress/mo, 200 concurrent Realtime connections, **projects pause after 7 days of inactivity** | **No automated daily backups on Free tier** — run manual weekly `pg_dump` backups (see [`IILM_LAUNCH_GUIDE.md`](./IILM_LAUNCH_GUIDE.md)). If a free project pauses, `/api/health/ready` and `/api/config/public` return an explicit `503 database_unavailable` state (with Retry UI on `/register`) instead of silently disabling buttons. Daily Vercel maintenance cron (`/api/cron/maintenance`) keeps the database active during term time. |
| **Resend Free** | Transactional Email (`mail.lostlink.cv`) | **100 emails/day** and **3,000 emails/month** | **Primary onboarding bottleneck.** Do NOT announce registration to 2,000 students on Day 1. Use controlled pilot batches (30–50 students/day) or administrator-reviewed Student ID approval. Ordinary match/claim/message updates use free in-app notifications instead of emails. |
| **Cloudflare Turnstile Free** | Bot Protection | Generous free tier (up to 1M challenges/month on standard free plan) | Requires client script from `challenges.cloudflare.com` (allowed in CSP). |

---

## 2. Built-In Application Quotas & Optimizations

To stay safely inside free-tier limits without degrading normal student usage, LostLink enforces configurable quotas (`src/lib/config/institution.ts` & `src/lib/auth/rateLimit.ts`):

| Resource | Default Configurable Limit | Enforcement Mechanism |
| --- | --- | --- |
| Active Reports per Student | `MAX_ACTIVE_REPORTS_PER_USER=10` | Checked atomically before `POST /api/items` |
| Images per Report | `MAX_IMAGES_PER_REPORT=3` | Enforced in UI uploader & server validation |
| Compressed Image Target | Max 1280px long edge, ~100–200 KB WebP/JPEG (`MAX_IMAGE_UPLOAD_MB=5` hard limit) | Client-side canvas compression + server byte/magic-byte check |
| Report Submissions Rate | 15 submissions / 10 min per user+IP | Atomic PostgreSQL `RateLimitBucket` |
| Auth / OTP Requests | 5 OTPs / 15 min per email, 60s resend cooldown, 10–15 logins / window | Atomic PostgreSQL `RateLimitBucket` (fail-closed) |
| Messages Rate | 20 messages / minute per user | Atomic PostgreSQL `RateLimitBucket` |
| Data Exports | 5 JSON exports / hour per user | Atomic PostgreSQL `RateLimitBucket` |
| Inline Matching Bound | Max 100 active opposite-type candidates per college | Bounded awaited execution inside `POST`/`PATCH /api/items` |
| List & Search Queries | Default 18–20 rows per request + cursor pagination (`nextCursor`) | Never loads entire table into browser |
| Messaging Polling | Supabase Realtime metadata broadcast + adaptive fallback that **pauses when tab is hidden** | Eliminates idle background function invocations |

---

## 3. Pilot Capacity Estimate (IILM University Greater Noida)

- **Storage (1 GB Supabase Free):** At ~150 KB average compressed photo and ~1.5 photos per report, 1 GB holds roughly **4,000–4,500 report images** before cleanup — easily covering multiple academic semesters when expired reports are cleaned up periodically.
- **Database (500 MB Supabase Free):** Text reports, matches, claims, messages, and audit rows average ~5–15 KB per report lifecycle — comfortably supporting **10,000+ item reports** with daily pruning of expired sessions, OTPs, and rate-limit buckets.
- **Email (100/day, 3,000/month Resend Free):** Supports **~60–80 new student OTP registrations + password resets per day**. Keep email notifications reserved for account verification, password recovery, and staff invitations — all ordinary item/match/claim/message alerts stay inside in-app notifications.

---

## 4. What Happens When a Quota Is Exhausted

- **Resend daily limit hit:** `src/lib/email/provider.ts` never fabricates success. During registration, the pending account is created safely and redirected to `/auth/verify-college?emailFailed=1` so the student can retry verification once the daily Resend window resets without being locked out (or register via administrator-reviewed Student ID verification). See [`REGISTRATION_TROUBLESHOOTING.md`](./REGISTRATION_TROUBLESHOOTING.md) and [`PRODUCTION_RECOVERY_GUIDE.md`](./PRODUCTION_RECOVERY_GUIDE.md).
- **Storage limit approached:** University administrators monitor **Stored Media Usage** and **Email Volume Estimate** directly inside `/college-admin` -> **Overview**.
- **Scaling path:** If IILM University or future partner universities exceed free limits, upgrade only the specific constrained tier (e.g., Resend Pro or Supabase Pro) with institutional approval — zero code changes required.
