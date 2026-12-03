import { expect, test, type Browser, type Page } from '@playwright/test';
import { categoryId, publishedRfq, storefrontId, submittedQuote, workspaceId } from './support/api';
import { press, signIn, unique } from './support/helpers';

/**
 * FD-13 sample requests (P8-21) and free-sample fulfilment (P8-26). A free sample is quoted in
 * the supplier's form, accepted by the buyer without any order or payment, dispatched by the
 * supplier and confirmed by the buyer. A paid sample, once accepted, creates a checkout awaiting
 * payment like any quote. Requests are created through the API; the screens are driven in the
 * browser. Seeded fictional companies only.
 */
async function parties(page: Page, browser: Browser) {
  const ctx = await browser.newContext();
  const sp = await ctx.newPage();
  await signIn(sp, 'seller.owner@desert-pack.test');
  const sws = await workspaceId(sp, 'SELLER');
  await signIn(page, 'buyer.procurement@falcon-trading.test');
  const bws = await workspaceId(page, 'BUYER');
  const base = {
    storefrontId: await storefrontId(page, 'Desert Packaging'),
    categoryId: await categoryId(page, 'Boxes & Cartons'),
    extra: { kind: 'SAMPLE', quantity: 2 },
  };
  return { ctx, sp, sws, bws, base };
}

test('free sample: supplier quotes free, buyer accepts without an order, dispatch and receipt', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const { ctx, sp, sws, bws, base } = await parties(page, browser);
  const title = unique('E2E Free sample');
  const rfq = await publishedRfq(page, bws, { title, ...base });

  // Supplier: quote form with "Free sample" (no unit price), submit.
  await sp.goto(`/en/app/seller/${sws}/rfqs/${rfq.id}`);
  await expect(sp.getByRole('heading', { level: 1, name: title })).toBeVisible();
  const form = sp.getByTestId('quote-form');
  await form.getByLabel('Sample terms').selectOption('FREE');
  await expect(form.getByLabel(/Unit price/)).toHaveAttribute('readonly', '');
  await expect(form.getByLabel(/Unit price/)).toHaveValue(/^0(\.00)?$|^$/);
  await form.getByLabel('What is offered').fill('Two sample cartons, unprinted.');
  await press(form.getByRole('button', { name: 'Save draft' }));
  await expect(sp.getByText('Draft saved.')).toBeVisible();
  await press(sp.getByRole('button', { name: 'Submit quote' }));
  await press(sp.getByRole('dialog').getByRole('button', { name: 'Submit quote' }));
  await expect(sp.getByText('Quote submitted.')).toBeVisible();

  // Buyer: accept; no order and nothing to pay.
  await page.goto(`/en/app/buyer/${bws}/rfqs/${rfq.id}`);
  await expect(page.getByText('Sample request').first()).toBeVisible();
  await press(page.getByRole('button', { name: 'Details' }));
  await expect(page.getByText('Free sample').first()).toBeVisible();
  await press(page.getByRole('button', { name: 'Accept', exact: true }));
  await press(page.getByRole('dialog').getByRole('button', { name: 'Accept quote' }));
  await expect(
    page.getByText(/This free sample was accepted\. There is nothing to pay/),
  ).toBeVisible();
  await expect(page.getByTestId('award-order-link')).toHaveCount(0);
  const buyerCard = page.getByTestId('sample-fulfilment');
  await expect(buyerCard).toContainText('Waiting for the supplier');

  // Supplier: dispatch with a carrier and tracking reference.
  await sp.reload();
  const dispatch = sp.getByTestId('sample-dispatch');
  await dispatch.getByLabel('Carrier').fill('Fictional Courier LLC');
  await dispatch.getByLabel(/Tracking reference/).fill('FC-1001');
  await press(dispatch.getByRole('button', { name: 'Mark as dispatched' }));
  await expect(
    sp.getByText('The sample is marked as dispatched. The buyer has been told.'),
  ).toBeVisible();

  // Buyer: confirm it arrived.
  await page.reload();
  await expect(buyerCard).toContainText('Fictional Courier LLC');
  await press(buyerCard.getByTestId('sample-received'));
  await expect(
    page.getByText('Thank you. The supplier has been told the sample arrived.'),
  ).toBeVisible();
  await expect(buyerCard).toContainText('Received');
  await ctx.close();
});

test('paid sample: accepting creates a checkout awaiting payment', async ({ page, browser }) => {
  test.setTimeout(120_000);
  const { ctx, sp, sws, bws, base } = await parties(page, browser);
  const title = unique('E2E Paid sample');
  const rfq = await publishedRfq(page, bws, { title, ...base });
  await submittedQuote(sp, sws, rfq.id, {
    quantity: 2,
    sample_terms: 'PAID',
    unit_price_fils: '1500',
    shipping_fils: '2500',
  });
  await page.goto(`/en/app/buyer/${bws}/rfqs/${rfq.id}`);
  await expect(page.getByTestId('quote-comparison')).toContainText('AED 15.00 × 2');
  await press(page.getByRole('button', { name: 'Details' }));
  await expect(page.getByText('Paid sample').first()).toBeVisible();
  await press(page.getByRole('button', { name: 'Accept', exact: true }));
  await press(page.getByRole('dialog').getByRole('button', { name: 'Accept quote' }));
  await expect(page.getByRole('status').getByText('Quote accepted')).toBeVisible();
  await expect(page.getByTestId('award-order-link')).toBeVisible();
  await expect(page.getByTestId('sample-fulfilment')).toHaveCount(0);
  await ctx.close();
});
