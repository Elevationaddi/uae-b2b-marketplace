/**
 * Founder Phase 9 section 15, integration tests against PostgreSQL with TRADING_MODE=sourcing_only:
 * buyers and suppliers exchange RFQs, quotes and messages; selecting a quote records the award but
 * creates no order, checkout or payment deadline; catalogue checkout is refused.
 */
import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '@app/db';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  commerceFixtures,
  inDays,
  inHours,
  key,
  setupCommerce,
  type CommerceCtx,
} from './commerce-fixtures';

let app: INestApplication;
let prisma: PrismaClient;

const ctx = {} as CommerceCtx;
const { seller, buyer, product, addToCart } = commerceFixtures(ctx);

beforeAll(async () => {
  Object.assign(ctx, await setupCommerce({ TRADING_MODE: 'sourcing_only' }));
  ({ app, prisma } = ctx);
}, 180_000);

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe('sourcing-only pilot mode', () => {
  it('announces the mode and refuses catalogue checkout', async () => {
    const s = await seller();
    const b = await buyer();
    const p = await product(s, 100);
    const status = (await b.client.get('/platform/status').expect(200)).body.data;
    expect(status.trading_mode).toBe('sourcing_only');
    const detail = (await b.client.get(`/marketplace/products/${p.productId}`).expect(200)).body
      .data;
    expect(detail.viewer.trading).toMatchObject({ available: false, reason: 'sourcing_only' });
    // Adding to a cart is refused or, if allowed, the cart can never be checked out.
    const add = await addToCart(b, p.skuId, 10);
    if (add.status === 201) {
      const cart = (await b.client.get(`/buyer/workspaces/${b.ws}/cart`).expect(200)).body.data;
      expect(cart).toMatchObject({
        checkout_available: false,
        checkout_unavailable_reason: 'checkout.sourcing_only',
      });
    }
    await b.client
      .post(`/buyer/workspaces/${b.ws}/checkouts`, { address_id: b.addressId })
      .set('Idempotency-Key', key())
      .expect((r) => expect([409, 422]).toContain(r.status));
    expect(await prisma.checkout.count({ where: { buyerWorkspaceId: b.ws } })).toBe(0);
    // Phase 9K verification: starting a payment is refused before anything else is looked at,
    // so a checkout left over from before the switch to sourcing mode can never be paid.
    const pay = await b.client
      .post(`/buyer/workspaces/${b.ws}/checkouts/00000000-0000-4000-8000-000000000001/pay`, {})
      .set('Idempotency-Key', key())
      .expect(409);
    expect(pay.body.error.message_key).toBe('checkout.payments_disabled');
  });

  it('selecting a quote records the award with no order, checkout or payment deadline', async () => {
    const s = await seller();
    const b = await buyer();
    await product(s, 0);
    const draft = (
      await b.client
        .post(`/buyer/workspaces/${b.ws}/rfqs`, {
          title: `Pilot cartons ${randomBytes(3).toString('hex')}`,
          category_id: ctx.categoryId,
          specs: 'Printed double wall cartons, 40x30x30 cm.',
          quantity: 100,
          unit: 'CARTON',
          target_date: inDays(30),
          emirate: 'DUBAI',
          deadline: inHours(72),
        })
        .expect(201)
    ).body.data;
    const rfq = (
      await b.client
        .post(`/buyer/workspaces/${b.ws}/rfqs/${draft.id}/publish`, {
          expected_version: draft.version,
        })
        .expect(200)
    ).body.data;
    const qd = (
      await s.client
        .post(`/seller/workspaces/${s.ws}/rfqs/${rfq.id}/quote`, {
          quantity: 100,
          unit: 'CARTON',
          unit_price_fils: '1000',
          shipping_fils: '5000',
          tax_code: 'STANDARD',
          specs: 'As specified.',
          lead_days: 10,
          delivery_date: inDays(20),
          valid_until: inHours(24 * 7),
        })
        .expect(201)
    ).body.data.quotes[0];
    const q = (
      await s.client
        .post(`/seller/workspaces/${s.ws}/quotes/${qd.id}/submit`, { expected_version: qd.version })
        .expect(200)
    ).body.data.quotes[0];
    const award = (
      await b.client
        .post(`/buyer/workspaces/${b.ws}/quotes/${q.id}/accept`, { version_id: q.current.id })
        .set('Idempotency-Key', key())
        .expect(200)
    ).body.data;
    expect(award).toMatchObject({
      state: 'AWARDED',
      sourcing_only: true,
      payment_due_at: null,
      order_id: null,
      checkout_id: null,
    });
    const row = await prisma.rfq.findUniqueOrThrow({ where: { id: rfq.id } });
    expect(row).toMatchObject({ state: 'AWARDED', paymentDueAt: null });
    expect(await prisma.checkout.count({ where: { rfqId: rfq.id } })).toBe(0);
    const audit = await prisma.auditEvent.findFirstOrThrow({
      where: { action: 'rfq.awarded', resourceId: rfq.id },
    });
    expect(audit.redactedDiff).toMatchObject({ sourcing_only: true });
    const detail = (await b.client.get(`/buyer/workspaces/${b.ws}/rfqs/${rfq.id}`).expect(200)).body
      .data;
    expect(detail.payment_due_at).toBeNull();
    // The parties can still talk on the platform about the award.
    await s.client
      .post(`/workspaces/${s.ws}/conversations`, {
        rfq_id: rfq.id,
        body: 'Thank you, sending PO details.',
      })
      .expect(201);
  });
});
