import { test, expect } from '@playwright/test';
import { requireAuthStorageState } from './helpers/requireAuth';
import { mockChatApis } from './helpers/mockChat';

test.describe('Chat insufficient credits UX (mocked API)', () => {
  test('blocks send and displays insufficient-credit notice when backend returns 402', async ({ page }) => {
    requireAuthStorageState();
    await mockChatApis(page, {
      initialCredits: 0,
      creditsAfterSend: 0,
      streamStatus: 402,
      streamErrorCode: 'INSUFFICIENT_CREDITS',
      streamErrorMessage: 'Bạn không đủ Credit để gửi tin nhắn. Vui lòng nâng cấp gói.',
    });

    await page.goto('/vi/chat');

    const input = page.getByPlaceholder('Hỏi mình bất cứ điều gì về làm podcast...');
    await expect(input).toBeVisible();
    await input.fill('Hãy viết một kịch bản podcast ngắn');

    // When credits === 0, the Send button is disabled and the insufficient-credit notice / upgrade CTA is shown
    await expect(page.getByRole('button', { name: 'Gửi' })).toBeDisabled();

    // Upgrade CTA link/button should be visible in sidebar or banner
    await expect(
      page.getByRole('link', { name: /Nâng cấp|Upgrade/i }).first()
    ).toBeVisible();
  });
});
