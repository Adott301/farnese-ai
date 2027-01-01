import { test, expect } from '@playwright/test';
import { requireAuthStorageState } from './helpers/requireAuth';
import { mockChatApis } from './helpers/mockChat';

test.describe('Studio Timeline interactions (mocked API)', () => {
  test('supports drag-move, trim, split at playhead, duplicate, delete, and undo/redo', async ({ page }) => {
    requireAuthStorageState();
    await mockChatApis(page, { initialCredits: 10 });

    await page.goto('/en/studio');

    // Verify seeded timeline clips rendered
    const introClip = page.locator('[data-draggable-id="clip-video-1"]');
    const brollClip = page.locator('[data-draggable-id="clip-video-2"]');
    const voiceClip = page.locator('[data-draggable-id="clip-voice-1"]');
    await expect(introClip).toBeVisible();
    await expect(brollClip).toBeVisible();
    await expect(voiceClip).toBeVisible();

    // 1. Drag-move voice clip horizontally and verify aria-label start time changes
    await voiceClip.scrollIntoViewIfNeeded();
    await voiceClip.click();
    const voiceBox = await voiceClip.boundingBox();
    expect(voiceBox).not.toBeNull();
    const initialVoiceLabel = await voiceClip.getAttribute('aria-label');
    await page.mouse.move(voiceBox!.x + voiceBox!.width / 2, voiceBox!.y + voiceBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(voiceBox!.x + voiceBox!.width / 2 + 80, voiceBox!.y + voiceBox!.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect(voiceClip).not.toHaveAttribute('aria-label', initialVoiceLabel!);
    const movedVoiceLabel = await voiceClip.getAttribute('aria-label');

    // 2. Undo restores original voice clip position; Redo reapplies move
    await page.keyboard.press('Control+z');
    await expect(voiceClip).toHaveAttribute('aria-label', initialVoiceLabel!);
    const redoBtn = page.getByRole('button', { name: /^Redo/ });
    await expect(redoBtn).toBeEnabled();

    await page.keyboard.press('Control+Shift+Z');
    await expect(voiceClip).toHaveAttribute('aria-label', movedVoiceLabel!);
    await expect(redoBtn).toBeDisabled();

    // Also verify Ctrl+Y redo works after another undo
    await page.keyboard.press('Control+z');
    await expect(voiceClip).toHaveAttribute('aria-label', initialVoiceLabel!);
    await expect(redoBtn).toBeEnabled();
    await page.keyboard.press('Control+y');
    await expect(voiceClip).toHaveAttribute('aria-label', movedVoiceLabel!);
    await expect(redoBtn).toBeDisabled();

    // 3. Split intro clip at playhead (default playhead is 4s, inside 0s-11s)
    await introClip.click();
    const splitBtn = page.getByRole('button', { name: 'Split', exact: true });
    await expect(splitBtn).toBeEnabled();
    await splitBtn.click();
    // Should now have an extra clip part on the timeline
    await expect(page.locator('[data-draggable-id^="clip-video-1-part-"]')).toHaveCount(1);

    // 4. Trim right handle on the selected clip part
    const splitPart = page.locator('[data-draggable-id^="clip-video-1-part-"]');
    const beforeTrim = await splitPart.getAttribute('aria-label');
    const rightHandle = splitPart.getByLabel('Trim clip end');
    const handleBox = await rightHandle.boundingBox();
    expect(handleBox).not.toBeNull();
    await page.mouse.move(handleBox!.x + handleBox!.width / 2, handleBox!.y + handleBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(handleBox!.x - 40, handleBox!.y + handleBox!.height / 2, { steps: 5 });
    await page.mouse.up();
    const afterTrim = await splitPart.getAttribute('aria-label');
    expect(afterTrim).not.toBe(beforeTrim);

    // 5. Duplicate selected clip
    const duplicateBtn = page.getByRole('button', { name: 'Duplicate', exact: true });
    await expect(duplicateBtn).toBeEnabled();
    await duplicateBtn.click();
    await expect(page.locator('[data-draggable-id*="-copy-"]')).toHaveCount(1);

    // 6. Delete duplicated clip
    const deleteBtn = page.getByRole('button', { name: 'Delete', exact: true });
    await expect(deleteBtn).toBeEnabled();
    await deleteBtn.click();
    await expect(page.locator('[data-draggable-id*="-copy-"]')).toHaveCount(0);

    // Undo restores the deleted duplicate
    await page.keyboard.press('Control+z');
    await expect(page.locator('[data-draggable-id*="-copy-"]')).toHaveCount(1);
  });

  test('autosaves timeline and project name via POST/PUT and restores on reload', async ({ page }) => {
    requireAuthStorageState();
    await mockChatApis(page, { initialCredits: 10 });

    await page.goto('/en/studio');

    // Rename project
    const renameBtn = page.getByTitle('Click to rename project');
    await renameBtn.click();
    const nameInput = page.getByLabel('Project name');
    await nameInput.fill('Phase 5B Podcast');
    await nameInput.press('Enter');

    // Duplicate a clip to trigger timeline edit
    const introClip = page.locator('[data-draggable-id="clip-video-1"]');
    await introClip.click();
    await page.getByRole('button', { name: 'Duplicate', exact: true }).click();
    await expect(page.locator('[data-draggable-id*="-copy-"]')).toHaveCount(1);

    // Wait for debounced POST save to update URL with ?projectId= and set data-save-state="saved"
    await expect(page).toHaveURL(/projectId=e2e-project-1/, { timeout: 5000 });
    await expect(page.getByTestId('studio-save-status')).toHaveAttribute('data-save-state', 'saved', { timeout: 5000 });

    // Reload and verify project name + duplicated clip are restored from mocked GET /api/projects/:id
    await page.reload();
    await expect(page.getByTitle('Click to rename project')).toContainText('Phase 5B Podcast');
    await expect(page.locator('[data-draggable-id*="-copy-"]')).toHaveCount(1);
  });
});
