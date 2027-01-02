import { test, expect } from '@playwright/test';

test.describe('Auth guard redirects', () => {
  test('unauthenticated visit to /vi/chat redirects to login', async ({ page }) => {
    await page.goto('/vi/chat');
    await expect(page).toHaveURL(/\/vi\/login/);
    await expect(page).toHaveURL(/callbackUrl=%2Fvi%2Fchat/);
  });

  test('unauthenticated visit to /vi/admin redirects to login', async ({ page }) => {
    await page.goto('/vi/admin');
    await expect(page).toHaveURL(/\/vi\/login/);
    await expect(page).toHaveURL(/callbackUrl=%2Fvi%2Fadmin/);
  });
});
