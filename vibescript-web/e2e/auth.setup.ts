import fs from 'node:fs';
import path from 'node:path';
import { test as setup, expect, chromium } from '@playwright/test';

const DEFAULT_AUTH_FILE = path.resolve(process.cwd(), 'e2e/.auth/admin.json');
const SESSION_COOKIE_RE = /^(?:__Secure-)?(?:next-auth|authjs)\.session-token(?:\.\d+)?$/;

/**
 * One-time authenticated storageState setup (SAFE — no auth bypass/backdoor).
 * Uses the system Google Chrome channel with automation flags hidden so Google OAuth
 * allows manual sign-in.
 *
 * Usage:
 *   1. If you already have a valid storageState JSON file:
 *      PLAYWRIGHT_STORAGE_STATE=/path/to/admin.json npx playwright test --project=chromium-auth
 *
 *   2. To capture a fresh session manually via Google login (headed browser):
 *      npx playwright test --project=auth-setup --headed
 *      Sign in manually in the opened Chrome window; the script waits until the
 *      browser returns to the app origin, a NextAuth session cookie exists, and
 *      /api/auth/session returns a non-empty user email before saving e2e/.auth/admin.json.
 */
setup('save authenticated storageState', async () => {
  setup.setTimeout(240_000);

  const envStoragePath = process.env.PLAYWRIGHT_STORAGE_STATE;
  if (envStoragePath) {
    const resolved = path.resolve(envStoragePath);
    if (!fs.existsSync(resolved)) {
      throw new Error(
        `PLAYWRIGHT_STORAGE_STATE points to a missing file: ${resolved}`
      );
    }
    const raw = JSON.parse(fs.readFileSync(resolved, 'utf8')) as {
      cookies?: Array<{ name?: string }>;
    };
    const hasSessionCookie = (raw.cookies ?? []).some((c) =>
      typeof c.name === 'string' ? SESSION_COOKIE_RE.test(c.name) : false
    );
    if (!hasSessionCookie) {
      throw new Error(
        `PLAYWRIGHT_STORAGE_STATE (${resolved}) does not contain a next-auth/authjs session-token cookie.`
      );
    }
    fs.mkdirSync(path.dirname(DEFAULT_AUTH_FILE), { recursive: true });
    if (resolved !== DEFAULT_AUTH_FILE) {
      fs.copyFileSync(resolved, DEFAULT_AUTH_FILE);
    }
    return;
  }

  const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000';
  const expectedOrigin = new URL(baseURL).origin;

  const browser = await chromium.launch({
    channel: 'chrome',
    headless: false,
    ignoreDefaultArgs: ['--enable-automation'],
    args: ['--disable-blink-features=AutomationControlled'],
  });

  try {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();

    await page.goto('/vi/login');
    await expect(page).toHaveURL(/\/vi\/login/);

    const deadline = Date.now() + 210_000;
    let authenticated = false;

    while (Date.now() < deadline) {
      const currentUrl = page.url();
      let parsed: URL | null = null;
      try {
        parsed = new URL(currentUrl);
      } catch {
        parsed = null;
      }

      const backOnApp =
        parsed !== null &&
        parsed.origin === expectedOrigin &&
        !parsed.pathname.includes('/login') &&
        !parsed.pathname.startsWith('/api/auth');

      if (backOnApp) {
        const cookies = await context.cookies(expectedOrigin);
        const hasSessionCookie = cookies.some((c) =>
          SESSION_COOKIE_RE.test(c.name)
        );

        if (hasSessionCookie) {
          const sessionData = await page
            .evaluate(async () => {
              try {
                const res = await fetch('/api/auth/session', { cache: 'no-store' });
                if (!res.ok) return null;
                return (await res.json()) as { user?: { email?: string } } | null;
              } catch {
                return null;
              }
            })
            .catch(() => null);

          const email = sessionData?.user?.email;
          if (typeof email === 'string' && email.trim().length > 0) {
            authenticated = true;
            break;
          }
        }
      }

      await page.waitForTimeout(1_000);
    }

    if (!authenticated) {
      throw new Error(
        `Timed out waiting for a complete Google login session on ${expectedOrigin}.\n` +
          `No valid next-auth.session-token cookie or /api/auth/session user email was detected.\n` +
          `Existing ${DEFAULT_AUTH_FILE} (if any) was NOT overwritten.\n` +
          `Please re-run:\n` +
          `  npx playwright test --project=auth-setup --headed`
      );
    }

    // Write atomically so a failed run never corrupts an existing valid admin.json
    fs.mkdirSync(path.dirname(DEFAULT_AUTH_FILE), { recursive: true });
    const tmpFile = `${DEFAULT_AUTH_FILE}.tmp`;
    await context.storageState({ path: tmpFile });
    fs.renameSync(tmpFile, DEFAULT_AUTH_FILE);
  } finally {
    await browser.close();
  }
});
