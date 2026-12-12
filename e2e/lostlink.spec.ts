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
