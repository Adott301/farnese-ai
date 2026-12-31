import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const authStorageState = path.resolve(
  process.cwd(),
  process.env.PLAYWRIGHT_STORAGE_STATE || 'e2e/.auth/admin.json'
);

/**
 * Playwright E2E configuration for vibescript-web.
 *
 * Projects:
 *   - auth-setup:    manual one-time login to create e2e/.auth/admin.json (gitignored)
 *   - chromium:      unauthenticated smoke tests (auth-guard.spec.ts)
 *   - chromium-auth: authenticated tests using storageState (admin-*.spec.ts, chat-*.spec.ts)
 *
 * Run against an already running frontend server (default: http://localhost:3000):
 *   npx playwright test --project=auth-setup --headed   # once
 *   npm run test:e2e                                     # run tests
 *   npm run test:e2e:ui                                  # interactive UI
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 1,
  workers: process.env.CI ? 1 : undefined,
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'auth-setup',
      testMatch: /auth\.setup\.ts/,
      use: {
        ...devices['Desktop Chrome'],
      },
    },
    {
      name: 'chromium',
      testMatch: /auth-guard\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
      },
    },
    {
      name: 'chromium-auth',
      testMatch: /(admin-|chat-|studio-).*\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        storageState: authStorageState,
      },
    },
  ],
});
