import { expect, test } from '@playwright/test';
import { adminContext, createAdmin, enrolAdmin, press } from './support/helpers';

/**
 * Phase 9G operational alerts (P9-16). Support runs the health checks on demand and sees the real
 * result; compliance can read alerts but not manage them. Acknowledge and resolve are covered by
 * apps/api/test/alerts.serial.test.ts, because live alerts here depend on the shared database.
 */
test.skip(
  ({ browserName, viewport }) => browserName !== 'chromium' || (viewport?.width ?? 1280) < 700,
  'shared alert state: runs once, on desktop Chromium',
);

test('support runs the health checks on demand; compliance only reads', async ({ browser }) => {
  test.slow();
  const ctx = await adminContext(browser);
  const page = await ctx.newPage();
  await enrolAdmin(page, createAdmin('SUPPORT'));
  await page.goto('/en/admin/alerts');
  await expect(page.getByRole('heading', { level: 1, name: 'Operational alerts' })).toBeVisible();
  await expect(page.getByTestId('alert-summary')).toBeVisible();
  await press(page.getByRole('button', { name: 'Run checks now' }));
  await expect(
    page.getByText(/^Checks finished: \d+ opened, \d+ closed automatically\.$/),
  ).toBeVisible();

  // Live alerts depend on the shared database and the running scheduler, which can close an
  // alert at any moment, so this journey never acknowledges or resolves an alert it did not create.
  await expect(
    page
      .getByTestId('alerts')
      .or(page.getByText('No live alerts. Every check passed at the last run.')),
  ).toBeVisible();
  await ctx.close();

  const cctx = await adminContext(browser);
  const compliance = await cctx.newPage();
  await enrolAdmin(compliance, createAdmin('COMPLIANCE'));
  await compliance.goto('/en/admin/alerts');
  await expect(compliance.getByTestId('alert-summary')).toBeVisible();
  await expect(compliance.getByRole('button', { name: 'Run checks now' })).toHaveCount(0);
  await expect(compliance.getByRole('button', { name: 'Acknowledge' })).toHaveCount(0);
  await cctx.close();
});
