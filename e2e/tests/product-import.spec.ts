import { expect, test } from '@playwright/test';
import { SELLER } from './support/fulfilment-journey';
import { signIn, unique } from './support/helpers';

// P1-09: a supplier checks a file with errors, fixes it and imports drafts. Row rules, XLSX,
// 500 rows and isolation are covered by apps/api/test/product-import.int.test.ts.
test('supplier checks then imports products from a CSV as drafts', async ({ page }) => {
  await signIn(page, SELLER);
  const me = await (await page.request.get('/api/v1/me')).json();
  const ws = me.data.workspaces.find((w: { kind: string }) => w.kind === 'SELLER').id;
  await page.goto(`/en/app/seller/${ws}/products`);
  await page.getByRole('link', { name: 'Import products' }).click();
  await expect(
    page.getByRole('heading', { level: 1, name: 'Import products from a file' }),
  ).toBeVisible();
  await expect(page.getByTestId('import-categories')).toContainText('boxes-cartons');

  const code = unique('IMP')
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '')
    .slice(0, 30);
  const header = 'sku_code,title_en,category,price_aed,moq,stock';
  const form = page.getByTestId('product-import');
  await form.getByLabel('CSV or Excel file').setInputFiles({
    name: 'products.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(`${header}\n${code},Imported test carton,no-such-code,9.99,10,50\n`),
  });
  await form.getByRole('button', { name: 'Check file' }).click();
  await expect(page.getByTestId('import-errors')).toContainText(
    'Row 2, category: unknown or unavailable category code',
  );

  await form.getByLabel('CSV or Excel file').setInputFiles({
    name: 'products.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(`${header}\n${code},Imported test carton,boxes-cartons,9.99,10,50\n`),
  });
  await form.getByRole('button', { name: 'Check file' }).click();
  await expect(form.getByText('All 1 rows are valid.')).toBeVisible();
  await form.getByRole('button', { name: 'Import as drafts' }).click();
  await expect(form.getByText('1 draft products created.')).toBeVisible();
  await page.getByTestId('import-created').getByRole('link').first().click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Imported test carton');
});
