import { expect, test } from '@playwright/test';
import { adminContext, createAdmin, enrolAdmin, press } from './support/helpers';

/**
 * Phase 9G operational alerts (P9-16). Support runs the health checks on demand and sees the real
 * result; compliance can read alerts but not manage them. Which alerts are live depends on the
 * shared database, so the acknowledge/resolve steps run only when an open alert exists; the
 * deterministic open/refresh/resolve rules are covered by apps/api/test/alerts.serial.test.ts.
 */
test.skip(
  ({ browserName, viewport }) => browserName !== 'chromium' || (viewport?.width ?? 1280) < 700,
  'shared alert state: runs once, on desktop Chromium',
);

test('support runs the health checks and works an alert; compliance only reads', async ({
  browser,
}) => {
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

  const open = page
    .getByTestId('alerts')
    .getByRole('listitem')
    .filter({
      has: page.getByRole('button', { name: 'Acknowledge' }),
    });
  if ((await open.count()) > 0) {
    test.info().annotations.push({ type: 'alert-lifecycle', description: 'exercised' });
    const first = open.first();
    const key = (await first.getAttribute('data-key'))!;
    await press(first.getByRole('button', { name: 'Acknowledge' }));
    const item = page.locator(`[data-testid="alerts"] > li[data-key="${key}"]`).first();
    await expect(item.getByText(/^Acknowledged by /)).toBeVisible();
    await press(item.getByRole('button', { name: 'Resolve' }));
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Resolution note').fill('E2E: checked and handled.');
    await press(dialog.getByRole('button', { name: 'Resolve' }));
    await page.getByLabel('Show').selectOption('RESOLVED');
    await expect(
      page.getByTestId('alerts').getByText('E2E: checked and handled.').first(),
    ).toBeVisible();
  } else {
    test.info().annotations.push({ type: 'alert-lifecycle', description: 'no open alert' });
    await expect(
      page.getByText('No live alerts. Every check passed at the last run.'),
    ).toBeVisible();
  }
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
