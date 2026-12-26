# LostLink Administrator Setup and Operations Guide

LostLink separates student access, university operations, and platform governance into three dedicated login portals and four privileged roles. There are no default administrator passwords, no public HTTP bootstrap endpoints, and no automatic role promotions based on email domain.

## Portal and role matrix

| Role | Login portal | Scope and permissions |
| --- | --- | --- |
| `PLATFORM_ADMIN` | `/platform-admin/login` | Global governance, university activation, official email domain verification, college admin invitations, system settings (`maintenanceMode`, `openRegistration`, match thresholds), platform health, and global audit logs. |
| `COLLEGE_ADMIN` | `/college-admin/login` | Executive administration for one assigned institution (for example IILM University, Greater Noida): student membership approvals, staff role assignment, campus and building CRUD, handover desk approval, report/message moderation, claim adjudication, disputes, and campus audit logs. |
| `COLLEGE_MODERATOR` | `/college-admin/login` | Campus report and message moderation, pending student review, and claim review within the assigned institution. Cannot alter executive campus settings or assign `COLLEGE_ADMIN` roles. |
| `CAMPUS_SECURITY` | `/college-admin/login` | Dedicated 4-tab Campus Security and Custody Desk console: overview, desk custody inventory intake, handover queue, and 6-digit handover code verification. Private ownership proof and raw handover OTPs remain redacted in API responses. |

Privileged roles are scoped per institution via `CollegeMembership.role`. A `COLLEGE_ADMIN` at one university receives `403 Forbidden` if attempting to read or mutate records belonging to another institution.

## Step 1: Bootstrap the first Platform Administrator (CLI only)

Run `npm run admin:bootstrap` from a trusted operator terminal with production `DATABASE_URL` exported. The CLI prints the sanitized database target host (`host:port/database`), requests interactive confirmation before writing, masks password entry in raw TTY mode, requires at least 12 characters with mixed case and digits, and writes an immutable `AuditLog` entry.

```bash
# Create a new Platform Administrator account
npm run admin:bootstrap -- \
  --email platform-admin@domain.com \
  --create \
  --name "Primary Platform Admin"

# Or promote an existing verified active account (automatically revokes prior sessions)
npm run admin:bootstrap -- --email existing-verified@domain.com
```

Additional break-glass CLI operations:

```bash
# Reset a Platform Administrator password and revoke all active sessions
npm run admin:bootstrap -- --email platform-admin@domain.com --reset-password

# Immediately revoke all active sessions for a compromised account
npm run admin:bootstrap -- --email platform-admin@domain.com --revoke-sessions
```

## Step 2: Provision IILM University administrators and security desk staff

### Option A: Email invitation from `/platform-admin` (preferred once Resend DNS is verified)

1. Sign in at `https://lostlink.cv/platform-admin/login`.
2. Open **Institutions -> IILM University, Greater Noida -> Invite Administrator**.
3. Enter the authorized IILM coordinator's email and select `COLLEGE_ADMIN`, `COLLEGE_MODERATOR`, or `CAMPUS_SECURITY`.
4. LostLink stores only a SHA-256 hash of the 72-hour single-use token and sends the acceptance link (`/auth/accept-invite?token=...`).
5. The coordinator sets a strong password, receives a verified IILM membership, and signs in at `https://lostlink.cv/college-admin/login`.

### Option B: Authorized CLI provisioning (`npm run admin:college`)

Use the CLI for initial setup or if transactional email delivery is temporarily unavailable:

```bash
# Provision primary IILM University Administrator
npm run admin:college -- \
  --email coordinator@iilm.edu \
  --college iilm-greater-noida \
  --role COLLEGE_ADMIN \
  --create \
  --name "IILM Campus Coordinator"

# Provision Campus Security handover desk operator
npm run admin:college -- \
  --email security.desk@iilm.edu \
  --college iilm-greater-noida \
  --role CAMPUS_SECURITY \
  --create \
  --name "Main Gate Security Desk"

# Provision Campus Moderator
npm run admin:college -- \
  --email moderator@iilm.edu \
  --college iilm-greater-noida \
  --role COLLEGE_MODERATOR \
  --create \
  --name "Student Affairs Moderator"
```

## Step 3: Mandatory TOTP MFA and Sudo Mode rollout sequence

LostLink enforces mandatory TOTP two-factor authentication for `PLATFORM_ADMIN` and `COLLEGE_ADMIN` accounts in production when `REQUIRE_ADMIN_MFA=true`, plus a 15-minute signed step-up Sudo Mode confirmation (`POST /api/auth/reauthenticate` verifying password plus current TOTP code) on high-risk administrative actions.

Follow this exact sequence during initial launch so you do not lock yourself out before enrolling your authenticator:

1. Keep `REQUIRE_ADMIN_MFA=false` only for the initial 10-minute bootstrap window.
2. Sign in on the canonical domain (`https://lostlink.cv/platform-admin/login` and `https://lostlink.cv/college-admin/login`). Session cookies do not cross between `lostlink-virid.vercel.app` and `lostlink.cv`.
3. Open `/profile -> Security -> Enable Two-Factor Authentication`.
4. Scan the TOTP QR code with Google Authenticator, 1Password, Authy, or Apple Passwords, verify the 6-digit code, and store all 8 single-use recovery codes in an encrypted password manager.
5. Repeat Step 3 and Step 4 for every provisioned `PLATFORM_ADMIN` and `COLLEGE_ADMIN` account.
6. Set `REQUIRE_ADMIN_MFA=true` in **Vercel Project Settings -> Environment Variables (Production)** and redeploy.
7. Run `npm run doctor -- --prod` and confirm the **Administrator MFA Policy** check reports `PASS`.

Note: Privileged staff accounts cannot sign in via passwordless student OTP or Google OAuth. They must authenticate using password plus TOTP on `/college-admin/login` or `/platform-admin/login`.

## Step 4: Configure IILM University domains, campuses, and handover desks

### Approve official student email domains (only after written IILM IT confirmation)

Initial production setup (`npm run db:repair-iilm`) creates `iilm.edu` with status `PENDING_VERIFICATION` so unconfirmed domains never grant automatic student membership.

Once IILM University IT confirms official student email domains in writing:

1. Sign in at `/platform-admin/login`.
2. Open **Institutions -> IILM University, Greater Noida -> Email Domains**.
3. Approve only the confirmed domain(s), or add the exact confirmed student subdomain(s) and mark them `VERIFIED`.

### Enter real Greater Noida campus buildings and staffed handover desks

Starter locations created by `npm run db:repair-iilm` are generic location categories with `hasDesk: false`. Before onboarding students:

1. Sign in at `/college-admin/login` as `COLLEGE_ADMIN`.
2. Open **Campuses & Locations**.
3. Update the Greater Noida Campus address, official desk hours, and contact email.
4. Add or edit real approved campus buildings and common areas (never add private hostel room numbers).
5. Enable **Official Handover Desk (`hasDesk: true`)** only on staffed, approved locations such as the Main Gate Security Desk or Student Affairs Lost and Found Office.

## Step 5: Daily university operations checklist

- **Pending Students:** Review manual enrollment requests (`No University Email` path) against official student records and approve or reject them. Rejected students receive a clear status update and remain blocked from campus feeds.
- **Moderation Queue:** Review flagged listings and reported messages. Suspend abusive accounts immediately (suspension revokes all active sessions atomically).
- **Claims and Disputes:** Review escalated claims where ownership is contested, request supplemental private evidence when needed, and resolve disputes through the transactional claim state machine.
- **Custody Desk (`CAMPUS_SECURITY`):** Log physical items dropped off at the desk, locate approved claims in the handover queue, and enter the student's 6-digit handover confirmation code in person to mark the item `RETURNED`.
- **Health and Free-Tier Quotas:** Check storage volume and email volume estimates weekly in `/college-admin` and `/platform-admin` to stay within Supabase (500 MB database, 1 GB storage) and Resend (100 emails/day, 3,000/month) free-tier limits.

## Troubleshooting administrator access

| Symptom | Cause and resolution |
| --- | --- |
| `403 MFA_REQUIRED` on admin API calls | `REQUIRE_ADMIN_MFA=true` is active before TOTP was enrolled. Visit `/profile` to enroll TOTP MFA, or have a Platform Admin verify MFA status. |
| Sudo reauthentication prompt keeps appearing | Sudo tokens expire after 15 minutes for high-risk mutations. Enter your current password and fresh 6-digit TOTP code (never reuse the exact same 30-second TOTP step twice). |
| Cannot sign in at `/college-admin/login` | Account lacks a verified `COLLEGE_ADMIN`, `COLLEGE_MODERATOR`, or `CAMPUS_SECURITY` membership for IILM. Verify with `npm run doctor -- --prod` or run `npm run admin:college`. |
| Lost authenticator device | Sign in using one of your 8 saved single-use recovery codes, then rotate MFA or revoke sessions via `npm run admin:bootstrap -- --email <email> --revoke-sessions`. |
