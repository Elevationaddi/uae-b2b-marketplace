import { expect, test } from '@playwright/test';
import { categoryId, publishedRfq, storefrontId, submittedQuote, workspaceId } from './support/api';
import { press, signIn, unique } from './support/helpers';

/**
 * C-14 structured counteroffers (P8-20): the buyer proposes a price, quantity and date on a
 * submitted quote; the supplier sees the round and answers with a revised version; the buyer sees
 * what changed. Setup (request and first quote) goes through the API; both screens are driven in
 * the browser. Seeded fictional companies only.
 */
test('buyer counteroffers, supplier answers with a revision, buyer sees the changes', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const title = unique('E2E Counteroffer cartons');
  const seller = await browser.newContext();
  const sp = await seller.newPage();
  await signIn(sp, 'seller.sales@desert-pack.test');
  const sws = await workspaceId(sp, 'SELLER');

  await signIn(page, 'buyer.procurement@falcon-trading.test');
  const bws = await workspaceId(page, 'BUYER');
  const rfq = await publishedRfq(page, bws, {
    title,
    storefrontId: await storefrontId(page, 'Desert Packaging'),
    categoryId: await categoryId(page, 'Boxes & Cartons'),
  });
  await submittedQuote(sp, sws, rfq.id);

  // Buyer: counteroffer on the submitted quote.
  await page.goto(`/en/app/buyer/${bws}/rfqs/${rfq.id}`);
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
  await press(page.getByRole('button', { name: 'Request revision' }));
  const dialog = page.getByRole('dialog');
  const fields = dialog.getByTestId('counteroffer-fields');
  await expect(fields).toContainText('Negotiation rounds left with this supplier: 3');
  await fields.getByLabel(/Proposed unit price/).fill('abc');
  await press(dialog.getByRole('button', { name: 'Request revision' }));
  await expect(fields.getByText('Enter a price in AED, for example 12.50.')).toBeVisible();
  await fields.getByLabel(/Proposed unit price/).fill('2.80');
  await fields.getByLabel(/Quantity/).fill('1200');
  await dialog.getByLabel(/Reason/).fill('We can order 1,200 if the price is 2.80.');
  await press(dialog.getByRole('button', { name: 'Request revision' }));
  await expect(page.getByText('Revision requested.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Request revision' })).toBeDisabled();

  // Supplier: sees round 1 and submits a revision at 2.90 for 1,200.
  await sp.goto(`/en/app/seller/${sws}/rfqs/${rfq.id}`);
  const nego = sp.getByTestId('negotiation');
  await expect(nego.getByTestId('counteroffer')).toContainText('Round 1 on version 1');
  await expect(nego.getByTestId('counteroffer')).toContainText('2.80');
  await expect(nego.getByTestId('counteroffer')).toContainText('Waiting for the supplier');
  await press(sp.getByRole('button', { name: 'Revise', exact: true }));
  await sp.getByLabel('Quantity', { exact: true }).fill('1200');
  await sp.getByLabel('Unit price (AED, before tax)').fill('2.90');
  await press(sp.getByRole('button', { name: 'Submit revision' }));
  await expect(sp.getByText('Revision submitted.')).toBeVisible();
  await expect(nego.getByTestId('counteroffer')).toContainText('Answered with a new version');

  // Buyer: the new version and what changed.
  await page.reload();
  await press(page.getByRole('button', { name: 'Details' }));
  const changes = page.getByTestId('version-changes');
  await expect(changes).toContainText('Changes in version 2');
  await expect(changes.getByRole('row', { name: /Unit price/ })).toContainText('3.00');
  await expect(changes.getByRole('row', { name: /Unit price/ })).toContainText('2.90');
  await expect(page.getByTestId('negotiation')).toContainText('1 of 3 negotiation rounds used');
  await seller.close();
});
