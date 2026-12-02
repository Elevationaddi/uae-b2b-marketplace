import { expect, test } from '@playwright/test';
import { SELLER } from './support/fulfilment-journey';
import {
  adminContext,
  createAdmin,
  enrolAdmin,
  samplePdf,
  signIn,
  unique,
} from './support/helpers';

// P1-14: the supplier owner submits a certificate, compliance verifies it, and the public supplier
// page shows the platform badge. Rejection, expiry, withdrawal and roles are covered by
// apps/api/test/certificates.int.test.ts.
test('a verified certificate shows the platform badge on the supplier page', async ({
  page,
  browser,
}) => {
  test.setTimeout(120_000);
  const name = unique('ISO 9001');
  await signIn(page, SELLER);
  const me = await (await page.request.get('/api/v1/me')).json();
  const ws = me.data.workspaces.find((w: { kind: string }) => w.kind === 'SELLER').id;
  await page.goto(`/en/app/seller/${ws}/certificates`);
  await expect(page.getByRole('heading', { level: 1, name: 'Certificates' })).toBeVisible();
  const form = page.getByTestId('certificate-upload');
  await form.getByLabel('Certificate name').fill(name);
  await form.getByLabel('Issued by').fill('Fictional Certification Body');
  await form.getByLabel('Certificate file (PDF, JPG or PNG)').setInputFiles(samplePdf('iso.pdf'));
  await form.getByRole('button', { name: 'Submit for checking' }).click();
  await expect(page.getByText('Certificate submitted. Compliance will check it.')).toBeVisible();
  await expect(
    page.getByTestId('certificates').getByRole('row', { name: new RegExp(name) }),
  ).toContainText('Being checked');

  const ctx = await adminContext(browser);
  const admin = await ctx.newPage();
  await enrolAdmin(admin, createAdmin('COMPLIANCE'));
  await admin.getByRole('link', { name: 'Certificates' }).click();
  await expect(admin.getByRole('heading', { name: 'Supplier certificates' })).toBeVisible();
  const card = admin
    .getByTestId('admin-certificates')
    .getByRole('listitem')
    .filter({ hasText: name });
  await card.getByRole('button', { name: 'Verify' }).click();
  await expect(admin.getByText('Decision saved.')).toBeVisible();
  await ctx.close();

  const sf = await (await page.request.get(`/api/v1/seller/workspaces/${ws}/storefront`)).json();
  await page.goto(`/en/suppliers/${sf.data.id}`);
  await expect(page.getByTestId('verified-certificates')).toContainText(name);
  await expect(page.getByTestId('verified-certificates')).toContainText('Verified by the platform');
  // Tidy up so repeated runs do not pile up certificates on the seeded supplier.
  await page.goto(`/en/app/seller/${ws}/certificates`);
  await page
    .getByTestId('certificates')
    .getByRole('row', { name: new RegExp(name) })
    .getByRole('button', { name: 'Withdraw' })
    .click();
  await expect(page.getByText('Certificate withdrawn.')).toBeVisible();
});
