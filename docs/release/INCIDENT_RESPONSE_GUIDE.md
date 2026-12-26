# LostLink Incident Response Guide

This guide covers detection, containment, secret rotation, recovery, and post-incident auditing for LostLink at IILM University, Greater Noida (`https://lostlink.cv`).

## Severity tiers

| Severity | Definition | Response target |
| --- | --- | --- |
| `SEV-1` | Confirmed credential leak, unauthorized access to private evidence or student PII, cross-tenant data exposure, or complete production outage. | Immediate containment (under 15 minutes): freeze writes, revoke affected credentials, rotate compromised secrets, and notify the IILM coordinator. |
| `SEV-2` | Broken OTP delivery, failed image uploads, claim/handover errors, or elevated `5xx` responses affecting core campus flows. | Triage within 1 hour: verify `/api/health/ready`, Resend, and Supabase status; roll back bad release if code-related. |
| `SEV-3` | Minor UI bug, non-blocking warning, or isolated single-account issue with workaround available. | Log in `docs/upgrade/BUG_TRACKER.md`, fix on a dedicated branch, and ship through normal PR verification. |

## Forensic correlation and monitoring signals

LostLink includes three built-in observability mechanisms without requiring paid monitoring tools:

1. **Request correlation IDs (`X-Request-Id`):** Readiness, public config, and error responses return a unique `requestId` (for example `ll_be926d16`) both in the JSON payload and `X-Request-Id` header. Ask students or staff reporting an error for the reference ID shown in the banner and search Vercel Runtime Logs for that exact ID.
2. **Structured redacted logs (`src/lib/logger/index.ts`):** Server errors emit JSON entries with automatic redaction of passwords, OTP codes, session tokens, Bearer headers, database passwords, Resend keys, and private evidence keys.
3. **Immutable `AuditLog` table:** Every authentication event, admin bootstrap, role change, domain approval, suspension, moderation action, claim transition, and handover confirmation is stored in `AuditLog` and viewable in `/platform-admin` and `/college-admin`.

## Immediate containment playbooks

### Playbook 1: Emergency student write freeze (`maintenanceMode`)

If an active bug or abuse wave threatens data integrity, freeze all student write operations while keeping administrator portals accessible:

1. Open `/platform-admin/login -> Settings`, toggle **Maintenance Mode** to `true`, and confirm with Sudo reauthentication.
2. If the UI is unreachable, run against `DIRECT_URL`:
   ```bash
   psql "$DIRECT_URL" -c "UPDATE \"PlatformSetting\" SET value = 'true', \"updatedAt\" = NOW() WHERE key = 'maintenanceMode';"
   ```
3. Verify `GET https://lostlink.cv/api/config/public` returns `"maintenanceMode": true` and `"registrationReady": false`.

### Playbook 2: Compromised student or administrator account

- **Student account:** Suspend the account in `/college-admin -> Students` (or `/platform-admin -> Users`). Suspension deletes all active `Session` rows for that user in the same transaction, forcing immediate sign-out on the next request.
- **Administrator account:**
  ```bash
  # Revoke all active sessions immediately
  npm run admin:bootstrap -- --email compromised-admin@domain.com --revoke-sessions

  # Force password reset (revokes sessions and writes AuditLog entry)
  npm run admin:bootstrap -- --email compromised-admin@domain.com --reset-password
  ```
  If the admin's TOTP secret or recovery codes may have been exposed, have them sign in with the new password and re-enroll MFA immediately, or demote/suspend the account in `/platform-admin`.

### Playbook 3: Secret rotation and side effects

Generate every replacement secret independently with `openssl rand -hex 32`. Update **Vercel Project Settings -> Environment Variables (Production)** and redeploy so serverless functions pick up the new value.

| Secret | Rotation impact | Required follow-up |
| --- | --- | --- |
| `AUTH_SECRET` | Immediately invalidates every active student and admin session cookie (`lostlink_session` and `lostlink_sudo`). | Safe for emergency containment; users sign in again with zero data loss. |
| `OTP_HMAC_SECRET` | Invalidates currently unexpired 5-minute OTP codes. | Low impact; users click **Resend code** to receive a fresh OTP. |
| `CRON_SECRET` | Rejects scheduled `/api/cron/maintenance` calls until Vercel syncs the updated env var. | Trigger a fresh deployment after updating `CRON_SECRET` and verify with `curl -H "Authorization: Bearer $CRON_SECRET" https://lostlink.cv/api/cron/maintenance`. |
| `RESEND_API_KEY` | Old sending key stops working once revoked in Resend dashboard. | Create a new sending-only key in Resend, update Vercel, redeploy, and revoke the old key. |
| `SUPABASE_SERVICE_ROLE_KEY` | Rotated inside Supabase Project Settings -> API. | Update Vercel immediately and redeploy; test private signed URLs on `/claims/[id]`. |
| `EVIDENCE_ENCRYPTION_KEY` | **BREAKING without data migration:** Existing encrypted `PrivateEvidence`, `Claim.handoverCode`, and `User.mfaSecret` rows will fail decryption if overwritten blindly. | Never rotate casually. If compromised, enable `maintenanceMode`, take a verified `npm run db:backup`, test an offline re-encryption script (decrypt with old key, encrypt with new key inside a transaction) on a restored staging copy first, then apply during a maintenance window. |

### Playbook 4: Transactional email or Resend quota outage

Resend's free tier allows 100 emails/day and 3,000 emails/month. If the daily allowance is exhausted or Resend reports a delivery incident:

1. Confirm the issue in **Resend Dashboard -> Logs** and Vercel Runtime Logs.
2. Never disable email verification or enable `AUTH_SANDBOX_MODE` in production.
3. For a campus pilot exceeding 100 emails/day, stagger student invitation batches across days or temporarily pause new registrations (`openRegistration = false` in `/platform-admin -> Settings`) until the daily quota window resets.
4. If Resend has an extended outage, configure an authorized institutional SMTP relay (`EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`) in Vercel Production and redeploy.

### Playbook 5: Accidental PII exposure or prohibited upload takedown

If a student accidentally uploads an unredacted government ID, bank card, or sensitive personal information:

1. Archive or remove the report immediately in `/college-admin -> Moderation`.
2. Delete the underlying object from Supabase Storage (`lostlink-media` or `lostlink-private-evidence`) and remove its `StoredFile` metadata row so cached or signed URLs stop resolving.
3. Verify `/api/items/[id]` no longer exposes the image and record the incident in the campus moderation audit notes.

### Playbook 6: Bad code deployment

If a newly deployed release causes runtime errors or regressions, follow [`ROLLBACK_GUIDE.md`](./ROLLBACK_GUIDE.md) to execute a sub-minute Vercel Instant Rollback before debugging on a branch.

## Post-incident review

Within 48 hours of closing any `SEV-1` or `SEV-2` incident, record:

- Exact UTC timeline (detection, containment, resolution).
- Root cause and affected `X-Request-Id` / `AuditLog` evidence.
- Regression test or operational guardrail added to prevent recurrence.
- Confirmation to the IILM University coordinator if any student accounts or campus custody records were affected.
