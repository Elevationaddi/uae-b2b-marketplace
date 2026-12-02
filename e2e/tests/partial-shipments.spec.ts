import { expect, test } from '@playwright/test';
import { addToCart, buyerBase, ensureAddress, placeOrder } from './support/commerce';
import { BUYER, SELLER } from './support/fulfilment-journey';
import { adminContext, createAdmin, enrolAdmin, press, samplePdf, signIn } from './support/helpers';

/**
 * Phase 9E against the real stack and dev seed (fictional companies only): the supplier posts a
 * production update and ships a paid order in two parts, the buyer follows both on the order page,
 * then support asks for goods back inside a dispute, the buyer records the return shipment and
 * the supplier confirms it arrived. Payments use the labelled sandbox only; no money moves here.
 */
test('production progress, two-part shipment and a return inside a dispute', async ({
  page,
  browser,
}) => {
  test.setTimeout(240_000);
  await signIn(page, BUYER);
  const base = await buyerBase(page);
  await ensureAddress(page, base);
  await addToCart(page);
  await placeOrder(page, base);
  await press(page.getByRole('button', { name: 'Simulate successful payment' }));
  await page.waitForURL(/\/checkouts\//);
  await expect(page.getByText('Payment confirmed')).toBeVisible({ timeout: 60_000 });
  const link = page.getByTestId('checkout-orders').getByRole('link').first();
  const orderNumber = (await link.textContent())!.trim();
  await press(link);
  await page.waitForURL(/\/orders\//);

  // Supplier: production update, then the first part of the order.
  const sellerCtx = await browser.newContext();
  const sp = await sellerCtx.newPage();
  await signIn(sp, SELLER);
  await sp.getByRole('link', { name: 'Seller centre' }).first().click();
  await sp.getByRole('link', { name: 'Orders' }).first().click();
  await press(sp.getByTestId('orders').getByRole('link', { name: orderNumber }));
  await expect(sp.getByRole('heading', { level: 1 })).toContainText(orderNumber);
  const progress = sp.getByTestId('progress-form');
  await progress.locator('summary').click();
  await progress.getByLabel('Stage').selectOption('IN_PRODUCTION');
  await progress.getByLabel(/Note for the buyer/).fill('Corrugation run booked for Tuesday.');
  await press(progress.getByRole('button', { name: 'Post update' }));
  await expect(sp.getByTestId('progress')).toContainText('Corrugation run booked');

  const dispatch = sp.getByTestId('dispatch-form');
  const qty = dispatch.getByLabel(/Quantity in this shipment/);
  const all = Number(await qty.inputValue());
  expect(all).toBeGreaterThan(1);
  await qty.fill(String(Math.floor(all / 2)));
  await dispatch.getByLabel('Carrier').fill('Emirates Test Freight');
  await press(dispatch.getByRole('button', { name: 'Record dispatch' }));
  await expect(sp.getByTestId('shipment-1')).toBeVisible();
  await expect(sp.getByTestId('remaining')).toContainText(`× ${all - Math.floor(all / 2)}`);

  // Buyer follows the progress and the first shipment.
  await page.reload();
  await expect(page.getByTestId('progress')).toContainText('In production');
  await expect(page.getByTestId('shipment-1')).toBeVisible();
  await expect(page.getByTestId('remaining')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Confirm receipt' })).toHaveCount(0);

  // Supplier: the rest, then both deliveries (choosing which one arrived).
  await sp.reload();
  await sp.getByTestId('dispatch-form').getByLabel('Carrier').fill('Emirates Test Freight');
  await press(sp.getByTestId('dispatch-form').getByRole('button', { name: 'Record dispatch' }));
  await expect(sp.getByTestId('shipment-2')).toBeVisible();
  await expect(sp.getByTestId('dispatch-form')).toHaveCount(0);
  for (const n of ['Shipment 1', 'Shipment 2']) {
    const deliver = sp.getByTestId('deliver-form');
    const which = deliver.getByLabel('Which shipment arrived?');
    if (await which.count()) await which.selectOption({ label: `${n} · Emirates Test Freight` });
    await deliver
      .getByLabel(/Proof of delivery/)
      .setInputFiles(samplePdf(`pod-${n.slice(-1)}.pdf`));
    await press(deliver.getByRole('button', { name: 'Report delivery' }));
    await expect(
      sp.getByTestId(`shipment-${n.slice(-1)}`).locator('[data-status="DELIVERED"]'),
    ).toBeVisible();
  }

  // Buyer opens a dispute about shipment 1.
  await page.reload();
  const form = page.getByTestId('dispute-form');
  await form.locator('summary').click();
  await form.getByLabel('Problem').selectOption('WRONG_ITEMS');
  await form
    .getByLabel(/Shipment concerned/)
    .selectOption({ label: 'Shipment 1 · Emirates Test Freight' });
  await form.getByLabel('What happened?').fill('The first delivery had single-wall cartons.');
  await press(form.getByRole('button', { name: 'Open a dispute' }));
  await page.waitForURL(/\/disputes\//);
  const disputeNumber = (await page.getByRole('heading', { level: 1 }).textContent())!
    .replace('Dispute', '')
    .trim();

  // Support asks for the goods back.
  const supportCtx = await adminContext(browser);
  const support = await supportCtx.newPage();
  await enrolAdmin(support, createAdmin('SUPPORT'));
  await support.goto('/en/admin/disputes');
  await press(support.getByTestId('disputes').getByRole('link', { name: disputeNumber }));
  await press(support.getByRole('button', { name: 'Assign to me' }));
  const ask = support.getByTestId('return-ret.request_submit');
  await ask.getByLabel(/Return instructions/).fill('Send to Warehouse 7, Al Quoz 3, Dubai.');
  await press(ask.getByRole('button', { name: 'Request return' }));
  await expect(support.getByTestId('return-card')).toContainText('Return requested');
  await supportCtx.close();

  // Buyer records the return; the supplier confirms it arrived.
  await page.reload();
  const ship = page.getByTestId('return-ret.ship_submit');
  await ship.getByLabel('Carrier').fill('Test Courier');
  await ship.getByLabel(/Tracking number/).fill('TC-998877');
  await press(ship.getByRole('button', { name: 'Record shipment' }));
  await expect(page.getByTestId('return-card')).toContainText('Sent back');

  await sp.goto(sp.url().replace(/\/orders\/.*/, '/disputes'));
  await press(sp.getByRole('link', { name: disputeNumber }));
  const receive = sp.getByTestId('return-ret.receive_submit');
  await receive.getByLabel('Condition on arrival').fill('Cartons back, unopened.');
  await press(receive.getByRole('button', { name: 'Confirm receipt' }));
  await expect(sp.getByTestId('return-card')).toContainText('Received by the supplier');
  await expect(sp.getByTestId('return-card')).toContainText('does not refund anything');
  await sellerCtx.close();
});
