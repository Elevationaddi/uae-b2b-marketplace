/**
 * Roadmap P1-16 order-linked messaging, integration tests against PostgreSQL: either party of an
 * order writes about it in one conversation per order, separate from their general conversation;
 * outsiders get 404 and roles without messaging get 403.
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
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
let env: AppEnv;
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

beforeAll(async () => {
  Object.assign(ctx, await setupCommerce());
  ({ app, env, prisma } = ctx);
}, 180_000);

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe('P1-16 order-linked messaging', () => {
  it('one conversation per order for both parties, separate from the general one', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await paidOrder(s, b);
    const start = (client: Buyer['client'], ws: string, body: string) =>
      client.post(`/workspaces/${ws}/conversations`, { order_id: o.id, body });

    const first = (await start(b.client, b.ws, 'Can you confirm the pallet size?').expect(201)).body
      .data;
    expect(first).toMatchObject({ order: { id: o.id, number: o.number }, rfq: null });
    const reply = (await start(s.client, s.ws, 'Yes, 120 x 100 cm.').expect(201)).body.data;
    expect(reply.id).toBe(first.id);
    const msgs = (
      await s.client.get(`/workspaces/${s.ws}/conversations/${first.id}/messages`).expect(200)
    ).body.data as { body: string }[];
    expect(msgs.map((m) => m.body).sort()).toEqual([
      'Can you confirm the pallet size?',
      'Yes, 120 x 100 cm.',
    ]);
    const sellerList = (await s.client.get(`/workspaces/${s.ws}/conversations`).expect(200)).body
      .data as { id: string; order: { number: string } | null }[];
    expect(sellerList.find((c) => c.id === first.id)?.order?.number).toBe(o.number);
    const note = await prisma.notification.findFirst({
      where: { type: 'message.new', payload: { path: ['conversation_id'], equals: first.id } },
    });
    expect(note?.payload).toMatchObject({ order_number: o.number });

    // The general conversation with the same supplier is a different thread.
    const sf = await prisma.storefront.findUniqueOrThrow({ where: { sellerWorkspaceId: s.ws } });
    const general = (
      await b.client
        .post(`/workspaces/${b.ws}/conversations`, { storefront_id: sf.id, body: 'Catalogue?' })
        .expect(201)
    ).body.data;
    expect(general.id).not.toBe(first.id);
    expect(general.order).toBeNull();
  });

  it('outsiders get 404, roles without messaging 403, and one subject only', async () => {
    const s = await seller();
    const b = await buyer();
    const other = await buyer();
    const otherSeller = await seller();
    const o = await paidOrder(s, b);
    await other.client
      .post(`/workspaces/${other.ws}/conversations`, { order_id: o.id, body: 'Hello there' })
      .expect(404);
    await otherSeller.client
      .post(`/workspaces/${otherSeller.ws}/conversations`, { order_id: o.id, body: 'Hello there' })
      .expect(404);
    const sf = await prisma.storefront.findUniqueOrThrow({ where: { sellerWorkspaceId: s.ws } });
    await b.client
      .post(`/workspaces/${b.ws}/conversations`, {
        order_id: o.id,
        storefront_id: sf.id,
        body: 'Hello there',
      })
      .expect(422);
    const wh = await signedInUser(app, env, prisma, 'warehouse');
    const u = await prisma.user.findUniqueOrThrow({ where: { email: wh.email } });
    await prisma.membership.create({
      data: { workspaceId: s.ws, userId: u.id, role: 'WAREHOUSE' },
    });
    await wh.client
      .post(`/workspaces/${s.ws}/conversations`, { order_id: o.id, body: 'Dispatch today' })
      .expect(403);
  });
});
