/**
 * Founder Phase 9 section 5: buyer dashboard, integration tests against PostgreSQL. Counts come
 * from the buyer's own workspace only; a pending checkout and a paid order show up; spend matches
 * the monthly spend endpoint; other companies and seller workspaces get 404.
 */
import type { INestApplication } from '@nestjs/common';
import { completeSandboxSession, type PrismaClient } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  commerceFixtures,
  setupCommerce,
  type Buyer,
  type CommerceCtx,
  type Seller,
} from './commerce-fixtures';
import { processEvents, signedInUser } from './helpers';

let app: INestApplication;
let prisma: PrismaClient;

const ctx = {} as CommerceCtx;
const { seller, buyer, product, addToCart, checkoutFor, startPayment, deliverQueued } =
  commerceFixtures(ctx);

async function paidOrder(s: Seller, b: Buyer) {
  const p = await product(s, 500);
  await addToCart(b, p.skuId, 20).expect(201);
  const c = await checkoutFor(b);
  const sessionId = await startPayment(b, c.id);
  expect(await completeSandboxSession(prisma, sessionId, 'success')).toBe(true);
  await deliverQueued(sessionId);
  await processEvents(prisma);
  return prisma.order.findUniqueOrThrow({ where: { id: c.orders[0].id as string } });
}
const overview = (b: Buyer) => b.client.get(`/buyer/workspaces/${b.ws}/overview`);

beforeAll(async () => {
  Object.assign(ctx, await setupCommerce());
  ({ app, prisma } = ctx);
}, 180_000);

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe('buyer dashboard', () => {
  it('starts empty, then shows a paid order, a pending checkout and spend', async () => {
    const s = await seller();
    const b = await buyer();
    const empty = (await overview(b).expect(200)).body.data;
    expect(empty).toMatchObject({
      attention: {
        checkouts_awaiting_payment: 0,
        quotes_to_review: 0,
        deliveries_to_confirm: 0,
        open_disputes: 0,
        open_support_tickets: 0,
      },
      orders: { in_progress: 0, delivered: 0, completed: 0, cancelled: 0 },
      open_rfqs: 0,
      spend: { currency: 'AED', this_month_net_fils: '0', last_12_months_net_fils: '0' },
      recent_orders: [],
    });

    const order = await paidOrder(s, b);
    const p = await product(s, 500);
    await addToCart(b, p.skuId, 10).expect(201);
    await checkoutFor(b);

    const d = (await overview(b).expect(200)).body.data;
    expect(d.attention.checkouts_awaiting_payment).toBe(1);
    expect(d.orders.in_progress).toBe(1);
    expect(d.recent_orders[0]).toBeDefined();
    const paid = d.recent_orders.find((r: { id: string }) => r.id === order.id);
    expect(paid).toMatchObject({
      number: order.number,
      state: 'CONFIRMED',
      total_fils: order.totalFils.toString(),
      supplier: expect.any(String),
    });
    expect(paid.supplier.length).toBeGreaterThan(0);
    const spend = (await b.client.get(`/buyer/workspaces/${b.ws}/spend`).expect(200)).body.data;
    expect(d.spend.last_12_months_net_fils).toBe(spend.total_net_fils);
    expect(d.spend.this_month_net_fils).toBe(order.totalFils.toString());
  });

  it('is scoped to the buyer workspace: outsiders and seller workspaces get 404', async () => {
    const b = await buyer();
    const other = await buyer();
    const s = await seller();
    await other.client.get(`/buyer/workspaces/${b.ws}/overview`).expect(404);
    await s.client.get(`/buyer/workspaces/${s.ws}/overview`).expect(404);
    const { client: stranger } = await signedInUser(app, ctx.env, prisma, 'stranger');
    await stranger.get(`/buyer/workspaces/${b.ws}/overview`).expect(404);
  });
});
