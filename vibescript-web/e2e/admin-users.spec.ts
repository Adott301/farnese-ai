import { test, expect } from '@playwright/test';
import { mockAdminApis } from './helpers/mockAdmin';
import { requireAuthStorageState } from './helpers/requireAuth';

test.describe('Admin Users tab (mocked API)', () => {
  test('renders users table, pagination, debounced search, and CSV export', async ({ page }) => {
    requireAuthStorageState();
    const recorded = await mockAdminApis(page);

    await page.goto('/en/admin');
    await page.getByRole('tab', { name: /Users & Accounts/i }).click();

    const main = page.getByRole('main');
    const table = main.getByRole('table');

    await expect(table.getByText('alice@farnese.test')).toBeVisible();
    await expect(main.getByText('Showing 1–2 of 2')).toBeVisible();
    await expect(main.getByRole('button', { name: 'Previous', exact: true })).toBeDisabled();
    await expect(main.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();

    // Debounced search (~300ms) triggers filtered API call
    const searchInput = main.getByPlaceholder('Search by email, name, or use case...');
    await searchInput.fill('alice');
    await page.waitForTimeout(450);

    await expect(table.getByText('alice@farnese.test')).toBeVisible();
    await expect(table.getByText('admin@farnese.test')).toHaveCount(0);
    expect(recorded.users.some((url) => url.includes('search=alice'))).toBe(true);

    // Export CSV triggers export request without crashing
    const downloadPromise = page.waitForEvent('download');
    await main.getByRole('button', { name: 'Export CSV', exact: true }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^farnese-users-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(recorded.exports.length).toBeGreaterThan(0);
    await expect(main.getByText('CSV exported successfully.')).toBeVisible();
  });
});
