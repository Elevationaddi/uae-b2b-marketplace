import { expect, test } from '@playwright/test';
import { api } from './support/api';
import { adminContext, createAdmin, enrolAdmin, press, signIn, stepUp } from './support/helpers';

/**
 * C-19 company data rights (P8-24): an owner downloads the company's data and asks to close the
 * company; compliance places a legal hold, sees that it blocks closure, declines the request and
 * releases the hold. Uses the seeded draft company (Palm Office Supplies, fictional) so no trading
 * company is affected, and never approves a closure. One company, so it runs once, on desktop
 * Chromium.
 */
test.skip(
  ({ browserName, viewport }) => browserName !== 'chromium' || (viewport?.width ?? 1280) < 700,
  'shared company state: runs once, on desktop Chromium',
);

test('owner exports company data and asks to close; compliance holds and declines', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  await signIn(page, 'draft.owner@palm-office.test');
  const me = await api<{ workspaces: { company: { id: string } }[] }>(page, 'GET', '/me');
  const companyId = me.workspaces[0]!.company.id;
  // Phase 9K: data rights are sensitive actions (fresh two-step confirmation).
  await stepUp(page, 'draft.owner@palm-office.test');
  await page.goto(`/en/app/company/${companyId}`);
  const card = page.getByTestId('data-rights');
  await expect(card.getByRole('heading', { name: 'Company data and closure' })).toBeVisible();

  // Data file: prepared on request, downloadable by this owner only.
  const downloads = card.getByRole('link', { name: 'Download' });
  await expect(card.getByRole('button', { name: 'Prepare data file' })).toBeEnabled();
  const before = await downloads.count();
  await press(card.getByRole('button', { name: 'Prepare data file' }));
  // A fresh database prepares a new file; repeated local runs hit the 3-a-day limit instead,
  // which is the documented rule, so either outcome is checked explicitly.
  const limit = card.getByText('You can prepare at most 3 data files a day.');
  await expect(async () => {
    expect((await downloads.count()) > before || (await limit.isVisible())).toBe(true);
  }).toPass({ timeout: 30_000 });
  if (await limit.isVisible()) expect(before).toBeGreaterThanOrEqual(3);
  else await expect(downloads).toHaveCount(before + 1);
  const download = downloads.first();
  const res = await page.request.get((await download.getAttribute('href'))!);
  expect(res.status()).toBe(200);

  // Closure request (withdraw any left from an earlier run first).
  const withdraw = card.getByRole('button', { name: 'Withdraw closure request' });
  if (await withdraw.isVisible()) {
    await press(withdraw);
    await expect(card.getByText('Closure request withdrawn')).toBeVisible();
  }
  await card.getByLabel('Why do you want to close the company?').fill('E2E: testing closure.');
  await press(card.getByRole('button', { name: 'Ask to close the company' }));
  await expect(card.getByText('Closure requested, waiting for review')).toBeVisible();

  // Compliance: legal hold blocks closure; the request is declined; the hold is released.
  const ctx = await adminContext(browser);
  const admin = await ctx.newPage();
  await enrolAdmin(admin, createAdmin('COMPLIANCE'));
  await admin.goto(`/en/admin/companies/${companyId}`);
  const panel = admin.getByTestId('admin-data-rights');
  await expect(panel.getByText('E2E: testing closure.')).toBeVisible();
  await panel.getByLabel('Reason', { exact: true }).fill('E2E: records requested by an authority.');
  await press(panel.getByRole('button', { name: /Place (another )?legal hold/ }));
  await expect(panel.getByText('Active legal hold')).toBeVisible();
  await panel.getByLabel('Decision').selectOption('reject');
  await panel.getByLabel('Reason', { exact: true }).fill('E2E: a legal hold is active.');
  await press(panel.getByRole('button', { name: 'Record decision' }));
  await expect(panel.getByText('E2E: testing closure.')).toHaveCount(0);
  const releases = panel.getByRole('button', { name: 'Release' });
  // Release every active hold (earlier runs may have left some), one at a time.
  for (let n = await releases.count(); n > 0; n--) {
    await panel.getByLabel('Reason', { exact: true }).fill('E2E: hold no longer needed.');
    await press(releases.first());
    await expect(releases).toHaveCount(n - 1);
  }
  await expect(panel.getByText('Active legal hold')).toHaveCount(0);
  await ctx.close();

  await page.reload();
  await expect(card.getByText('Closure request declined')).toBeVisible();
  await expect(card.getByText('E2E: a legal hold is active.')).toBeVisible();
});
