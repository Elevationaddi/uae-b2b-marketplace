import { expect, test } from '@playwright/test';
import { adminContext, createAdmin, enrolAdmin } from './support/helpers';

// Matching and cases are covered by apps/api/test/settlement-reports.int.test.ts; this checks the
// screen: a file with errors is checked row by row and nothing is imported.
test('finance checks a settlement report file and sees each row error', async ({ browser }) => {
  const ctx = await adminContext(browser);
  const page = await ctx.newPage();
  await enrolAdmin(page, createAdmin('FINANCE'));
  await page.getByRole('link', { name: 'Settlement reports' }).click();
  await expect(page.getByRole('heading', { name: 'Settlement reports', level: 1 })).toBeVisible();
  const form = page.getByTestId('sr-upload');
  await form.getByLabel('Report date (Dubai)').fill('2001-03-04');
  await form.getByLabel(/Report file/).setInputFiles({
    name: 'report.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(
      'type,provider_ref,amount_fils,fee_fils,currency,occurred_at\npayment,cs_1,10.50,0,AED,\n',
    ),
  });
  await form.getByRole('button', { name: 'Check file' }).click();
  const errors = page.getByTestId('sr-errors');
  await expect(errors).toContainText('Row 2, amount_fils: not in the expected format');
  await expect(page.getByTestId('sr-sandbox')).toBeVisible();
  await ctx.close();
});
