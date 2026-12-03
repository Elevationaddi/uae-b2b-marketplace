import { expect, test } from '@playwright/test';
import { buyerBase, ensureAddress, openSellerOrder, placePaidOrder } from './support/commerce';
import { BUYER2 as BUYER, SELLER } from './support/fulfilment-journey';
import { adminContext, createAdmin, enrolAdmin, press, signIn, stepUp } from './support/helpers';

/**
 * Order cancellations before dispatch, against the real stack and dev seed (fictional companies,
 * labelled sandbox payments): the buyer asks to cancel a ready-stock order (FD-09, P8-19) and the
 * supplier can no longer dispatch it; the supplier cancels another (C-07, P8-14). Both go to a
 * full refund that finance must approve; nothing is refunded automatically. Also: per-emirate
 * delivery and collection (C-10), checkout policy acceptance (P9-15), the supplier's monthly
 * statement (P1-07, P9-9) and a labelled sandbox chargeback worked by finance (P9-6).
 */
// These tests place real (sandbox) orders from one dedicated fictional buyer: they run one after
// another, on desktop Chromium only, so no two of them share the buyer's cart at the same time.
// The business rules are browser-independent; other browsers are covered by the other journeys.
test.describe.configure({ mode: 'serial' });
test.skip(
  ({ browserName, viewport }) => browserName !== 'chromium' || (viewport?.width ?? 1280) < 700,
  'order-placing journeys run once, on desktop Chromium',
);

test('buyer asks to cancel before dispatch; the supplier cannot dispatch while it is reviewed', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await signIn(page, BUYER);
  const orderNumber = await placePaidOrder(page);
  await press(page.getByRole('button', { name: 'Request cancellation' }));
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText(`Ask to cancel order ${orderNumber}?`);
  await dialog.getByLabel('Reason').fill('Ordered the wrong size.');
  await press(dialog.getByRole('button', { name: 'Request cancellation' }));
  const status = page.getByTestId('buyer-cancel-status');
  await expect(status).toContainText('Ordered the wrong size.');
  await expect(status).toContainText('A full refund is awaiting finance approval.');
  await expect(page.getByRole('button', { name: 'Request cancellation' })).toHaveCount(0);

  const ctx = await browser.newContext();
  const sp = await ctx.newPage();
  await signIn(sp, SELLER);
  await openSellerOrder(sp, orderNumber);
  await expect(sp.getByTestId('buyer-cancel-status')).toContainText('Ordered the wrong size.');
  await expect(sp.getByTestId('dispatch-form')).toHaveCount(0);
  await ctx.close();
});

test('supplier cancels a paid order; the buyer sees the pending full refund', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await signIn(page, BUYER);
  const orderNumber = await placePaidOrder(page);
  const orderUrl = page.url();

  const ctx = await browser.newContext();
  const sp = await ctx.newPage();
  await signIn(sp, SELLER);
  await stepUp(sp, SELLER); // Phase 9K: a supplier cancellation refunds money (sensitive).
  await openSellerOrder(sp, orderNumber);
  await press(sp.getByRole('button', { name: 'Cancel order' }));
  const dialog = sp.getByRole('dialog');
  await expect(dialog).toContainText('refunded in full');
  await dialog.getByLabel('Reason for the buyer').fill('Raw board out of stock this month.');
  await press(dialog.getByRole('button', { name: 'Cancel order' }));
  await expect(sp.getByText(/Raw board out of stock this month\./).first()).toBeVisible();
  await expect(sp.getByTestId('dispatch-form')).toHaveCount(0);

  await page.goto(orderUrl);
  await expect(page.getByText(/Raw board out of stock this month\./).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Request cancellation' })).toHaveCount(0);
  await ctx.close();
});

test('per-emirate delivery fee and free buyer collection, chosen at checkout', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const instructions = 'Gate 3, Dubai Investments Park. Sunday to Thursday, 8:00 to 16:00.';

  // Supplier (Gulf Weave): Dubai delivery at AED 42.00, and free collection in Dubai.
  const ctx = await browser.newContext();
  const sp = await ctx.newPage();
  await signIn(sp, 'seller.owner@gulf-weave.test');
  await sp.getByRole('link', { name: 'Seller centre' }).first().click();
  await sp.getByRole('link', { name: 'Storefront' }).first().click();
  const terms = sp.getByTestId('delivery-terms');
  await terms.getByLabel('Deliver here: Dubai').check();
  await terms.getByLabel('Fee per order (AED): Dubai').fill('42.00');
  await terms.getByLabel('Typical delivery time (days): Dubai').fill('2');
  const collection = terms.getByTestId('collection-terms');
  await collection.getByLabel('Offer free collection').check();
  await collection.getByLabel('Collection emirate').selectOption('DUBAI');
  await collection.getByLabel('Collection instructions (English)').fill(instructions);
  await press(terms.getByRole('button', { name: 'Save delivery terms' }));
  await expect(terms.getByRole('alert').or(terms.getByRole('status')).first()).toBeVisible();
  await ctx.close();

  // Buyer: the Dubai fee is offered, collection is chosen instead.
  await signIn(page, BUYER);
  const base = await buyerBase(page);
  await ensureAddress(page, base);
  await page.goto(`/en/search?q=${encodeURIComponent('polo shirt pique')}`);
  await press(
    page
      .getByTestId('product-card')
      .filter({ hasText: 'Polo Shirt' })
      .first()
      .getByRole('link')
      .first(),
  );
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Polo Shirt');
  const add = page.getByTestId('add-to-cart');
  await press(add.getByRole('button', { name: 'Add to cart' }));
  await expect(add.getByRole('status')).toContainText('Added to your cart.');

  await page.goto(`${base}/checkout`);
  const group = page.getByTestId('checkout-group').filter({ hasText: 'Gulf Weave' });
  const method = group.getByTestId('delivery-method');
  await expect(method).toContainText('Supplier delivery · AED 42.00');
  await method.getByLabel(/Collect it myself in Dubai \(free\)/).click();
  await expect(method.getByLabel(/Collect it myself/)).toBeChecked();
  const summary = page.getByTestId('checkout-summary');
  await summary.getByRole('checkbox').check();
  await press(summary.getByRole('button', { name: 'Place order and pay' }));
  await page.waitForURL(/\/sandbox-pay\//);
  await press(page.getByRole('button', { name: 'Simulate successful payment' }));
  await page.waitForURL(/\/checkouts\//);
  await expect(page.getByText('Payment confirmed')).toBeVisible({ timeout: 60_000 });
  await press(page.getByTestId('checkout-orders').getByRole('link').first());
  await page.waitForURL(/\/orders\//);
  const delivery = page.getByTestId('order-delivery-method');
  await expect(delivery).toContainText('Collection in Dubai');
  await expect(delivery.getByTestId('collection-instructions')).toContainText('Gate 3');
});

test('checkout records policy acceptance; the sale shows on the supplier statement and CSV', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await signIn(page, BUYER);
  const orderNumber = await placePaidOrder(page);
  // Phase 9F: the checkout policies (drafts, labelled as such) are accepted with the order.
  await page.goto('/en/app/policies');
  await expect(page.getByTestId('policy-history')).toContainText('Checkout or quote acceptance');

  const ctx = await browser.newContext();
  const sp = await ctx.newPage();
  await signIn(sp, SELLER);
  const me = await (await sp.request.get('/api/v1/me')).json();
  const ws = me.data.workspaces.find((w: { kind: string }) => w.kind === 'SELLER');
  await sp.goto(`/en/app/seller/${ws.id}/finance`);
  const section = sp.locator('section', {
    has: sp.getByRole('heading', { name: 'Monthly statements' }),
  });
  const statement = section.getByTestId('seller-statement');
  await expect(statement.getByText('Ties to the ledger')).toBeVisible();
  const sale = statement
    .getByTestId('statement-lines')
    .getByRole('row')
    .filter({ hasText: orderNumber });
  await expect(sale.first()).toContainText('Sale');
  const csv = await sp.request.get(
    (await section.getByRole('link', { name: 'Download CSV' }).getAttribute('href'))!,
  );
  expect(csv.status()).toBe(200);
  expect(await csv.text()).toContain(orderNumber);
  await ctx.close();
});

test('finance records a sandbox chargeback on a paid order, adds evidence and sees it won', async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  await signIn(page, BUYER);
  const orderNumber = await placePaidOrder(page);
  const orderId = page.url().match(/\/orders\/([0-9a-f-]{36})/)![1]!;

  const ctx = await adminContext(browser);
  const admin = await ctx.newPage();
  await enrolAdmin(admin, createAdmin('FINANCE'));
  await admin.goto('/en/admin/chargebacks');
  const sim = admin.getByTestId('cb-simulate');
  await sim.getByLabel('Order ID').fill(orderId);
  await sim.getByLabel('Amount (fils)').fill('500');
  await sim.getByLabel('Reason').selectOption('product_not_received');
  await press(sim.getByRole('button', { name: 'Simulate a chargeback' }));
  await expect(sim.getByText('Simulated notice queued.')).toBeVisible();

  // The labelled sandbox notice goes through the same provider-event pipeline as a real one.
  const row = admin.getByTestId('chargebacks').getByRole('row').filter({ hasText: orderNumber });
  await expect(async () => {
    await admin.reload();
    await expect(row).toHaveCount(1, { timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await expect(row).toContainText('Open');
  await expect(row).toContainText('Goods not received');
  await press(row.getByRole('button', { name: 'Evidence note' }));
  const dialog = admin.getByRole('dialog');
  await dialog.getByLabel('Evidence note').fill('Signed delivery note and dispatch photos sent.');
  await press(dialog.getByRole('button', { name: 'Save' }));
  await expect(row).toContainText('Signed delivery note and dispatch photos sent.');
  await press(row.getByRole('button', { name: 'Simulate won' }));
  await expect(async () => {
    await admin.reload();
    await expect(row).toContainText('Won', { timeout: 2_000 });
  }).toPass({ timeout: 60_000 });
  await ctx.close();
});
