import { test, expect } from '@playwright/test';
import { mockAdminApis } from './helpers/mockAdmin';

test.describe('Admin Users tab (mocked API)', () => {
  test('renders users table, pagination, debounced search, and CSV export', async ({ page }) => {
    const recorded = await mockAdminApis(page);

    await page.goto('/en/admin');
    await page.getByRole('tab', { name: /Users & Accounts/i }).click();

    await expect(page.getByText('alice@farnese.test')).toBeVisible();
    await expect(page.getByText('Showing 1–2 of 2')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();

    // Debounced search (~300ms) triggers filtered API call
    const searchInput = page.getByPlaceholder('Search by email, name, or use case...');
    await searchInput.fill('alice');
    await page.waitForTimeout(450);

    await expect(page.getByText('alice@farnese.test')).toBeVisible();
    await expect(page.getByText('admin@farnese.test')).toHaveCount(0);
    expect(recorded.users.some((url) => url.includes('search=alice'))).toBe(true);

    // Export CSV triggers export request without crashing
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export CSV' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^farnese-users-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(recorded.exports.length).toBeGreaterThan(0);
    await expect(page.getByText('CSV exported successfully.')).toBeVisible();
  });
});
