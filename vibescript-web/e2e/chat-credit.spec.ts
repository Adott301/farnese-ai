import { test, expect } from '@playwright/test';
import { requireAuthStorageState } from './helpers/requireAuth';
import { mockChatApis } from './helpers/mockChat';

test.describe('Chat streaming and credit updates (mocked API)', () => {
  test('streams assistant reply, updates sidebar credits 5 -> 4, and enables Create script icon', async ({ page }) => {
    requireAuthStorageState();
    await mockChatApis(page, {
      initialCredits: 5,
      creditsAfterSend: 4,
    });

    await page.goto('/vi/chat');

    // Wait deterministically for chat input and initial credits in sidebar
    const input = page.getByPlaceholder('Hỏi mình bất cứ điều gì về làm podcast...');
    await expect(input).toBeVisible();
    await expect(page.getByText('5', { exact: true }).first()).toBeVisible();

    // Send a message
    await input.fill('Gợi ý kịch bản podcast tập 1 về cà phê sáng');
    await page.getByRole('button', { name: 'Gửi' }).click();

    // Verify streamed assistant reply appears
    await expect(
      page.getByText(/kịch bản podcast mẫu/i)
    ).toBeVisible();

    // Verify credits refreshed from 5 -> 4
    await expect(page.getByText('4', { exact: true }).first()).toBeVisible();

    // Verify icon-only Create script button in assistant action bar is enabled
    const createScriptBtn = page.getByRole('button', {
      name: /Mở nội dung này trong Studio/i,
    });
    await expect(createScriptBtn).toBeVisible();
    await expect(createScriptBtn).toBeEnabled();
  });
});
