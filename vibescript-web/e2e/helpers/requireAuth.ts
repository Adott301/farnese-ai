import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';

export function getAuthStorageStatePath(): string {
  return path.resolve(
    process.cwd(),
    process.env.PLAYWRIGHT_STORAGE_STATE || 'e2e/.auth/admin.json'
  );
}

/**
 * Ensures authenticated specs fail clearly if the gitignored storageState file
 * has not been generated yet, instead of silently passing or redirecting blindly.
 */
export function requireAuthStorageState(): void {
  const authPath = getAuthStorageStatePath();
  if (!fs.existsSync(authPath)) {
    test.info().annotations.push({
      type: 'missing-auth-state',
      description: `Missing ${authPath}. Run: npx playwright test --project=auth-setup --headed`,
    });
    throw new Error(
      `Authenticated storageState file not found at "${authPath}".\n` +
        `Create it once by running:\n` +
        `  npx playwright test --project=auth-setup --headed\n` +
        `Or pass an existing file via PLAYWRIGHT_STORAGE_STATE=/path/to/admin.json.`
    );
  }
}
