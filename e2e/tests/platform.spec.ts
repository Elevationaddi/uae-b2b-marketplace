import { expect, test } from '@playwright/test';
import { adminContext, createAdmin, enrolAdmin } from './support/helpers';

// Viewing only: pausing is platform-wide and would disturb the parallel browser tests. Pausing and
// resuming are covered by apps/api/test/platform-switches.serial.test.ts.
test('a super-admin sees the emergency controls and what each pause does', async ({ browser }) => {
  const ctx = await adminContext(browser);
  const page = await ctx.newPage();
  await enrolAdmin(page, createAdmin('SUPER_ADMIN'));
  await page.getByRole('link', { name: 'Emergency controls' }).click();
  const table = page.getByTestId('platform-switches');
  await expect(table.getByRole('row')).toHaveCount(10);
  const row = table.getByRole('row', { name: /^Checkout Buyers/ });
  await row.getByRole('button', { name: 'Pause' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Buyers cannot start a checkout')).toBeVisible();
  await expect(dialog.getByLabel('Your authenticator code')).toBeVisible();
  await dialog.getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('link', { name: 'Operational settings' }).click();
  const settings = page.getByTestId('operational-settings');
  await expect(settings.getByRole('row')).toHaveCount(5);
  await expect(settings.getByText('Stock reservation at checkout')).toBeVisible();
  await ctx.close();
});
