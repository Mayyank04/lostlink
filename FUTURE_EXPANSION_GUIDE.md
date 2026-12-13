# Future Multi-University Expansion Guide

Although the initial `https://lostlink.cv` launch is intentionally focused exclusively on **IILM University, Greater Noida**, the underlying PostgreSQL schema, API authorization layer, and UI components retain complete multi-tenant support. Expanding to additional universities requires **configuration and controlled onboarding — not a schema or codebase rewrite**.

---

## 1. Multi-Tenant Architecture Already Built In

Every tenant-scoped entity already carries an indexed `collegeId` foreign key and server-side tenant isolation checks (`src/lib/auth/tenant.ts`):
- `College` (institution record, status `ACTIVE` / `PENDING` / `SUSPENDED`, custom slug)
- `CollegeEmailDomain` (one or more verified institutional domains per university)
- `Campus` & `CampusLocation` (multiple campuses and approved handover desks per university)
- `CollegeMembership` (verified student, moderator, campus security, and admin memberships per institution)
- `Item`, `Match`, `Claim`, `Conversation`, `AuditLog`, `UploadAsset` (strictly isolated per `collegeId`, verified by automated cross-tenant tests)

---

## 2. How to Activate Multi-University Mode

### Step 1: Flip the Feature Flags
In Vercel **Project Settings -> Environment Variables** (or `.env.local`), update:
```env
ENABLE_MULTI_UNIVERSITY=true
NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY=true
```
Redeploy the application.

### What Activates Automatically When Enabled
1. **Public Landing Page (`/`)**: Displays the Participating Institutions directory table and the "Bring LostLink to your college" onboarding section.
2. **Navigation & Footer**: Restores the **Colleges** link (`/colleges`) and `CollegeSwitcher` for multi-institution accounts.
3. **Institution Directory & Application Workflow (`/colleges` & `POST /api/colleges/request`)**: Re-enables public institution search and college onboarding applications (which require explicit Platform Administrator review — never auto-approved).
4. **Student Registration (`/register`)**: Allows students from any active institution to auto-match via their verified institutional domain or choose their institution for administrator-reviewed membership.
5. **Sitemap (`/sitemap.xml`)**: Automatically includes `/colleges`.

---

## 3. Controlled Onboarding Workflow for a New University

1. **Application**: A university representative submits an institution onboarding request at `/colleges` (or a Platform Administrator provisions the institution directly in `/platform-admin`).
2. **Verification**: A Platform Administrator verifies institutional identity and official email domain ownership out-of-band before approving the `College` record (`status: ACTIVE`).
3. **Administrator Invitation**: The Platform Administrator sends a single-use encrypted invitation (`POST /api/platform-admin/admins/invite`) to the designated university coordinator (`COLLEGE_ADMIN`).
4. **Campus & Desk Setup**: The invited University Administrator signs in (enables TOTP MFA), configures official campuses, buildings, and supervised handover desks in `/college-admin`, and assigns `CAMPUS_SECURITY` and `COLLEGE_MODERATOR` staff.
5. **Student Rollout**: Verified students register under their institution; cross-tenant authorization ensures students, reports, matches, claims, messages, and analytics remain strictly isolated between universities.

---

## 4. Infrastructure Scaling Checklist Beyond Single-Campus Pilot

Before onboarding multiple universities simultaneously:
- Upgrade **Resend** beyond the 100 emails/day free limit so concurrent institutional onboarding batches never hit rate limits.
- Upgrade **Supabase** to Pro (for automatic Point-in-Time Recovery backups, >500 MB database storage, >1 GB file storage, and no inactivity pausing).
- Upgrade **Vercel** to Pro (or deploy to dedicated institutional infrastructure) to satisfy commercial/multi-institutional hosting terms and unlock higher-frequency cron jobs if needed.
- Enforce TOTP MFA across all `PLATFORM_ADMIN` and `COLLEGE_ADMIN` accounts.
