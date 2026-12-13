import { test, expect } from '@playwright/test';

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

    for (const route of ['/colleges', '/about', '/help', '/faq', '/privacy', '/terms', '/contact']) {
      const res = await page.goto(route);
      expect(res?.status(), `Route ${route} should return 200`).toBe(200);
      await expect(page.locator('main, h1').first()).toBeVisible();
    }

    expect(errors).toEqual([]);
  });

  test('PWA manifest, service worker headers, and offline fallback page work cleanly', async ({ request, page }) => {
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.name).toContain('LostLink');
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
    expect(Array.isArray(manifest.icons)).toBe(true);
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);

    const swRes = await request.get('/sw.js');
    expect(swRes.status()).toBe(200);
    expect(swRes.headers()['service-worker-allowed']).toBe('/');
    const swCode = await swRes.text();
    expect(swCode).toContain('/api/');
    expect(swCode).toContain('lostlink-static-v2');
    expect(swCode).toContain('/_next/');
    expect(swCode).toContain('CLEAR_USER_CACHE');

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

  test('Responsive layout has zero horizontal overflow across 320px to 1440px viewports', async ({ page }) => {
    const viewports = [
      { width: 320, height: 568 },
      { width: 375, height: 812 },
      { width: 390, height: 844 },
      { width: 430, height: 932 },
      { width: 768, height: 1024 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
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

  test('Authenticated student login, dashboard, discover, and report form workflow', async ({ page }) => {
    const testEmail = process.env.E2E_STUDENT_EMAIL;
    const testPassword = process.env.E2E_STUDENT_PASSWORD;
    test.skip(!testEmail || !testPassword, 'Set E2E_STUDENT_EMAIL and E2E_STUDENT_PASSWORD to run authenticated E2E');

    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/login');
    await expect(page.getByRole('heading').first()).toBeVisible();

    // Switch to password login tab if OTP tab is shown first
    const passwordTab = page.getByRole('button', { name: /password/i }).first();
    if (await passwordTab.isVisible()) {
      await passwordTab.click();
    }

    await page.locator('input[type="email"]').first().fill(testEmail!);
    await page.locator('input[type="password"]').first().fill(testPassword!);
    await page.locator('main button[type="submit"]').first().click();

    await page.waitForURL(/\/(dashboard|campus\/[^/]+\/dashboard|onboarding\/student)/, {
      timeout: 15000,
    });

    // Navigate to discover and report pages
    await page.goto('/discover');
    await expect(page.locator('h1, h2').first()).toBeVisible();

    await page.goto('/report/lost');
    await expect(page.locator('h1, h2').first()).toBeVisible();

    await page.goto('/claims');
    await expect(page.locator('h1, h2').first()).toBeVisible();

    await page.goto('/messages');
    await expect(page.locator('h1, h2').first()).toBeVisible();

    await page.goto('/notifications');
    await expect(page.locator('h1, h2').first()).toBeVisible();

    await page.goto('/profile');
    await expect(page.locator('h1, h2').first()).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});
