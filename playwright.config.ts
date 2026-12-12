import { defineConfig, devices } from '@playwright/test';
import fs from 'fs';

const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000';
const useSystemChrome =
  !process.env.CI &&
  !process.env.PLAYWRIGHT_USE_BUNDLED &&
  fs.existsSync('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    ...(useSystemChrome ? { channel: 'chrome' as const } : {}),
  },
  projects: [
    {
      name: 'desktop-chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        ...(useSystemChrome ? { channel: 'chrome' as const } : {}),
      },
    },
    {
      name: 'mobile-chromium',
      use: {
        ...devices['Pixel 7'],
        viewport: { width: 390, height: 844 },
        ...(useSystemChrome ? { channel: 'chrome' as const } : {}),
      },
    },
  ],
});
