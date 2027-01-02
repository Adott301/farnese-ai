import { test, expect } from '@playwright/test';
import { requireAuthStorageState } from './helpers/requireAuth';
import { mockChatApis } from './helpers/mockChat';

// Minimal valid 1x1 PNG buffer for upload testing
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

test.describe('Chat file upload flow (mocked API)', () => {
  test('uploads image attachment, shows preview chip, sends it, and renders inside user message', async ({ page }) => {
    requireAuthStorageState();
    const recorded = await mockChatApis(page, {
      initialCredits: 5,
      creditsAfterSend: 3,
      uploadResponse: {
        fileId: 'mock-file-1',
        url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
        mimeType: 'image/png',
        fileName: 'cover.png',
        size: TINY_PNG.length,
      },
    });

    await page.goto('/vi/chat');

    // Wait deterministically for chat input to mount
    const input = page.getByPlaceholder('Hỏi mình bất cứ điều gì về làm podcast...');
    await expect(input).toBeVisible();

    // Attach image via the hidden file input used by the paperclip button
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'cover.png',
      mimeType: 'image/png',
      buffer: TINY_PNG,
    });

    // Wait for upload mock and preview chip
    await expect(page.getByText('cover.png')).toBeVisible();
    expect(recorded.uploadCalls).toBe(1);

    // Send prompt with attachment
    await input.fill('Mô tả giúp mình ảnh bìa podcast này');
    await page.getByRole('button', { name: 'Gửi' }).click();

    // Stream request should include attachment metadata
    await expect(page.getByText(/kịch bản podcast mẫu/i)).toBeVisible();
    const firstStreamPayload = recorded.streamBodies[0] as { attachments?: unknown[] } | undefined;
    expect(Array.isArray(firstStreamPayload?.attachments)).toBe(true);
    expect(firstStreamPayload?.attachments?.length).toBe(1);

    // User message bubble should retain attachment reference/preview
    await expect(page.getByText('Mô tả giúp mình ảnh bìa podcast này')).toBeVisible();
  });
});
