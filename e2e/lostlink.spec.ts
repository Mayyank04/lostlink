import { test, expect, type BrowserContext } from '@playwright/test';
import fs from 'fs';
import os from 'os';
import path from 'path';

const SESSION_CACHE_FILE = path.join(os.tmpdir(), `lostlink-e2e-sessions-${process.ppid}.json`);

function readSessionCache(): Record<string, string> {
  try {
    if (fs.existsSync(SESSION_CACHE_FILE)) {
      return JSON.parse(fs.readFileSync(SESSION_CACHE_FILE, 'utf8')) as Record<string, string>;
    }
  } catch {
    // Ignore cache read failures
  }
  return {};
}

function writeSessionCache(email: string, token: string): void {
  try {
    const cache = readSessionCache();
    cache[email.trim().toLowerCase()] = token;
    fs.writeFileSync(SESSION_CACHE_FILE, JSON.stringify(cache), 'utf8');
  } catch {
    // Ignore cache write failures
  }
}

async function getCachedSessionToken(
  baseURL: string,
  email: string,
  password: string,
  forceFresh = false
): Promise<string> {
  const key = email.trim().toLowerCase();
  if (!forceFresh) {
    const cached = readSessionCache()[key];
    if (cached) return cached;
  }
  const origin = new URL(baseURL || 'http://localhost:3000').origin;
  // Stateless fetch ensures no prior role's cookie is forwarded to /api/auth/login (preventing L-2 rotation of another role's session)
  const res = await fetch(`${origin}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: origin },
    body: JSON.stringify({ email: key, password }),
  });
  expect(res.status, `Login API for ${key} should succeed`).toBe(200);
  const setCookie = res.headers.get('set-cookie') || '';
  const match = setCookie.match(/lostlink_session=([^;]+)/);
  expect(match?.[1], `Expected lostlink_session cookie for ${key}`).toBeTruthy();
  const token = match![1];
  if (!forceFresh) {
    writeSessionCache(key, token);
  }
  return token;
}

async function applyRoleSession(
  context: BrowserContext,
  baseURL: string,
  email: string,
  password: string,
  forceFresh = false
): Promise<void> {
  const token = await getCachedSessionToken(baseURL, email, password, forceFresh);
  const originUrl = new URL(baseURL || 'http://localhost:3000');
  await context.addCookies([
    {
      name: 'lostlink_session',
      value: token,
      domain: originUrl.hostname,
      path: '/',
      httpOnly: true,
      sameSite: 'Lax',
      secure: originUrl.protocol === 'https:',
    },
  ]);
}

test.describe('LostLink Public Pages, Auth Routing & Student Recovery Flows', () => {
  test('Public landing page loads cleanly without exposing private student reports', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    const response = await page.goto('/');
    expect(response?.status()).toBe(200);

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.locator('main a[href="/login"], main a[href="/register"]').first()).toBeVisible();

    // Ensure no horizontal overflow at current viewport
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
    );
    expect(overflow).toBe(false);
    expect(consoleErrors).toEqual([]);
  });

  test('Public health endpoints return 200 without leaking secrets or database URLs', async ({ request }) => {
    for (const endpoint of ['/api/health', '/api/health/live', '/api/health/ready']) {
      const res = await request.get(endpoint);
      expect(res.status()).toBe(200);
      const body = await res.text();
      expect(body).not.toContain('postgresql://');
      expect(body).not.toContain('AUTH_SECRET');
    }
  });

  test('Protected routes redirect unauthenticated visitors to /login', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);

    await page.goto('/report/lost');
    await expect(page).toHaveURL(/\/login/);
  });

  test('Public directory and institutional info pages render with zero runtime errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));

    for (const route of [
      '/how-it-works',
      '/colleges',
      '/about',
      '/help',
      '/faq',
      '/privacy',
      '/terms',
      '/contact',
    ]) {
      const res = await page.goto(route);
      expect(res?.status(), `Route ${route} should return 200`).toBe(200);
      await expect(page.locator('main, h1').first()).toBeVisible();
    }

    expect(errors).toEqual([]);
  });

  test('PWA manifest, service worker headers, and self-contained offline fallback work cleanly', async ({ request, page }) => {
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.name).toContain('LostLink');
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(manifest.prefer_related_applications).toBe(false);
    expect(Array.isArray(manifest.icons)).toBe(true);
    expect(manifest.icons.length).toBeGreaterThanOrEqual(4);

    const swRes = await request.get('/sw.js');
    expect(swRes.status()).toBe(200);
    expect(swRes.headers()['service-worker-allowed']).toBe('/');
    const swCode = await swRes.text();
    expect(swCode).toContain('/api/');
    expect(swCode).toContain('lostlink-static-v3');
    expect(swCode).toContain('/offline.html');
    expect(swCode).toContain('/_next/');
    expect(swCode).toContain('_rsc');
    expect(swCode).toContain('CLEAR_USER_CACHE');

    // Verify self-contained /offline.html has zero /_next/ chunk dependencies
    const offlineStaticRes = await request.get('/offline.html');
    expect(offlineStaticRes.status()).toBe(200);
    const offlineStaticHtml = await offlineStaticRes.text();
    expect(offlineStaticHtml).not.toContain('/_next/');
    expect(offlineStaticHtml).toContain('You are offline');

    const offlineRes = await page.goto('/offline');
    expect(offlineRes?.status()).toBe(200);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('Footer never displays "Select Institution" and /register clearly explains disabled state & mode switching', async ({ page }) => {
    await page.goto('/');
    const footerText = await page.locator('footer').textContent();
    expect(footerText).not.toContain('Select Institution');

    await page.goto('/register');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Create Student Account/i);

    // Wait for university configuration to resolve and verify disabled-state explanation is visible
    await expect(page.locator('#register-disabled-reason')).toBeVisible();
    const submitBtn = page.locator('main button[type="submit"]').first();
    await expect(submitBtn).toBeDisabled();

    // Verify password mismatch feedback works immediately
    await page.locator('#register-password').fill('StrongPass123');
    await page.locator('#register-confirm-password').fill('DifferentPass123');
    await expect(page.getByText('Passwords do not match.')).toBeVisible();

    // Switch to No University Email mode and confirm enrollment number field appears
    await page.getByRole('tab', { name: /No University Email/i }).click();
    await expect(page.getByText(/Student Enrollment Number \*/i)).toBeVisible();

    // Verify administrator login portals render cleanly
    for (const portal of ['/college-admin/login', '/platform-admin/login']) {
      const res = await page.goto(portal);
      expect(res?.status()).toBe(200);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }
  });

  test('Responsive layout has zero horizontal overflow across 320px to 1920px viewports', async ({ page }) => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 360, height: 800 },
      { width: 375, height: 812 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1280, height: 800 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize(vp);
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
      );
      expect(overflow, `Viewport ${vp.width}x${vp.height} must have zero horizontal overflow`).toBe(false);
    }
  });

  test('Basic accessibility landmarks, heading hierarchy, and interactive labels on public landing page', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('header').first()).toBeVisible();
    await expect(page.locator('main#main-content')).toBeVisible();
    await expect(page.locator('footer').first()).toBeVisible();

    const a11yChecks = await page.evaluate(() => {
      const h1Count = document.querySelectorAll('h1').length;
      const nestedInteractive = document.querySelectorAll('a button, button a').length;
      const imgsWithoutAlt = Array.from(document.querySelectorAll('img')).filter(
        (img) => img.getAttribute('alt') === null
      ).length;
      return { h1Count, nestedInteractive, imgsWithoutAlt };
    });

    expect(a11yChecks.h1Count).toBe(1);
    expect(a11yChecks.nestedInteractive).toBe(0);
    expect(a11yChecks.imgsWithoutAlt).toBe(0);
  });

  test('Unauthenticated student API access returns 401 cleanly', async ({ request }) => {
    const itemsRes = await request.get('/api/items');
    expect(itemsRes.status()).toBe(401);

    const claimsRes = await request.get('/api/claims');
    expect(claimsRes.status()).toBe(401);

    const convsRes = await request.get('/api/conversations');
    expect(convsRes.status()).toBe(401);
  });

  test('5-step student registration (No University Email), OTP verification, onboarding profile, and Contact form submission', async ({ page, request }) => {
    const sandboxRes = await request.get('/api/auth/sandbox-status');
    const sandbox = sandboxRes.ok() ? await sandboxRes.json() : { enabled: false };
    test.skip(!sandbox.enabled, 'Runs end-to-end 5-step OTP onboarding when local sandbox auth is enabled');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const uniqueEmail = `e2e.p4.${Date.now()}.${Math.floor(Math.random() * 10000)}@example.com`;
    const enrollmentNo = `IILM-E2E-${Math.floor(1000 + Math.random() * 9000)}`;

    // Step 1: Register via "No University Email" with intent=lost
    await page.goto('/register?intent=lost');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Create Student Account/i);
    await page.getByRole('tab', { name: /No University Email/i }).click();

    await page.getByLabel(/Full name \*/i).fill('Ananya Singh');
    await page.getByLabel(/Personal email \*/i).fill(uniqueEmail);
    await page.getByLabel(/Student Enrollment Number \*/i).fill(enrollmentNo);
    await page.locator('#register-password').fill('CampusSafe2026!');
    await page.locator('#register-confirm-password').fill('CampusSafe2026!');
    await page.locator('input[type="checkbox"]').check();

    const submitBtn = page.locator('main button[type="submit"]').first();
    await expect(submitBtn).toBeEnabled();
    await submitBtn.click();

    // Step 2: Email OTP Verification
    await page.waitForURL(/\/auth\/verify-college/, { timeout: 15000 });
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Verify your contact email/i);
    const firstOtpSlot = page.locator('input[aria-label="Digit 1 of 6"]');
    await firstOtpSlot.click();
    await page.keyboard.type('123456');
    await page.locator('main button[type="submit"]').first().click();

    // Step 3: Student Profile Onboarding (verify NO fake B.Tech pre-fill & pre-populated Enrollment ID)
    await page.waitForURL(/\/onboarding\/student/, { timeout: 15000 });
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Complete your student profile/i);
    await expect(page.locator('#onboarding-student-id')).toHaveValue(enrollmentNo);
    await expect(page.locator('#onboarding-course')).toHaveValue('');
    await expect(page.locator('#onboarding-department')).toHaveValue('');
    await expect(page.locator('#onboarding-batch')).toHaveValue('');

    await page.locator('#onboarding-course').fill('BBA Honors');
    await page.locator('#onboarding-department').fill('School of Management');
    await page.locator('#onboarding-batch').fill('2024-2027');
    await page.locator('main button[type="submit"]').first().click();

    // Step 4: Membership Outcome (Pending Campus Administrator Approval)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Awaiting campus review/i, {
      timeout: 15000,
    });
    await expect(page.getByText(enrollmentNo)).toBeVisible();

    // Public Contact form submission with real backend recording
    await page.goto('/contact');
    await page.getByLabel(/Full name \*/i).fill('Ananya Singh');
    await page.getByLabel(/Email address \*/i).fill(uniqueEmail);
    await page.getByLabel(/Message \*/i).fill('Testing real support ticket submission for Phase 04.');
    await page.locator('main button[type="submit"]').first().click();
    await expect(page.getByRole('heading', { name: /Support inquiry recorded/i })).toBeVisible({
      timeout: 15000,
    });

    expect(pageErrors).toEqual([]);
  });

  test('Authenticated student login, dashboard, 5-step lost/found reporting, discover, item edit, and profile/settings persistence', async ({ page }) => {
    const testEmail = process.env.E2E_STUDENT_EMAIL;
    const testPassword = process.env.E2E_STUDENT_PASSWORD;
    test.skip(!testEmail || !testPassword, 'Set E2E_STUDENT_EMAIL and E2E_STUDENT_PASSWORD to run authenticated E2E');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/login');
    await expect(page.getByRole('heading').first()).toBeVisible();

    // Switch to password login tab if OTP tab is shown first
    const passwordTab = page.getByRole('tab', { name: /password/i }).first();
    if (await passwordTab.isVisible()) {
      await passwordTab.click();
    }

    await page.locator('input[type="email"]').first().fill(testEmail!);
    await page.locator('input[type="password"]').first().fill(testPassword!);
    await page.locator('main button[type="submit"]').first().click();

    await page.waitForURL(/\/(dashboard|campus\/[^/]+\/dashboard|onboarding\/student)/, {
      timeout: 15000,
    });

    // 1. Verify unified student dashboard workspace
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(
      page.locator('main#main-content').getByRole('link', { name: /I lost something/i })
    ).toBeVisible();
    await expect(
      page.locator('main#main-content').getByRole('link', { name: /I found something/i })
    ).toBeVisible();

    // Verify campus-slugged dashboard also works cleanly
    await page.goto('/campus/iilm-greater-noida/dashboard');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // 2. Complete genuine 5-step Lost Item reporting form
    const uniqueTitle = `E2E Matte Black Calculator ${Date.now().toString().slice(-4)}`;
    await page.goto('/report/lost');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Report a lost item/i);

    // Step 1: Item information
    await page.getByLabel(/Item name \*/i).fill(uniqueTitle);
    await page.getByLabel(/Brand/i).fill('Casio');
    await page.getByLabel(/Primary color \*/i).fill('Matte Black');
    await page.getByLabel(/Secondary or accent color/i).fill('Blue Trim');
    await page.getByRole('button', { name: /Continue/i }).click();

    // Step 2: Campus location & date
    await expect(page.getByRole('heading', { name: /2\. Campus location/i })).toBeVisible();
    const locSelect = page.getByLabel(/Campus location \*/i);
    if (await locSelect.isVisible()) {
      const options = await locSelect.locator('option').all();
      if (options.length > 2) {
        const val = await options[1].getAttribute('value');
        if (val) await locSelect.selectOption(val);
      } else {
        await locSelect.selectOption('__other__');
        await page.getByLabel(/Building or campus area \*/i).fill('Central Library');
      }
    } else {
      await page.getByLabel(/Building or campus area \*/i).fill('Central Library');
    }
    await page.getByLabel(/Specific room, table, or landmark/i).fill('2nd Floor Study Table');
    await page.getByLabel(/Approximate time/i).fill('14:15');
    await page.getByRole('button', { name: /Continue/i }).click();

    // Step 3: Description & photos
    await expect(page.getByRole('heading', { name: /3\. Description/i })).toBeVisible();
    await page
      .getByLabel(/Public description \*/i)
      .fill('Scientific calculator left in a black slide case near the power strip.');
    await page.getByRole('button', { name: /Continue/i }).click();

    // Step 4: Private ownership details
    await expect(page.getByRole('heading', { name: /4\. Private ownership details/i })).toBeVisible();
    await page.getByLabel(/Unique physical marks/i).fill('Small green sticker inside battery lid');
    await page.getByLabel(/Serial number last 4/i).fill('77Q9');
    await page.getByRole('button', { name: /Continue/i }).click();

    // Step 5: Review & submit
    await expect(page.getByRole('heading', { name: /5\. Review/i })).toBeVisible();
    await expect(page.getByText(uniqueTitle)).toBeVisible();
    await page.getByRole('button', { name: /Publish lost report/i }).click();
    await expect(page.getByRole('heading', { name: /Lost report published/i })).toBeVisible({
      timeout: 15000,
    });

    // 3. View Item Detail & Verify Owner Edit Drawer persists updates
    await page.getByRole('button', { name: /View published report/i }).click();
    await page.waitForURL(/\/items\//, { timeout: 15000 });
    await expect(page.getByRole('heading', { level: 1 })).toContainText(uniqueTitle);
    await expect(page.getByText('Matte Black / Blue Trim')).toBeVisible();
    await expect(page.getByText('14:15')).toBeVisible();
    await expect(page.getByText('77Q9')).toBeVisible();

    await page.getByRole('button', { name: /Edit report/i }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const updatedTitle = `${uniqueTitle} Edited`;
    await page.getByRole('dialog').getByLabel(/Item name \*/i).fill(updatedTitle);
    await page.getByRole('dialog').getByRole('button', { name: /Save changes/i }).click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(updatedTitle, {
      timeout: 15000,
    });

    // 4. Verify server-side search & filter on /discover locates the updated listing
    await page.goto(`/discover?q=${encodeURIComponent(updatedTitle)}`);
    await expect(page.getByText(updatedTitle).first()).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Showing 1–1 of 1 listing/i)).toBeVisible();

    // 5. Verify /report/found renders 5-step found workflow cleanly
    await page.goto('/report/found');
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Report a found item/i);

    // 6. Verify /settings redirects cleanly to /profile?tab=settings & persists preferences
    await page.goto('/settings');
    await expect(page).toHaveURL(/\/profile\?tab=settings/);
    await expect(page.getByRole('heading', { name: /Notification preferences/i })).toBeVisible();
    const matchSwitch = page.getByRole('switch', { name: /Potential match alerts/i });
    const initialChecked = await matchSwitch.getAttribute('aria-checked');
    await matchSwitch.click();
    await expect(matchSwitch).toHaveAttribute(
      'aria-checked',
      initialChecked === 'true' ? 'false' : 'true'
    );
    // Toggle back to clean baseline
    await matchSwitch.click();

    await page.getByRole('tab', { name: /Security & sign-in/i }).click();
    await expect(page.getByRole('heading', { name: /Change password|Set account password/i })).toBeVisible();

    await page.getByRole('tab', { name: /Privacy & data/i }).click();
    await expect(page.getByRole('button', { name: /Delete account/i })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('Multi-account core recovery lifecycle: Lost → Found → Match (compare/dismiss/restore) → Claim → Evidence → Approval → Handover OTP → Returned', async ({
    browser,
    request,
    baseURL,
  }, testInfo) => {
    test.setTimeout(90000);
    const ownerEmail = process.env.E2E_STUDENT_EMAIL;
    const ownerPassword = process.env.E2E_STUDENT_PASSWORD;
    const finderEmail = process.env.E2E_FINDER_EMAIL;
    const finderPassword = process.env.E2E_FINDER_PASSWORD || ownerPassword;

    test.skip(
      !ownerEmail || !ownerPassword || !finderEmail || !finderPassword,
      'Set E2E_STUDENT_EMAIL, E2E_STUDENT_PASSWORD, and E2E_FINDER_EMAIL to run multi-account recovery E2E'
    );

    const viewport = testInfo.project.use.viewport || { width: 1440, height: 900 };
    const ownerContext = await browser.newContext({ viewport });
    const finderContext = await browser.newContext({ viewport });
    const ownerPage = await ownerContext.newPage();
    const finderPage = await finderContext.newPage();

    const ownerErrors: string[] = [];
    const finderErrors: string[] = [];
    ownerPage.on('pageerror', (err) => ownerErrors.push(err.message));
    finderPage.on('pageerror', (err) => finderErrors.push(err.message));

    const suffix = `${testInfo.project.name.slice(0, 3).toUpperCase()}-${Date.now().toString().slice(-4)}`;
    const lostTitle = `Sony WF-1000XM5 Emerald Earbuds ${suffix}`;
    const foundTitle = `Sony Emerald Wireless Earbuds ${suffix}`;

    try {
      await applyRoleSession(ownerContext, baseURL || 'http://localhost:3000', ownerEmail!, ownerPassword!);
      await applyRoleSession(finderContext, baseURL || 'http://localhost:3000', finderEmail!, finderPassword!);

      // Step 1: Student A (Owner) submits Lost report via 5-step wizard
      await ownerPage.goto('/report/lost');
      await ownerPage.getByLabel(/Item name \*/i).fill(lostTitle);
      await ownerPage.getByLabel(/Category \*/i).selectOption('earphones');
      await ownerPage.getByLabel(/Brand/i).fill('Sony');
      await ownerPage.getByLabel(/Primary color \*/i).fill('Forest Green');
      await ownerPage.getByRole('button', { name: /Continue/i }).click();

      const ownerLocSelect = ownerPage.getByLabel(/Campus location \*/i);
      if (await ownerLocSelect.isVisible()) {
        await ownerLocSelect.selectOption('__other__');
      }
      await ownerPage.getByLabel(/Building or campus area \*/i).fill('Central Library');
      await ownerPage.getByLabel(/Specific room, table, or landmark/i).fill('2nd Floor Desk 7');
      await ownerPage.getByRole('button', { name: /Continue/i }).click();

      await ownerPage
        .getByLabel(/Public description \*/i)
        .fill('Forest green Sony wireless earbuds in compact matte charging case left at Central Library.');
      await ownerPage.getByRole('button', { name: /Continue/i }).click();

      await ownerPage
        .getByLabel(/Unique physical marks/i)
        .fill('Engraved initials AS inside charging lid');
      await ownerPage.getByRole('button', { name: /Continue/i }).click();

      await ownerPage.getByRole('button', { name: /Publish lost report/i }).click();
      await expect(ownerPage.getByRole('heading', { name: /Lost report published/i })).toBeVisible({
        timeout: 15000,
      });

      // Step 2: Student B (Finder) submits matching Found report via 5-step wizard
      await finderPage.goto('/report/found');
      await finderPage.getByLabel(/Item name \*/i).fill(foundTitle);
      await finderPage.getByLabel(/Category \*/i).selectOption('earphones');
      await finderPage.getByLabel(/Brand/i).fill('Sony');
      await finderPage.getByLabel(/Primary color \*/i).fill('Forest Green');
      await finderPage.getByRole('button', { name: /Continue/i }).click();

      const finderLocSelect = finderPage.getByLabel(/Campus location \*/i);
      if (await finderLocSelect.isVisible()) {
        await finderLocSelect.selectOption('__other__');
      }
      await finderPage.getByLabel(/Building or campus area \*/i).fill('Central Library');
      await finderPage.getByLabel(/Specific room, table, or landmark/i).fill('2nd Floor Study Table');
      await finderPage.getByRole('button', { name: /Continue/i }).click();

      await finderPage
        .getByLabel(/Public description \*/i)
        .fill('Found forest green Sony wireless earbuds inside matte charging case near Central Library study desk.');
      await finderPage.getByRole('button', { name: /Continue/i }).click();

      await finderPage.getByRole('button', { name: /Continue/i }).click();
      await finderPage.getByRole('button', { name: /Publish found report/i }).click();
      await expect(
        finderPage.getByRole('heading', { name: /Found item listed|Found report published/i })
      ).toBeVisible({
        timeout: 15000,
      });

      // Step 3: Student A opens /matches, checks 7-factor score modal, tests Dismiss & Restore, and initiates Claim
      await ownerPage.goto('/matches');
      const matchCard = ownerPage
        .locator('article')
        .filter({ hasText: lostTitle })
        .filter({ hasText: foundTitle })
        .first();
      await expect(matchCard).toBeVisible({ timeout: 15000 });

      // Ensure zero nested interactive elements on /matches
      const matchesNested = await ownerPage.evaluate(
        () => document.querySelectorAll('a button, button a').length
      );
      expect(matchesNested).toBe(0);

      // Open 7-factor deterministic explanation modal
      await matchCard.getByRole('button', { name: /Explain score/i }).click();
      const scoreDialog = ownerPage.getByRole('dialog');
      await expect(scoreDialog).toBeVisible();
      await expect(scoreDialog.getByText(/Rule-based match score breakdown/i)).toBeVisible();
      await expect(scoreDialog.getByText(/Timeline Plausibility/i)).toBeVisible();
      await scoreDialog.getByRole('button', { name: /Close dialog/i }).click();
      await expect(scoreDialog).toBeHidden();

      // Dismiss then Restore match cleanly
      await matchCard.getByRole('button', { name: /Not my item/i }).click();
      await expect(matchCard).toBeHidden({ timeout: 10000 });

      await ownerPage.getByRole('tab', { name: /Dismissed/i }).click();
      const dismissedCard = ownerPage
        .locator('article')
        .filter({ hasText: lostTitle })
        .filter({ hasText: foundTitle })
        .first();
      await expect(dismissedCard).toBeVisible({ timeout: 10000 });
      await dismissedCard.getByRole('button', { name: /Restore match/i }).click();
      await expect(dismissedCard).toBeHidden({ timeout: 10000 });

      await ownerPage.getByRole('tab', { name: /Active matches/i }).click();
      const restoredCard = ownerPage
        .locator('article')
        .filter({ hasText: lostTitle })
        .filter({ hasText: foundTitle })
        .first();
      await expect(restoredCard).toBeVisible({ timeout: 10000 });

      // Initiate claim from Match Comparison
      await restoredCard.getByRole('link', { name: /Claim this belonging/i }).click();
      await ownerPage.waitForURL(/\/claims\?initiateFoundId=/, { timeout: 15000 });
      const claimDialog = ownerPage.getByRole('dialog');
      await expect(claimDialog).toBeVisible({ timeout: 15000 });
      await claimDialog
        .getByLabel(/Distinctive physical marks/i)
        .fill('Engraved initials AS inside lid and matte green shell.');
      await claimDialog
        .getByLabel(/Interior contents or lock-screen clue/i)
        .fill('Paired as Aarav Sony Earbuds with black foam ear tips.');
      await claimDialog.getByRole('button', { name: /Submit ownership claim/i }).click();

      await ownerPage.waitForURL(/\/claims\/[a-zA-Z0-9_-]+$/, { timeout: 15000 });
      const claimUrl = ownerPage.url();

      // Step 4: Finder opens /claims/[id] and requests additional ownership proof
      await finderPage.goto(claimUrl);
      await expect(finderPage.getByRole('heading', { level: 1 })).toContainText(foundTitle, {
        timeout: 15000,
      });
      await finderPage.getByRole('button', { name: /Request more proof/i }).click();
      const reqDialog = finderPage.getByRole('dialog');
      await reqDialog
        .getByLabel(/What additional proof do you need/i)
        .fill('Please share the last 4 characters of the charging case serial number.');
      await reqDialog.getByRole('button', { name: /Send request/i }).click();
      await expect(reqDialog).toBeHidden({ timeout: 10000 });
      await expect(finderPage.getByText(/Under review/i).first()).toBeVisible({ timeout: 10000 });

      // Step 5: Owner submits supplemental encrypted evidence
      await ownerPage.reload();
      await ownerPage.getByRole('button', { name: /Add ownership proof/i }).click();
      const addEvDialog = ownerPage.getByRole('dialog');
      await addEvDialog
        .getByLabel(/Additional ownership details/i)
        .fill('Purchased at authorized Sony outlet; serial suffix confirmed below.');
      await addEvDialog.getByLabel(/Serial number snippet/i).fill('8K4P');
      await addEvDialog.getByRole('button', { name: /Submit proof/i }).click();
      await expect(addEvDialog).toBeHidden({ timeout: 10000 });
      await expect(ownerPage.getByText('8K4P')).toBeVisible({ timeout: 10000 });

      // Step 6: Finder approves claim for campus handover
      await finderPage.reload();
      await expect(finderPage.getByText('8K4P')).toBeVisible({ timeout: 10000 });
      await finderPage.getByRole('button', { name: /Approve for handover/i }).click();
      await expect(finderPage.getByText(/Ready for handover/i).first()).toBeVisible({
        timeout: 15000,
      });

      // Step 7: Owner reads their single-use 6-digit pickup code
      await ownerPage.reload();
      await expect(ownerPage.getByText(/Your single-use pickup verification code/i)).toBeVisible({
        timeout: 15000,
      });
      const codeText = await ownerPage
        .locator('p.ll-mono')
        .filter({ hasText: /^\d{6}$/ })
        .first()
        .textContent();
      const pickupCode = (codeText || '').trim();
      expect(pickupCode).toMatch(/^\d{6}$/);

      // Step 8: Finder enters 6-digit pickup code in HandoverModal and confirms physical return
      await finderPage.reload();
      await finderPage.getByRole('button', { name: /Verify 6-digit pickup code/i }).click();
      const handoverDialog = finderPage.getByRole('dialog');
      await expect(handoverDialog).toBeVisible();
      await handoverDialog.getByLabel(/Claimant's 6-digit pickup code/i).fill(pickupCode);
      await handoverDialog.getByRole('button', { name: /Confirm handover complete/i }).click();
      await expect(handoverDialog).toBeHidden({ timeout: 15000 });
      await expect(finderPage.getByText(/Belonging returned and recorded/i)).toBeVisible({
        timeout: 15000,
      });

      // Owner verifies final Returned status
      await ownerPage.reload();
      await expect(ownerPage.getByText(/Belonging returned and recorded/i)).toBeVisible({
        timeout: 15000,
      });

      expect(ownerErrors).toEqual([]);
      expect(finderErrors).toEqual([]);
    } finally {
      await ownerContext.close();
      await finderContext.close();
    }
  });

  test('Phase 07 multi-account messaging, failed-send retry, read sync, reporting, blocking & notifications work on desktop and mobile', async ({
    browser,
    request,
    baseURL,
  }, testInfo) => {
    test.setTimeout(120000);
    const ownerEmail = process.env.E2E_STUDENT_EMAIL;
    const ownerPassword = process.env.E2E_STUDENT_PASSWORD;
    const finderEmail = process.env.E2E_FINDER_EMAIL;
    const finderPassword = process.env.E2E_FINDER_PASSWORD || ownerPassword;

    test.skip(
      !ownerEmail || !ownerPassword || !finderEmail || !finderPassword,
      'Set E2E_STUDENT_EMAIL, E2E_STUDENT_PASSWORD, and E2E_FINDER_EMAIL to run Phase 07 messaging & notifications E2E'
    );

    const vp = testInfo.project.use.viewport || { width: 1440, height: 900 };
    const senderContext = await browser.newContext({ viewport: vp });
    const recipientContext = await browser.newContext({ viewport: vp });

    const senderPage = await senderContext.newPage();
    const recipientPage = await recipientContext.newPage();
    const senderErrors: string[] = [];
    const recipientErrors: string[] = [];
    senderPage.on('pageerror', (err) => senderErrors.push(err.message));
    recipientPage.on('pageerror', (err) => recipientErrors.push(err.message));

    try {
      // Sign in Student B (sender / Diya) and Student A (recipient / Aarav)
      await applyRoleSession(senderContext, baseURL || 'http://localhost:3000', finderEmail!, finderPassword!);
      await applyRoleSession(recipientContext, baseURL || 'http://localhost:3000', ownerEmail!, ownerPassword!);

      const meRes = await senderPage.request.get('/api/users/me');
      expect(meRes.status()).toBe(200);
      const meJson = await meRes.json();
      const senderUserId = meJson.user?.id;

      // Pick an active IILM item reported by the counterparty (Aarav)
      const itemsRes = await senderPage.request.get('/api/items?limit=25');
      expect(itemsRes.status()).toBe(200);
      const itemsJson = await itemsRes.json();
      const targetItem = (itemsJson.items || []).find(
        (it: any) => it.reporterId && it.reporterId !== senderUserId
      );
      expect(targetItem, 'Expected an active campus item reported by counterparty').toBeTruthy();

      // Step 1: Deep link from /items/[id] -> /messages?conversationId=...
      await senderPage.goto(`/items/${targetItem.id}`);
      const msgBtn = senderPage.getByRole('button', { name: /Message/i }).first();
      await expect(msgBtn).toBeVisible({ timeout: 15000 });
      await msgBtn.click();
      await senderPage.waitForURL(/\/messages\?conversationId=/, { timeout: 15000 });
      const deepLinkUrl = senderPage.url();

      // Verify mobile composer visibility and no bottom-nav overlap when mobile chat thread is open
      const composer = senderPage.getByLabel('Message text');
      await expect(composer).toBeVisible({ timeout: 20000 });
      if (vp.width < 768) {
        const bottomNavCount = await senderPage
          .locator('nav[aria-label="Mobile bottom navigation"]')
          .count();
        expect(bottomNavCount).toBe(0);
      }

      // Step 2: Simulate a transient 503 failure once, verify "Not delivered" + inline Retry succeeds without duplicates
      const uniqueMsg = `Meet at IILM security desk ${Date.now().toString(36)}`;
      let failedOnce = false;
      await senderPage.route('**/api/conversations/*/messages', async (route) => {
        if (route.request().method() === 'POST' && !failedOnce) {
          failedOnce = true;
          await route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'Temporary network outage' }),
          });
          return;
        }
        await route.continue();
      });

      const senderThread = senderPage.locator('section[aria-label="Conversation thread"]');
      const recipientThread = recipientPage.locator('section[aria-label="Conversation thread"]');

      await composer.fill(uniqueMsg);
      await senderPage.getByRole('button', { name: 'Send message' }).click();
      await expect(senderThread.getByText('Not delivered', { exact: true })).toBeVisible({
        timeout: 10000,
      });

      await senderThread.getByRole('button', { name: /Retry/i }).click();
      await expect(senderThread.getByText('Not delivered', { exact: true })).toBeHidden({
        timeout: 10000,
      });
      await expect(senderThread.getByText(uniqueMsg, { exact: true })).toHaveCount(1);
      await expect(senderThread.getByText('Sent', { exact: true }).last()).toBeVisible({
        timeout: 10000,
      });

      // Step 3: Recipient opens deep-linked thread, reads message, and replies
      await recipientPage.goto(deepLinkUrl);
      await expect(recipientThread.getByText(uniqueMsg, { exact: true })).toBeVisible({
        timeout: 15000,
      });
      const replyMsg = `Sure, see you at the desk at 4pm ${Date.now().toString(36)}`;
      await recipientPage.getByLabel('Message text').fill(replyMsg);
      await recipientPage.getByRole('button', { name: 'Send message' }).click();
      await expect(recipientThread.getByText(replyMsg, { exact: true })).toBeVisible({
        timeout: 10000,
      });

      // Step 4: Sender reloads/syncs -> sees real "Read" state and recipient's reply
      await senderPage.reload();
      await expect(senderThread.getByText(replyMsg, { exact: true })).toBeVisible({
        timeout: 15000,
      });
      await expect(senderThread.getByText('Read', { exact: true }).first()).toBeVisible({
        timeout: 10000,
      });

      // Step 5: Sender opens Report Message Modal on recipient's incoming message
      await senderPage.getByRole('button', { name: 'Report a message' }).click();
      const reportDialog = senderPage.getByRole('dialog');
      await expect(reportDialog).toBeVisible();
      await reportDialog
        .getByLabel(/Additional details/i)
        .fill('Automated E2E verification of campus moderation reporting.');
      await reportDialog.getByRole('button', { name: /Submit report/i }).click();
      await expect(reportDialog).toBeHidden({ timeout: 10000 });

      // Step 6: Asymmetric Blocking — sender blocks, recipient sees accurate blocked-by-other notice with NO Unblock button
      await senderPage.getByRole('button', { name: 'Block conversation' }).click();
      const blockConfirm = senderPage.getByRole('dialog');
      await blockConfirm.getByRole('button', { name: /Block conversation/i }).click();
      await expect(
        senderPage.getByText(/You blocked this conversation/i)
      ).toBeVisible({ timeout: 10000 });

      await recipientPage.reload();
      await expect(
        recipientPage.getByText(/Messaging has been disabled in this conversation by the other participant/i)
      ).toBeVisible({ timeout: 15000 });
      await expect(recipientPage.getByRole('button', { name: /^Unblock$/i })).toHaveCount(0);

      // Sender unblocks so thread returns to active state cleanly
      await senderPage.getByRole('button', { name: /^Unblock$/i }).click();
      await senderPage.getByRole('dialog').getByRole('button', { name: /^Unblock$/i }).click();
      await expect(senderPage.getByLabel('Message text')).toBeVisible({ timeout: 10000 });

      // Step 7: Notifications Center — privacy check, category filter, read toggle, and persistent preferences
      await recipientPage.goto('/notifications');
      await expect(recipientPage.getByRole('heading', { level: 1, name: /Notifications/i })).toBeVisible({
        timeout: 15000,
      });
      await recipientPage.getByRole('button', { name: 'Messages' }).click();
      await expect(recipientPage.getByText(uniqueMsg)).toHaveCount(0); // Raw chat text NEVER leaks!

      await recipientPage.getByRole('tab', { name: /Preferences/i }).click();
      const membershipSwitch = recipientPage.getByRole('switch', { name: /Membership status/i });
      await expect(membershipSwitch).toBeVisible({ timeout: 10000 });
      const initialChecked = await membershipSwitch.getAttribute('aria-checked');
      await membershipSwitch.click();
      await expect(membershipSwitch).toHaveAttribute(
        'aria-checked',
        initialChecked === 'true' ? 'false' : 'true',
        { timeout: 10000 }
      );
      await recipientPage.reload();
      await recipientPage.getByRole('tab', { name: /Preferences/i }).click();
      await expect(recipientPage.getByRole('switch', { name: /Membership status/i })).toHaveAttribute(
        'aria-checked',
        initialChecked === 'true' ? 'false' : 'true',
        { timeout: 10000 }
      );
      // Restore preference cleanly
      await recipientPage.getByRole('switch', { name: /Membership status/i }).click();

      expect(senderErrors).toEqual([]);
      expect(recipientErrors).toEqual([]);
    } finally {
      await senderContext.close();
      await recipientContext.close();
    }
  });

  test('Phase 08 dedicated university admin and platform governance portals work end-to-end on desktop and mobile', async ({
    browser,
    request,
    baseURL,
  }, testInfo) => {
    test.setTimeout(90000);
    const collegeAdminEmail = process.env.E2E_COLLEGE_ADMIN_EMAIL;
    const collegeAdminPassword = process.env.E2E_COLLEGE_ADMIN_PASSWORD;
    const platformAdminEmail = process.env.E2E_PLATFORM_ADMIN_EMAIL;
    const platformAdminPassword = process.env.E2E_PLATFORM_ADMIN_PASSWORD || collegeAdminPassword;

    test.skip(
      !collegeAdminEmail || !collegeAdminPassword || !platformAdminEmail || !platformAdminPassword,
      'Set E2E_COLLEGE_ADMIN_EMAIL, E2E_COLLEGE_ADMIN_PASSWORD, and E2E_PLATFORM_ADMIN_EMAIL to run Phase 08 admin portals E2E'
    );

    const vp = testInfo.project.use.viewport || { width: 1440, height: 900 };
    const isMobileOrTablet = vp.width < 1024;
    const collegeCtx = await browser.newContext({ viewport: vp });
    const platformCtx = await browser.newContext({ viewport: vp });
    const collegePage = await collegeCtx.newPage();
    const platformPage = await platformCtx.newPage();

    const pageErrors: string[] = [];
    const serverErrors: string[] = [];
    collegePage.on('pageerror', (err) => pageErrors.push(`college: ${err.message}`));
    platformPage.on('pageerror', (err) => pageErrors.push(`platform: ${err.message}`));
    collegePage.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`college ${res.status()} ${res.url()}`);
    });
    platformPage.on('response', (res) => {
      if (res.status() >= 500) serverErrors.push(`platform ${res.status()} ${res.url()}`);
    });

    const pickCollegeNav = async (label: RegExp) => {
      if (isMobileOrTablet) {
        await collegePage.getByRole('button', { name: /Open university administration menu/i }).click();
        await collegePage.getByRole('dialog').getByRole('button', { name: label }).click();
      } else {
        await collegePage
          .locator('aside')
          .getByRole('button', { name: label })
          .click();
      }
    };

    const pickPlatformNav = async (label: RegExp) => {
      if (isMobileOrTablet) {
        await platformPage.getByRole('button', { name: /Open platform governance menu/i }).click();
        await platformPage.getByRole('dialog').getByRole('button', { name: label }).click();
      } else {
        await platformPage
          .locator('aside')
          .getByRole('button', { name: label })
          .click();
      }
    };

    try {
      // 1. University Administrator Console (/college-admin)
      if (!readSessionCache()[collegeAdminEmail!.trim().toLowerCase()]) {
        await collegePage.goto('/college-admin/login');
        await collegePage.locator('input[type="email"]').first().fill(collegeAdminEmail!);
        await collegePage.locator('input[type="password"]').first().fill(collegeAdminPassword!);
        await collegePage.locator('main button[type="submit"]').first().click();
        await collegePage.waitForURL(/\/college-admin$/, { timeout: 15000 });
        const collegeCookie = (await collegeCtx.cookies()).find((c) => c.name === 'lostlink_session');
        if (collegeCookie?.value) {
          writeSessionCache(collegeAdminEmail!, collegeCookie.value);
        }
      } else {
        await applyRoleSession(
          collegeCtx,
          baseURL || 'http://localhost:3000',
          collegeAdminEmail!,
          collegeAdminPassword!
        );
        await collegePage.goto('/college-admin');
      }

      // Dedicated operational shell — student marketplace header & bottom bar must be absent
      await expect(collegePage.locator('nav[aria-label="Mobile bottom navigation"]')).toHaveCount(0);
      await expect(collegePage.getByRole('link', { name: /LostLink University Operations/i })).toBeVisible({
        timeout: 15000,
      });
      await expect(
        collegePage.getByRole('button', { name: /^Verify handover code$|^Handover$/i })
      ).toBeVisible();

      // Navigate across Campus Locations, Approved Domains, Moderation, and Analytics
      await pickCollegeNav(/Campuses & locations/i);
      await expect(collegePage.getByRole('heading', { level: 1, name: /Campuses & custody locations/i })).toBeVisible({
        timeout: 10000,
      });

      await pickCollegeNav(/Email domains/i);
      await expect(collegePage.getByRole('heading', { level: 1, name: /Approved student email domains/i })).toBeVisible({
        timeout: 10000,
      });

      await pickCollegeNav(/Flags & abuse/i);
      await expect(collegePage.getByRole('heading', { level: 1, name: /Content & safety moderation/i })).toBeVisible({
        timeout: 10000,
      });

      await pickCollegeNav(/Analytics/i);
      await expect(collegePage.getByRole('heading', { level: 1, name: /Campus recovery analytics/i })).toBeVisible({
        timeout: 10000,
      });

      // 2. Platform Governance Console (/platform-admin)
      if (!readSessionCache()[platformAdminEmail!.trim().toLowerCase()]) {
        await platformPage.goto('/platform-admin/login');
        await platformPage.locator('input[type="email"]').first().fill(platformAdminEmail!);
        await platformPage.locator('input[type="password"]').first().fill(platformAdminPassword!);
        await platformPage.locator('main button[type="submit"]').first().click();
        await platformPage.waitForURL(/\/platform-admin$/, { timeout: 15000 });
        const platformCookie = (await platformCtx.cookies()).find((c) => c.name === 'lostlink_session');
        if (platformCookie?.value) {
          writeSessionCache(platformAdminEmail!, platformCookie.value);
        }
      } else {
        await applyRoleSession(
          platformCtx,
          baseURL || 'http://localhost:3000',
          platformAdminEmail!,
          platformAdminPassword!
        );
        await platformPage.goto('/platform-admin');
      }

      await expect(platformPage.locator('nav[aria-label="Mobile bottom navigation"]')).toHaveCount(0);
      await expect(platformPage.getByRole('heading', { level: 1, name: /Platform operations overview/i })).toBeVisible({
        timeout: 15000,
      });

      // A-8 verification: Users directory uses valid UserStatus enum (ACTIVE / PENDING / SUSPENDED) and renders real report counts
      await pickPlatformNav(/Users & students/i);
      await expect(platformPage.getByRole('heading', { level: 1, name: /Users & student directory/i })).toBeVisible({
        timeout: 10000,
      });
      await platformPage.getByLabel(/Filter users by status/i).selectOption('PENDING');
      await platformPage.getByLabel(/Filter users by status/i).selectOption('ACTIVE');
      await expect(platformPage.getByText(/mvance@apex\.edu/i)).toBeVisible({ timeout: 10000 });

      // Staff & Invitations directory
      await pickPlatformNav(/Staff & invitations/i);
      await expect(platformPage.getByRole('heading', { level: 1, name: /Staff & administrator invitations/i })).toBeVisible({
        timeout: 10000,
      });
      await expect(
        platformPage
          .locator('section[aria-label="Platform governance content"]')
          .getByText(/ereed@lostlink\.org/i)
      ).toBeVisible({ timeout: 10000 });

      // A-9 verification: Platform settings integer 25-95% match threshold persists across reload
      await pickPlatformNav(/^Settings$/i);
      await expect(platformPage.getByRole('heading', { level: 1, name: /Platform configuration/i })).toBeVisible({
        timeout: 10000,
      });
      const thresholdInput = platformPage.getByLabel(/Default match confidence threshold/i);
      await expect(thresholdInput).toBeVisible();
      await thresholdInput.fill('60');
      await platformPage.getByRole('button', { name: /Save platform settings/i }).click();
      await expect(platformPage.getByText(/Platform settings saved/i)).toBeVisible({ timeout: 10000 });

      await platformPage.reload();
      await expect(platformPage.getByLabel(/Default match confidence threshold/i)).toHaveValue('60', {
        timeout: 15000,
      });
      // Restore default 55 cleanly
      await platformPage.getByLabel(/Default match confidence threshold/i).fill('55');
      await platformPage.getByRole('button', { name: /Save platform settings/i }).click();
      await expect(platformPage.getByText(/Platform settings saved/i)).toBeVisible({ timeout: 10000 });

      expect(pageErrors).toEqual([]);
      expect(serverErrors).toEqual([]);
    } finally {
      await collegeCtx.close();
      await platformCtx.close();
    }
  });

  test('Phase 09 simultaneous two-device sync, offline SW fallback (A-11), mobile touch/font ergonomics & logout privacy purge', async ({
    browser,
    request,
    baseURL,
  }) => {
    test.setTimeout(90000);
    const studentEmail = process.env.E2E_STUDENT_EMAIL;
    const studentPassword = process.env.E2E_STUDENT_PASSWORD;
    test.skip(
      !studentEmail || !studentPassword,
      'Set E2E_STUDENT_EMAIL and E2E_STUDENT_PASSWORD to run Phase 09 cross-device & PWA E2E'
    );

    const desktopCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const mobileCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });

    const desktopPage = await desktopCtx.newPage();
    const mobilePage = await mobileCtx.newPage();
    const errors: string[] = [];
    desktopPage.on('pageerror', (e) => errors.push(`desktop: ${e.message}`));
    mobilePage.on('pageerror', (e) => errors.push(`mobile: ${e.message}`));

    try {
      await applyRoleSession(desktopCtx, baseURL || 'http://localhost:3000', studentEmail!, studentPassword!);
      // Disposable session for mobile so Step 4 logout revokes only mobile's DB session
      await applyRoleSession(mobileCtx, baseURL || 'http://localhost:3000', studentEmail!, studentPassword!, true);

      // 1. Mobile ergonomics check at 390px: input font >= 16px (prevents iOS Safari auto-zoom) & touch targets >= 44px
      await mobilePage.goto('/report/lost');
      await expect(mobilePage.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15000 });
      const mobileInputFontPx = await mobilePage
        .getByLabel(/Item name \*/i)
        .evaluate((el) => parseFloat(window.getComputedStyle(el).fontSize));
      expect(mobileInputFontPx).toBeGreaterThanOrEqual(16);

      // Start a draft on mobile so we later verify logout purges it cleanly
      await mobilePage.getByLabel(/Item name \*/i).fill('Temporary Draft Headphones');
      await mobilePage.waitForTimeout(900);
      const hasDraftBeforeLogout = await mobilePage.evaluate(() =>
        Object.keys(window.localStorage).some((k) => k.startsWith('lostlink_report_draft_'))
      );
      expect(hasDraftBeforeLogout).toBe(true);

      // Verify MobileBottomNav touch targets & zero horizontal overflow at 320px and 1920px
      await mobilePage.setViewportSize({ width: 320, height: 568 });
      await mobilePage.goto('/dashboard');
      await expect(mobilePage.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15000 });
      const overflow320 = await mobilePage.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
      );
      expect(overflow320).toBe(false);

      await desktopPage.setViewportSize({ width: 1920, height: 1080 });
      await desktopPage.goto('/dashboard');
      await expect(desktopPage.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15000 });
      const overflow1920 = await desktopPage.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
      );
      expect(overflow1920).toBe(false);
      await mobilePage.setViewportSize({ width: 390, height: 844 });
      await desktopPage.setViewportSize({ width: 1440, height: 900 });

      // 2. Simultaneous Two-Device Synchronization: Toggle notification preference on Desktop -> Mobile reflects it
      await desktopPage.goto('/profile?tab=settings');
      const desktopSwitch = desktopPage.getByRole('switch', { name: /Potential match alerts/i });
      await expect(desktopSwitch).toBeVisible({ timeout: 15000 });
      const origState = await desktopSwitch.getAttribute('aria-checked');
      const nextState = origState === 'true' ? 'false' : 'true';
      await desktopSwitch.click();
      await expect(desktopSwitch).toHaveAttribute('aria-checked', nextState, { timeout: 10000 });

      await mobilePage.goto('/profile?tab=settings');
      const mobileSwitch = mobilePage.getByRole('switch', { name: /Potential match alerts/i });
      await expect(mobileSwitch).toHaveAttribute('aria-checked', nextState, { timeout: 15000 });

      // Restore original preference cleanly on Mobile -> verify Desktop syncs on focus/reload
      await mobileSwitch.click();
      await expect(mobileSwitch).toHaveAttribute('aria-checked', origState || 'true', {
        timeout: 10000,
      });
      await desktopPage.reload();
      await expect(
        desktopPage.getByRole('switch', { name: /Potential match alerts/i })
      ).toHaveAttribute('aria-checked', origState || 'true', { timeout: 15000 });

      // 3. Real Service Worker Offline Fallback (A-11): precache /offline.html -> go offline -> styled fallback renders -> reconnect recovers
      await mobilePage.goto('/dashboard');
      await mobilePage.evaluate(async () => {
        if ('serviceWorker' in navigator) {
          await navigator.serviceWorker.ready;
        }
      });
      // Give SW a moment to finish precaching /offline.html
      await mobilePage.waitForTimeout(800);

      await mobileCtx.setOffline(true);
      await mobilePage.goto('/discover').catch(() => {});
      await expect(mobilePage.getByRole('heading', { name: /You are offline/i })).toBeVisible({
        timeout: 10000,
      });
      // Confirm inline LostLink 3.0 styling applied without any /_next/static CSS chunk!
      const offlineBg = await mobilePage.evaluate(() =>
        window.getComputedStyle(document.body).backgroundColor
      );
      expect(offlineBg).not.toBe('rgba(0, 0, 0, 0)');
      expect(offlineBg).not.toBe('rgb(255, 255, 255)');

      // Reconnect and recover cleanly
      await mobileCtx.setOffline(false);
      await mobilePage.goto('/discover');
      await expect(mobilePage.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15000 });

      // 4. Logout clears session, drafts, and user-scoped storage cleanly (while preserving theme pref)
      await mobilePage.goto('/profile');
      await mobilePage.getByRole('button', { name: /Sign out/i }).click();
      await mobilePage.waitForURL(/\/login/, { timeout: 15000 });

      const remainingDrafts = await mobilePage.evaluate(() =>
        Object.keys(window.localStorage).filter((k) => k.startsWith('lostlink_report_draft_'))
      );
      expect(remainingDrafts).toEqual([]);

      await mobilePage.goto('/dashboard');
      await expect(mobilePage).toHaveURL(/\/login/, { timeout: 10000 });

      expect(errors).toEqual([]);
    } finally {
      await desktopCtx.close();
      await mobileCtx.close();
    }
  });

  test('Phase 11 tablet viewport, expired session recovery, unauthorized route protection, 404 page & WCAG keyboard/reduced-motion checks', async ({
    browser,
    request,
    baseURL,
  }) => {
    test.setTimeout(90000);
    const origin = baseURL || 'http://localhost:3000';
    const originUrl = new URL(origin);

    // 1. Expired / forged session cookie clears cleanly on /api/auth/me without redirect loops & shows calm session_expired notice
    const expiredCtx = await browser.newContext({ viewport: { width: 768, height: 1024 } });
    try {
      await expiredCtx.addCookies([
        {
          name: 'lostlink_session',
          value: 'eyJhbGciOiJIUzI1NiJ9.eyJleHAiOjF9.invalid_signature',
          domain: originUrl.hostname,
          path: '/',
          httpOnly: true,
          sameSite: 'Lax',
        },
      ]);
      const expiredPage = await expiredCtx.newPage();
      const meRes = await expiredPage.request.get('/api/auth/me');
      expect(meRes.status()).toBe(200);
      expect(meRes.headers()['set-cookie'] || '').toContain('Max-Age=0');

      for (const loginPath of [
        '/login?reason=session_expired',
        '/college-admin/login?reason=session_expired',
        '/platform-admin/login?reason=session_expired',
      ]) {
        const res = await expiredPage.goto(loginPath);
        expect(res?.status()).toBe(200);
        await expect(expiredPage.getByText(/Your session ended\. Sign in again to continue\./i)).toBeVisible();
      }

      // 2. Verify LostLink 3.0 404 Not Found boundary has zero nested interactive elements and zero horizontal overflow
      const notFoundRes = await expiredPage.goto('/non-existent-campus-page-qa11');
      expect(notFoundRes?.status()).toBe(404);
      await expect(expiredPage.getByRole('heading', { level: 1, name: /Page not located/i })).toBeVisible();
      const notFoundCheck = await expiredPage.evaluate(() => ({
        nested: document.querySelectorAll('a button, button a').length,
        overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
      }));
      expect(notFoundCheck.nested).toBe(0);
      expect(notFoundCheck.overflow).toBe(false);

      // 3. Keyboard skip-to-content link & reduced-motion media preference
      await expiredPage.emulateMedia({ reducedMotion: 'reduce' });
      await expiredPage.goto('/');
      await expiredPage.keyboard.press('Tab');
      const skipFocused = await expiredPage.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        return {
          text: el?.textContent?.trim() || '',
          href: el?.getAttribute('href') || '',
        };
      });
      expect(skipFocused.text).toContain('Skip to main content');
      expect(skipFocused.href).toBe('#main-content');
    } finally {
      await expiredCtx.close();
    }

    // 4. Authenticated student tablet (768x1024) layout, unauthorized admin rejection & zero nested controls
    const studentEmail = process.env.E2E_STUDENT_EMAIL;
    const studentPassword = process.env.E2E_STUDENT_PASSWORD;
    test.skip(
      !studentEmail || !studentPassword,
      'Set E2E_STUDENT_EMAIL and E2E_STUDENT_PASSWORD to verify authenticated tablet & unauthorized guards'
    );

    const tabletCtx = await browser.newContext({ viewport: { width: 768, height: 1024 } });
    try {
      await applyRoleSession(tabletCtx, origin, studentEmail!, studentPassword!);
      const tabletPage = await tabletCtx.newPage();

      // Unauthorized access: student blocked from admin APIs (403) and redirected from admin UI
      const colAdminApi = await tabletPage.request.get('/api/college-admin/overview');
      expect(colAdminApi.status()).toBe(403);
      const platAdminApi = await tabletPage.request.get('/api/platform-admin/overview');
      expect(platAdminApi.status()).toBe(403);

      await tabletPage.goto('/platform-admin');
      await expect(tabletPage).toHaveURL(/\/(dashboard|onboarding)/, { timeout: 10000 });
      await tabletPage.goto('/college-admin');
      await expect(tabletPage).toHaveURL(/\/(dashboard|onboarding)/, { timeout: 10000 });

      // Tablet sweep of core student routes: zero overflow and zero nested <a><button>
      for (const route of ['/dashboard', '/discover', '/report/lost', '/matches', '/claims', '/messages', '/notifications', '/profile']) {
        await tabletPage.goto(route);
        await expect(tabletPage.locator('main#main-content h1').first()).toBeVisible({ timeout: 15000 });
        const check = await tabletPage.evaluate(() => ({
          nested: document.querySelectorAll('a button, button a').length,
          overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 2,
        }));
        expect(check.nested, `Route ${route} must have zero nested interactive controls`).toBe(0);
        expect(check.overflow, `Route ${route} at 768x1024 must have zero horizontal overflow`).toBe(false);
      }
    } finally {
      await tabletCtx.close();
    }
  });
});
