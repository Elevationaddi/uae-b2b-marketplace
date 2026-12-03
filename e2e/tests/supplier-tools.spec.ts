import { expect, test } from '@playwright/test';
import { SELLER } from './support/fulfilment-journey';
import { signIn } from './support/helpers';

// Founder Phase 9 section 6 and P1-08: a supplier downloads the catalogue, raises one variant's
// stock by one through the bulk update (check, then apply) and opens sales analytics. Row rules,
// prices, roles and isolation are covered by apps/api/test/supplier-tools.int.test.ts.
test('supplier updates stock in bulk from the catalogue export and sees analytics', async ({
  page,
}) => {
  await signIn(page, SELLER);
  const me = await (await page.request.get('/api/v1/me')).json();
  const ws = me.data.workspaces.find((w: { kind: string }) => w.kind === 'SELLER').id;
  await page.goto(`/en/app/seller/${ws}/inventory`);
  await page.locator('a.btn', { hasText: 'Bulk stock and prices' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Bulk stock and price update' }),
  ).toBeVisible();

  const csv = await (
    await page.request.get(`/api/v1/seller/workspaces/${ws}/catalog-export.csv`)
  ).text();
  const line = csv
    .replace(/^\uFEFF/, '')
    .split('\r\n')
    .find((l) => l.includes(',PUBLISHED,'));
  expect(line).toBeTruthy();
  const [code, onHand] = line!.split(',');
  const next = Number(onHand) + 1;
  const form = page.getByTestId('bulk-update');
  const file = {
    name: 'update.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(`sku_code,on_hand\n${code},${next}\n`),
  };
  await form.getByLabel('Updated catalogue file (CSV or XLSX)').setInputFiles(file);
  await form.getByRole('button', { name: 'Check file' }).click();
  await expect(
    form.getByText('The file is valid: 1 variants would change, 0 unchanged.'),
  ).toBeVisible();
  await expect(page.getByTestId('bulk-changes')).toContainText(`${onHand} → ${next}`);
  await form.getByLabel('Updated catalogue file (CSV or XLSX)').setInputFiles(file);
  await form.getByRole('button', { name: 'Apply changes' }).click();
  await expect(form.getByText('1 variants updated.', { exact: false })).toBeVisible();

  await page.goto(`/en/app/seller/${ws}/analytics`);
  await expect(page.getByRole('heading', { level: 1, name: 'Sales analytics' })).toBeVisible();
  await expect(page.getByTestId('analytics-kpis')).toContainText('Paid orders');
});
