# LostLink — Free-Tier Quotas, Terms & Operational Limitations

This document records the verified free-tier limits and licensing terms (verified against official provider documentation in 2026) for the recommended zero-fixed-cost Vercel pilot stack, along with concrete upgrade triggers as student adoption grows.

LostLink does **not** silently upgrade any provider to a paid plan and does **not** weaken security checks (such as disabling OTP verification) to work around provider quotas.

---

## 1. Provider Free-Tier Summary

| Service | Free Plan | Key Verified Quotas & Limits | Licensing / Usage Eligibility |
| --- | --- | --- | --- |
| **Vercel** | **Hobby** (`$0/mo`) | 1M Fluid/Serverless invocations/mo; 4 active CPU-hours/mo; 360 GB-hours/mo memory; 100 GB Fast Data Transfer/mo; max function duration 300s; **Cron jobs strictly max 1× per day** (timing jitter within the hour on Hobby) | **Personal, non-commercial use only.** Suitable for an individual student/faculty prototype or academic pilot. Official university-wide institutional operation requires **Vercel Pro** (or an approved educational/non-profit sponsorship). |
| **Neon PostgreSQL** | **Free** (`$0/mo`) | 1 GB storage per project; 100 compute-unit (CU) hours/mo per project; scales to zero after **5 minutes** of inactivity (~300–800 ms cold wake latency); 5 GB egress/mo; limited Point-in-Time Restore (PITR) history (6 hours / up to 1 GB change history) | Commercial & institutional pilots permitted within quota. No guaranteed SLA or long-term automated backup retention on Free. |
| **Supabase Storage** | **Free** (`$0/mo`) | 1 GB file storage per project; 10 GB egress/org/month (5 GB cached + 5 GB uncached); max 2 free active projects per org; **projects automatically pause after 7 consecutive days of database/API inactivity** | Permitted for pilots; no SLA on Free tier. |
| **Resend** | **Free** (`$0/mo`) | **100 emails/day** and **3,000 emails/month**; 1 verified custom sending domain; 2 requests/sec rate limit | Permitted for pilots; **requires a verified custom domain** to email arbitrary student addresses (sandbox `onboarding@resend.dev` cannot deliver to students). |

---

## 2. How LostLink Is Engineered to Stay Within Free Quotas

1. **Bounded Inline Serverless Matching**: Matching runs deterministically inside the awaited `POST /api/items` request against capped candidate slices (max 200 opposite-type open reports per college), avoiding continuous polling loops, dedicated worker VMs, or high-frequency cron jobs.
2. **Daily Hobby-Compliant Maintenance Cron**: `vercel.json` schedules `/api/cron/maintenance` once per day (`0 3 * * *` UTC) to purge expired sessions, verification tokens, password resets, expired rate-limit buckets, stale handover challenges, and orphaned uploads, and to drain any fallback queued matching jobs.
3. **Direct-to-Storage Uploads + Client Compression**: `PhotoUploader.tsx` resizes images client-side (max 1600 px, JPEG/WebP re-encoding that also strips EXIF/GPS metadata) and uploads directly from the browser to Supabase Storage via short-lived signed upload URLs (`/api/uploads/presign`), keeping file bytes out of Vercel Function bodies and minimizing storage usage (typical compressed photo: ~150–350 KB, allowing ~2,500–5,000 photos per 1 GB).
4. **Visibility-Aware Messaging Polling**: The messaging UI pauses polling completely when the browser tab is hidden (`document.visibilityState === 'hidden'`) and uses cursor pagination (`?cursor=...`), avoiding idle Vercel function invocations and unnecessary Neon wake-ups.
5. **Pooled Connections & Singleton Prisma Client**: Serverless instances reuse one global `PrismaClient` instance through Neon's `-pooler` endpoint (`?connection_limit=5`) to prevent connection exhaustion under concurrent traffic.
6. **Configurable Per-Account & IP Rate Limits**: Atomic PostgreSQL rate limits (`RateLimitBucket`) protect OTP dispatch, login attempts, password resets, uploads, and contact forms against abuse and quota exhaustion.

---

## 3. Practical Capacity & Bottlenecks

### Primary Free-Tier Bottleneck: Email Volume (Resend Free: 100 emails/day)
- **What this means in practice**: During a fresh campus launch day (e.g., orientation week when 500 students try to register on the same afternoon), Resend's free cap of **100 emails/day** will be hit after ~80–100 student registrations/OTP requests.
- **How LostLink handles exhaustion safely**: When Resend returns HTTP `429` or quota failure, LostLink **never** pretends the email was sent and **never** falls back to a fixed OTP. It returns a clear user-facing `503` message advising the user to retry later or contact campus IT.
- **Recommended mitigation for >100 daily signups**:
  - **Option A (Zero extra vendor cost if campus IT cooperates)**: Switch `EMAIL_PROVIDER=smtp` and connect your university's official institutional SMTP relay (Google Workspace / Microsoft 365 relay / campus mail server).
  - **Option B**: Upgrade Resend to Pro (`$20/mo` for 50,000 emails/month) or use Amazon SES (`$0.10` per 1,000 emails).

### Secondary Bottleneck: Neon Scale-to-Zero Cold Starts
- After 5 minutes without traffic, Neon suspends compute. The first request after an idle period incurs ~0.5–1.5 s latency while the database wakes up. LostLink handles this cleanly without crashing, and subsequent requests execute normally.

### Tertiary Bottleneck: Storage (1 GB) & Backups
- At ~250 KB average compressed photo size, 1 GB holds roughly **3,500–4,000 images** before older closed/archived report media should be purged or storage upgraded (Supabase Pro `$25/mo` includes 100 GB, or Cloudflare R2 Free includes **10 GB/month storage** and **zero egress fees** via the built-in `STORAGE_PROVIDER=r2` adapter!).
- Free-tier Neon does **not** provide 30-day enterprise backup retention. For real institutional deployments, schedule periodic logical `pg_dump` exports (via `DIRECT_URL`) from an authorized campus administrator machine or upgrade Neon to a plan with longer PITR retention.

---

## 4. When to Upgrade Off Free Tiers

| Trigger | Recommended Upgrade |
| --- | --- |
| Transitioning from a personal/student pilot to an official university-operated service | **Vercel Pro** (or Vercel Education/Non-Profit program) |
| Consistently > 80–100 registration/OTP/reset emails per day | University SMTP relay (`EMAIL_PROVIDER=smtp`) or **Resend Pro** |
| Database storage approaching 800 MB, > 80 CU-hrs/month, or need > 6-hour PITR | **Neon Launch / Scale** |
| Image storage approaching 800 MB or egress approaching 8 GB/month | Switch `STORAGE_PROVIDER=r2` (Cloudflare R2: 10 GB free, zero egress) or upgrade **Supabase Pro** |
