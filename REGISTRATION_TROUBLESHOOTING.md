# LostLink — Student Registration Troubleshooting Guide

LostLink's registration page (`/register`) never silently disables the submit button. Whenever submission is blocked, an explicit banner above the form (with a **Retry** button for server/network errors) or the inline status bar directly above the submit button (`#register-disabled-reason`) states the exact condition.

---

## 1. Quick Diagnostic: Check Public Configuration First

Open or curl:
```bash
curl -s https://lostlink.cv/api/config/public
```

Expected healthy response for IILM University launch mode:
```json
{
  "status": "ready",
  "statusMessage": null,
  "registrationOpen": true,
  "multiUniversityEnabled": false,
  "defaultInstitutionSlug": "iilm-greater-noida",
  "defaultInstitution": {
    "id": "...",
    "name": "IILM University, Greater Noida",
    "shortName": "IILM",
    "slug": "iilm-greater-noida",
    "emailDomains": ["iilm.edu"]
  },
  "turnstileEnabled": false,
  "turnstileMisconfigured": false
}
```

---

## 2. Configuration State Reference (`/register`)

| Status Banner on `/register` | `/api/config/public` Status | Root Cause | Operator Fix |
| --- | --- | --- | --- |
| **"University Configuration Not Initialized"** | `institution_not_initialized` (`200`) | No active `College` record exists matching `DEFAULT_INSTITUTION_SLUG=iilm-greater-noida` (or it is archived/suspended). | Run `npm run db:repair-iilm` against the production database, then run `npm run doctor`. |
| **"Database Setup Incomplete"** | `schema_not_migrated` (`503`) | Prisma migrations have not been applied to the production database. | Run `npm run db:migrate:deploy && npm run db:migrate:status` using `DIRECT_URL`. |
| **"Database Temporarily Unavailable"** | `database_unavailable` (`503`) | Supabase project is paused, `DATABASE_URL` is wrong, or pooler `:6543` has connectivity errors. | Restore Supabase project if paused, verify `DATABASE_URL` in Vercel (`?pgbouncer=true&connection_limit=1&sslmode=require`), and run `npm run doctor`. |
| **"Student Registration Paused"** | `registration_closed` (`200`) | `PlatformSettings.openRegistration` is `false`. | Sign in at `/platform-admin/login` -> **Platform Settings** -> re-enable student registration. |
| **"Human verification keys are partially configured"** | `turnstileMisconfigured: true` | Only `NEXT_PUBLIC_TURNSTILE_SITE_KEY` OR only `TURNSTILE_SECRET_KEY` is set in Vercel. | Set **both** Cloudflare Turnstile keys consistently (for hostname `lostlink.cv`), or unset **both** if intentionally disabled for pilot. |
| **"Unable to Reach LostLink Servers"** | Network error / offline | Browser offline or stale Service Worker cache from an older deploy. | Click **Retry Loading Configuration** or reload once to activate the `lostlink-static-v2` Service Worker. |

---

## 3. Student Registration Modes & Common User Errors

### Method A: University Email (`registrationMode: "university_email"`)
- **Required fields:** Full name (min 2 chars), approved university email (e.g. `@iilm.edu` once approved by IILM IT), password (min 8 chars), matching confirm password, Terms & Privacy acknowledgement, and Turnstile challenge (if enabled).
- **If domain shows "Not an approved university domain":**
  - Either the student used a personal email (`@gmail.com`) -> click **Switch to "No University Email" (Admin Review)**.
  - Or `iilm.edu` is still in `PENDING_VERIFICATION` -> an authorized Platform Admin must approve the domain in `/platform-admin` (or run `APPROVE_IILM_DOMAINS=true npm run db:repair-iilm` after IILM IT confirms the domain).
- **What happens next:** LostLink emails a 6-digit HMAC-protected OTP and redirects to `/auth/verify-college`. Once verified, the student's IILM membership becomes `VERIFIED`.

### Method B: No University Email (`registrationMode: "manual_review"`)
- **Required fields:** Full name, personal email address, **Student Enrollment Number** (required, min 3 chars), password, confirm password, Terms & Privacy acknowledgement, and Turnstile challenge (if enabled).
- **If the student types an approved university email in Method B:** The UI immediately displays a notice suggesting **Switch to University Email Registration**, and the backend explicitly returns `400 USE_UNIVERSITY_EMAIL_MODE` instead of silently changing workflows.
- **What happens next:**
  1. LostLink sends a 6-digit OTP to verify ownership of the personal email (`/auth/verify-college?mode=manual`).
  2. After email verification, the account stays in **`PENDING` campus membership** status — private campus listings, reporting, and messaging remain locked until an authorized IILM administrator approves the Student Enrollment Number in `/college-admin -> Students`.

---

## 4. Email Delivery Failure & Pending Account Recovery

LostLink separates **account creation**, **email verification**, and **campus membership approval** so a temporary email outage never permanently traps a student:

1. **Email fails during registration (e.g., Resend quota hit or `mail.lostlink.cv` DNS pending):**
   - `POST /api/auth/register` creates the unverified account cleanly and returns `201` with `emailDispatched: false` and `redirectTo: "/auth/verify-college?email=...&emailFailed=1"`.
   - `/auth/verify-college` displays a clear recovery banner allowing the student to click **Resend Verification Code** once email delivery is restored (subject to a 60-second cooldown and rate limits).
2. **Student retries `/register` after an expired OTP or earlier delivery failure:**
   - If the student submits the **same email and matching password** for an unverified account whose prior OTP has **expired** (or was never created), the backend safely reuses the pending account and dispatches a fresh OTP (`recovered: true`).
   - If an unexpired OTP is **still active**, the backend returns `409 PENDING_VERIFICATION_EXISTS` with a direct link to `/auth/verify-college` so the student can enter or resend their code without creating duplicate accounts.
   - If the account is already verified, the backend returns `409` directing the student to `/login` or `/auth/forgot-password`.

---

## 5. Footer Showing `"Select Institution"`?

The old placeholder `"Select Institution"` has been completely removed from `AuthContext`, `Footer`, and `Navbar`. If you still see `"Select Institution"` on a live URL:
1. Confirm the latest commit has been deployed to Vercel Production.
2. Perform a hard reload (`Cmd+Shift+R` / `Ctrl+Shift+R`) so your browser upgrades from the old Service Worker to `lostlink-static-v2`.
3. Check `https://lostlink.cv/api/config/public` — if `status` is not `"ready"`, follow [`PRODUCTION_RECOVERY_GUIDE.md`](./PRODUCTION_RECOVERY_GUIDE.md).
