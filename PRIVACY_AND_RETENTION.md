# LostLink Privacy & Data Retention Policy

LostLink applies privacy-by-design principles for university students. This document describes what data LostLink collects, what is never publicly exposed, how students export or delete their data, and the configurable retention schedule.

> **Legal Review Notice:** This document reflects technical privacy safeguards built into LostLink and considers general principles relevant to Indian university deployments (such as purpose limitation, data minimization, and user deletion rights under the Digital Personal Data Protection Act, 2023). **LostLink does not claim formal legal or regulatory compliance without review and sign-off by IILM University's legal and institutional authorities.** If students under the age of 18 may register (for example, incoming first-year undergraduates), obtain institutional and legal guidance regarding verifiable parental/guardian consent before enabling their accounts.

---

## 1. Data Minimization — What We Collect vs. What We Avoid

### Collected Only for Item Recovery & Campus Verification
- Display name
- Verified institutional email address (or contact email when using administrator-reviewed membership)
- University membership status and optional Student ID / Enrollment Number (visible strictly to authorized university administrators during verification)
- Optional academic department, course, or year (user-controlled)
- Lost-and-found report metadata (category, title, public description, campus location, approximate date/time, custody status, compressed photos)
- Encrypted ownership verification notes and private evidence files (accessible strictly to authorized claim reviewers and the submitting user)
- Item/claim conversation messages and handover verification audit events

### Explicitly Avoided & Never Displayed Publicly
- Government identification documents (Aadhaar, passport, PAN, driver's license)
- Residential addresses or hostel room numbers
- Continuous GPS or background location tracking (images uploaded via the browser are re-encoded on canvas to strip EXIF/GPS metadata)
- Personal phone numbers on public item listings
- Full student ID card images, payment card numbers, or device serial numbers/passcodes (forms display explicit privacy warnings on sensitive categories)
- Public leaderboards exposing individual student activity
- Advertising networks, third-party behavioral analytics, or tracking pixels

---

## 2. Student Privacy Controls

| Control | Implementation |
| --- | --- |
| **In-App Messaging Only** | Students coordinate handovers inside item/claim conversations without revealing phone numbers or personal email addresses. Blocking and message reporting are built in. |
| **Lock-Screen Safe Alerts** | In-app and optional Web Push notifications use generic summaries ("New message on your conversation") and never include private message text or ownership proof details. |
| **Self-Service Data Export** | Authenticated users can download a complete JSON export of their profile, memberships, reports, claims, notifications, and preferences via **Profile -> Export** (`GET /api/users/me/export`, rate-limited to 5 exports/hour). Password hashes and MFA secrets are never exported. |
| **Account Deactivation & Anonymization** | Authenticated users can deactivate and anonymize their account via **Profile -> Delete Account** (`DELETE /api/users/me`), which revokes all active sessions, scrubs personal identifiers, and closes open drafts while preserving immutable institutional handover audit logs. |
| **Logout Cache Clearing** | Signing out dispatches `CLEAR_USER_CACHE` to the PWA Service Worker so shared or lab computers do not retain cached user views. |

---

## 3. Configurable Data Retention & Cleanup Schedule

Maintenance cleanup runs via the daily secured endpoint `/api/cron/maintenance` (`0 3 * * *` UTC in `vercel.json`, authorized by `CRON_SECRET`) and never silently deletes records tied to active or disputed claims:

| Data Category | Default Retention Policy | Notes |
| --- | --- | --- |
| **Active Lost/Found Reports** | Configurable expiration (`REPORT_EXPIRY_DAYS=90`, default 90 days) | Owners can renew or edit reports; reports with active or disputed claims are protected from automatic expiration. |
| **Returned / Resolved Reports** | Visible under "Recently Resolved", archived after retention window | Preserves basic custody resolution status while removing unnecessary active clutter. |
| **Ordinary Report Images** | Deleted when report expires/is purged or orphaned | Orphaned unattached uploads are cleaned during maintenance. |
| **Private Ownership Evidence** | Retained only while claim verification or dispute review is active, then scheduled for purge | Stored exclusively in the private bucket (`lostlink-private`) and AES-256-GCM encrypted in PostgreSQL. |
| **Conversations & Messages** | Retained while the parent report/claim is active and for a post-handover dispute window; subject to moderation retention when reported | Inaccessible to unrelated users or unrelated administrators. |
| **Expired OTPs, Sessions & Rate-Limit Buckets** | Purged automatically during daily maintenance | Minimizes database bloat on free-tier PostgreSQL. |
| **Custody & Security Audit Logs** | Retained per university administrative policy | Records actor ID, action type, timestamp, and resource ID — never secrets, OTPs, or decrypted ownership proofs. |
