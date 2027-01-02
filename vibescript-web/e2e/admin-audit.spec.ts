import { test, expect } from '@playwright/test';
import { mockAdminApis } from './helpers/mockAdmin';
import { requireAuthStorageState } from './helpers/requireAuth';

test.describe('Admin Audit Log tab (mocked API)', () => {
  test('renders audit headers, rows, action filter, date inputs, and pagination', async ({ page }) => {
    requireAuthStorageState();
    const recorded = await mockAdminApis(page);

    await page.goto('/en/admin');
    await page.getByRole('tab', { name: 'Audit Log' }).click();

    const main = page.getByRole('main');
    const table = main.getByRole('table');

    // Table headers
    await expect(table.getByRole('columnheader', { name: 'Timestamp', exact: true })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'Admin', exact: true })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'Action', exact: true })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'Target / Summary', exact: true })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: 'Details', exact: true })).toBeVisible();

    // Rows
    await expect(table.getByText('alice@farnese.test (Free → Premium)')).toBeVisible();
    await expect(table.getByText('1 rows exported')).toBeVisible();

    // Controls: date inputs, action filter, pagination
    await expect(main.getByLabel('From', { exact: true })).toBeVisible();
    await expect(main.getByLabel('To', { exact: true })).toBeVisible();
    await expect(main.getByText('Showing 1–2 of 2')).toBeVisible();
    await expect(main.getByRole('button', { name: 'Previous', exact: true })).toBeDisabled();
    await expect(main.getByRole('button', { name: 'Next', exact: true })).toBeDisabled();

    // Action type filter triggers filtered API call
    const responsePromise = page.waitForResponse((res) =>
      /\/api\/admin\/audit-logs/i.test(res.url()) &&
      res.url().includes('actionType=ADMIN_EXPORT_USERS')
    );
    await main.getByRole('combobox').nth(0).selectOption('ADMIN_EXPORT_USERS');
    await responsePromise;
    expect(recorded.auditLogs.some((url) => url.includes('actionType=ADMIN_EXPORT_USERS'))).toBe(true);
    await expect(table.getByText('1 rows exported')).toBeVisible();
  });
});
