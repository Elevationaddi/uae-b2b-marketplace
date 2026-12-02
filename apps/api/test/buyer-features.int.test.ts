/**
 * Phase 9D buyer features, integration tests against PostgreSQL: the buyer's purchase-order
 * reference reaches the invoice drafts and the order notifications (P1-03); "Buy again" puts an
 * earlier order back in the cart at today's prices and reports what cannot be added (P1-06).
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import { completeSandboxSession, type PrismaClient } from '@app/db';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  commerceFixtures,
  setupCommerce,
  type Buyer,
  type CommerceCtx,
  type Seller,
} from './commerce-fixtures';
import { processEvents } from './helpers';

let app: INestApplication;
let env: AppEnv;
let prisma: PrismaClient;

const ctx = {} as CommerceCtx;
const { seller, buyer, product, addToCart, startPayment, deliverQueued } = commerceFixtures(ctx);
const key = () => randomBytes(16).toString('hex');

/** Pays a checkout for the buyer's current cart, optionally with a PO reference. */
async function paidCheckout(b: Buyer, po?: string) {
  const preview = (
    await b.client
      .post(`/buyer/workspaces/${b.ws}/checkout/preview`, { address_id: b.addressId })
      .expect(200)
  ).body.data;
  const c = (
    await b.client
      .post(`/buyer/workspaces/${b.ws}/checkouts`, {
        address_id: b.addressId,
        preview_hash: preview.preview_hash,
        accept_terms: true,
        ...(po ? { po_reference: po } : {}),
      })
      .set('Idempotency-Key', key())
      .expect(201)
  ).body.data;
  const sessionId = await startPayment(b, c.id);
  expect(await completeSandboxSession(prisma, sessionId, 'success')).toBe(true);
  await deliverQueued(sessionId);
  await processEvents(prisma);
  return c.orders[0].id as string;
}

const reorder = (b: Buyer, id: string) =>
  b.client.post(`/buyer/workspaces/${b.ws}/orders/${id}/reorder`);

beforeAll(async () => {
  Object.assign(ctx, await setupCommerce());
  ({ app, env, prisma } = ctx);
  void env;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe('Phase 9D purchase-order references (P1-03)', () => {
  it('the PO reference is on both invoice drafts and in the order notifications', async () => {
    const s: Seller = await seller();
    const b: Buyer = await buyer();
    const p = await product(s, 100);
    await addToCart(b, p.skuId, 10).expect(201);
    const id = await paidCheckout(b, 'PO-7731/B');

    const bd = (
      await b.client.get(`/buyer/workspaces/${b.ws}/orders/${id}/invoice-draft`).expect(200)
    ).body.data;
    expect(bd.po_reference).toBe('PO-7731/B');
    const sd = (
      await s.client.get(`/seller/workspaces/${s.ws}/orders/${id}/invoice-draft`).expect(200)
    ).body.data;
    expect(sd.po_reference).toBe('PO-7731/B');

    const seen = await prisma.notification.findMany({
      where: {
        type: { in: ['order.paid', 'order.received'] },
        payload: { path: ['order_id'], equals: id },
      },
    });
    expect(seen.map((n) => n.type).sort()).toEqual(['order.paid', 'order.received']);
    for (const n of seen) expect(n.payload).toMatchObject({ po_reference: 'PO-7731/B' });

    // Without a PO the field is null and the notification carries none.
    await addToCart(b, p.skuId, 10).expect(201);
    const plain = await paidCheckout(b);
    const pd = (
      await b.client.get(`/buyer/workspaces/${b.ws}/orders/${plain}/invoice-draft`).expect(200)
    ).body.data;
    expect(pd.po_reference).toBeNull();
    const n = await prisma.notification.findFirstOrThrow({
      where: { type: 'order.received', payload: { path: ['order_id'], equals: plain } },
    });
    expect(n.payload).not.toHaveProperty('po_reference');
  }, 90_000);
});

describe('Phase 9D buy again (P1-06)', () => {
  it('re-adds the lines at today’s prices and reports what cannot be added', async () => {
    const s = await seller();
    const b = await buyer();
    const a = await product(s, 100, '1000');
    const c = await product(s, 30, '2000');
    await addToCart(b, a.skuId, 10).expect(201);
    await addToCart(b, c.skuId, 20).expect(201);
    const id = await paidCheckout(b);
    expect(
      (await b.client.get(`/buyer/workspaces/${b.ws}/cart`).expect(200)).body.data.line_count,
    ).toBe(0);

    // Since then: product A got dearer; product C has only 10 left (20 were sold, 10 remain).
    await prisma.priceTier.updateMany({
      where: { skuId: a.skuId },
      data: { unitPriceFils: 1250n },
    });
    const r = (await reorder(b, id).expect(200)).body.data;
    expect(r.added).toEqual([
      expect.objectContaining({
        quantity: 10,
        previous_unit_price_fils: '1000',
        unit_price_fils: '1250',
      }),
    ]);
    expect(r.unavailable).toEqual([
      expect.objectContaining({ quantity: 20, reason: 'cart.insufficient_stock' }),
    ]);
    expect(r.cart.line_count).toBe(1);
    expect(r.cart.merchandise_fils).toBe('12500');

    // Buying again adds to what is already in the cart, within the same checks.
    const again = (await reorder(b, id).expect(200)).body.data;
    expect(again.cart.groups[0].lines[0].quantity).toBe(20);

    // A product no longer sold is reported, not added.
    await prisma.sku.update({ where: { id: a.skuId }, data: { active: false } });
    const gone = (await reorder(b, id).expect(200)).body.data;
    expect(gone.added).toEqual([]);
    expect(gone.unavailable.map((u: { reason: string }) => u.reason).sort()).toEqual([
      'cart.insufficient_stock',
      'reorder.not_available',
    ]);
  }, 90_000);

  it('only the ordering buyer workspace can buy again; others get 404', async () => {
    const s = await seller();
    const b = await buyer();
    const other = await buyer();
    const p = await product(s, 100);
    await addToCart(b, p.skuId, 10).expect(201);
    const id = await paidCheckout(b);
    await reorder(other, id).expect(404);
    // The supplier cannot use the buyer route for its own sale.
    await s.client.post(`/buyer/workspaces/${s.ws}/orders/${id}/reorder`).expect(404);
    await reorder(b, '00000000-0000-4000-8000-000000000000').expect(404);
  }, 90_000);
});
