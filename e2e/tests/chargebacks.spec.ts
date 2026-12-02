import { expect, test } from '@playwright/test';
import { adminContext, createAdmin, enrolAdmin } from './support/helpers';

// The full chargeback flow (holds, payout cancellation, recoveries, ledger) is covered by
// apps/api/test/chargebacks.int.test.ts; this checks the finance screen and its sandbox labels.
test('finance sees the chargebacks screen with the sandbox simulation labelled', async ({
  browser,
}) => {
  const ctx = await adminContext(browser);
  const page = await ctx.newPage();
  await enrolAdmin(page, createAdmin('FINANCE'));
  await page.getByRole('link', { name: 'Chargebacks' }).click();
  await expect(
    page.getByRole('heading', { name: 'Chargebacks and supplier recoveries' }),
  ).toBeVisible();
  await expect(page.getByTestId('cb-summary')).toBeVisible();
  await expect(page.getByTestId('sandbox-notice')).toBeVisible();
  const sim = page.getByTestId('cb-simulate');
  await expect(sim).toBeVisible();
  // Server-side validation answers inline; nothing is queued for an empty form.
  await sim.getByRole('button', { name: 'Simulate a chargeback' }).click();
  await expect(sim.getByText(/required|valid/i).first()).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Supplier recoveries', exact: true }),
  ).toBeVisible();
  await ctx.close();
});
