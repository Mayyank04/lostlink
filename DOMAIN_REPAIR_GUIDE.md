# LostLink — Custom Domain (`lostlink.cv`), Email DNS & Google Search Repair Guide

## 1. Confirmed Root Cause of the `https://lostlink.cv` Outage

Read-only DNS, TLS, and HTTP probes executed on 2026-12-13 confirmed:

| Layer | Observed Status | Details |
| --- | --- | --- |
| **Domain Registration & Nameservers** | Healthy | `NS`: `ns1.hola.cv`, `ns2.hola.cv` |
| **Apex DNS (`lostlink.cv`)** | Healthy | `A` record resolves to `216.198.79.1` (Vercel) |
| **Subdomain DNS (`www.lostlink.cv`)** | Healthy | `CNAME` resolves to `79d463f728835b2e.vercel-dns-017.com` (`64.29.17.1`, `216.198.79.1`) |
| **HTTPS / TLS Certificates** | Healthy | Valid Let's Encrypt certificates issued for both `lostlink.cv` and `www.lostlink.cv` (valid through Mar 12, 2027) |
| **HTTP Redirect Behavior** | **BROKEN (Infinite 308 Loop)** | `npx vercel domains inspect lostlink.cv` directly confirmed Vercel project `lostlink` routes `lostlink.cv -> www.lostlink.cv (308)`. Meanwhile, live deployment `dpl_55maJX6A6MbDKy8tm4Y9Q1vt72Lw` (`9287003`) still runs the old `next.config.js` rule redirecting `www.lostlink.cv -> https://lostlink.cv (308)` because commit `01a8e7e` failed on Vercel (`dpl_8n7AvEKGj5JabEu3piDA2eCNvTg4`) due to `next/font/google`! |
| **Email Sending Subdomain (`mail.lostlink.cv`)** | **Not Yet Configured** | `TXT mail.lostlink.cv` returned `ENOTFOUND` (Resend SPF/DKIM/DMARC records not yet added) |

**Do NOT transfer the domain or delete your existing `A` / `CNAME` records** — your DNS pointing to Vercel and TLS certificates are already working.

---

## 2. Step-by-Step Domain Repair (`lostlink.cv`)

### Step 1: Merge & Deploy the Repaired Build (`fix/production-recovery-vercel` → `main`)
The conflicting `www.lostlink.cv -> https://lostlink.cv` redirect has been removed from `next.config.js` **and** the `next/font/google` Vercel build crash has been fixed via self-hosted `next/font/local` WOFF2 fonts.
1. Merge `fix/production-recovery-vercel` into `main` and push to GitHub.
2. Confirm the Vercel **Production** deployment reaches **Ready** (`npx vercel ls lostlink`) and test `https://lostlink-virid.vercel.app/api/config/public` first before changing domain redirects.
*(Never force `lostlink-virid.vercel.app` to redirect to a broken custom domain — keep it available for authorized health diagnostics.)*

### Step 2: Set `lostlink.cv` as Canonical Primary in Vercel
1. Open **Vercel Dashboard -> Your LostLink Project -> Settings -> Domains**.
2. Confirm **`lostlink.cv`** is set to **Connect directly to Production** (no redirect).
3. Click **Edit** on **`www.lostlink.cv`** and configure it to **Redirect (`308 Permanent`) to `https://lostlink.cv`**.
4. Confirm **`lostlink-virid.vercel.app`** remains assigned to the same project (do not add an app-level redirect from `vercel.app` that could conflict with preview deployments).

### Step 3: Set Canonical URL Environment Variables in Vercel
In **Vercel -> Settings -> Environment Variables** (**Production** scope):
```bash
APP_URL="https://lostlink.cv"
NEXT_PUBLIC_APP_URL="https://lostlink.cv"
```
Trigger a redeploy if you changed `NEXT_PUBLIC_APP_URL` (Next.js inlines `NEXT_PUBLIC_*` values at build time).

### Step 4: Verify Live Domain Resolution
Run from any terminal after deployment completes:
```bash
# Expect HTTP/2 200 OK (NOT 308!)
curl -I https://lostlink.cv/

# Expect HTTP/2 308 -> https://lostlink.cv/
curl -I https://www.lostlink.cv/

# Confirm health and IILM config on canonical domain
curl -s https://lostlink.cv/api/health/ready
curl -s https://lostlink.cv/api/config/public
```
If your own browser still shows a cached redirect, clear cached redirects/site data for `lostlink.cv` (browsers aggressively cache `308 Permanent Redirect` responses!).

---

## 3. Configure Resend Transactional Email DNS (`mail.lostlink.cv`)

Using a dedicated subdomain (`mail.lostlink.cv`) protects your apex domain (`lostlink.cv`) and never disturbs your web `A`/`CNAME` records.

1. Open [Resend Dashboard](https://resend.com/domains) -> **Add Domain** -> enter **`mail.lostlink.cv`**.
2. Open your DNS registrar panel for `lostlink.cv` (`hola.cv` DNS) and add the **exact** records displayed inside Resend (do not invent values and do not delete existing `A` or `CNAME` records):
   - **DKIM** (`TXT` record, e.g. `resend._domainkey.mail.lostlink.cv`)
   - **SPF / Return-Path** (`MX` and `TXT` records on `send.mail.lostlink.cv` as specified by Resend)
   - **DMARC** (`TXT` record at `_dmarc.mail.lostlink.cv`, e.g. `v=DMARC1; p=quarantine; rua=mailto:postmaster@lostlink.cv`)
3. Click **Verify DNS Records** in Resend until status shows **Verified**.
4. Generate a sending-only API key restricted to `mail.lostlink.cv` and set in Vercel Production env vars:
   ```bash
   EMAIL_PROVIDER="resend"
   RESEND_API_KEY="re_..."
   EMAIL_FROM="LostLink <no-reply@mail.lostlink.cv>"
   ```

---

## 4. Repair Google Search Visibility & Indexing

Domain accessibility and search indexing are separate steps. Once `https://lostlink.cv/` returns **HTTP 200** cleanly:

### A. Verify Public SEO Endpoints
Confirm all four return HTTP `200`:
- `https://lostlink.cv/` — includes `<link rel="canonical" href="https://lostlink.cv" />`, Open Graph tags, and no accidental `noindex`.
- `https://lostlink.cv/robots.txt` — explicitly **allows** public pages (`/`, `/about`, `/faq`, `/help`, `/contact`, `/privacy`, `/terms`) and **disallows** private student & admin areas (`/api/`, `/dashboard`, `/discover`, `/items/`, `/claims`, `/matches`, `/messages`, `/notifications`, `/profile`, `/settings`, `/onboarding/`, `/report/`, `/campus/`, `/college-admin`, `/platform-admin`, `/admin`, `/auth/`).
- `https://lostlink.cv/sitemap.xml` — lists public canonical URLs under `https://lostlink.cv`.
- `https://lostlink.cv/manifest.webmanifest` — valid PWA manifest.

### B. Verify Domain & Submit Sitemap in Google Search Console
1. Visit [Google Search Console](https://search.google.com/search-console) -> **Add Property** -> choose **Domain** property and enter `lostlink.cv`.
2. Add the exact `google-site-verification=...` `TXT` record provided by Google to your `lostlink.cv` DNS zone at `hola.cv` (do **not** overwrite existing `A`, `CNAME`, or `mail.lostlink.cv` records).
3. Click **Verify** in Google Search Console.
4. Open **Sitemaps** -> enter `https://lostlink.cv/sitemap.xml` -> click **Submit**.
5. Open **URL Inspection** -> enter `https://lostlink.cv/` -> click **Test Live URL** (confirm `URL is available to Google` with HTTP `200`) -> click **Request Indexing**.

> **Indexing Expectation:** Google controls crawl timing and ranking independently. After requesting indexing on a healthy HTTP `200` domain, initial indexing typically takes anywhere from several hours to several days and is never guaranteed instantaneously.
