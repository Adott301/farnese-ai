import { test, expect } from '@playwright/test';
import { mockAdminApis } from './helpers/mockAdmin';

test.describe('Admin Audit Log tab (mocked API)', () => {
  test('renders audit headers, rows, action filter, date inputs, and pagination', async ({ page }) => {
    const recorded = await mockAdminApis(page);

    await page.goto('/en/admin');
    await page.getByRole('tab', { name: 'Audit Log' }).click();

    // Table headers
    await expect(page.getByRole('columnheader', { name: 'Timestamp' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Admin' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Action' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Target / Summary' })).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Details' })).toBeVisible();

    // Rows
    await expect(page.getByText('alice@farnese.test (Free → Premium)')).toBeVisible();
    await expect(page.getByText('1 rows exported')).toBeVisible();

    // Controls: date inputs, action filter, pagination
    await expect(page.getByLabel('From')).toBeVisible();
    await expect(page.getByLabel('To')).toBeVisible();
    await expect(page.getByText('Showing 1–2 of 2')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Next' })).toBeDisabled();

    // Action type filter triggers filtered API call
    await page.getByRole('combobox').nth(0).selectOption('ADMIN_EXPORT_USERS');
    await page.waitForLoadState('networkidle');
    expect(recorded.auditLogs.some((url) => url.includes('actionType=ADMIN_EXPORT_USERS'))).toBe(true);
    await expect(page.getByText('1 rows exported')).toBeVisible();
  });
});
