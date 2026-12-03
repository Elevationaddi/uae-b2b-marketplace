/**
 * Phase 9E (P1-04, P1-05) integration tests against PostgreSQL: production progress updates on a
 * paid order (photo, buyer timeline, notification, audit), an order shipped in two parts with
 * per-shipment delivery and proof, the dispute window starting at the last delivery, a dispute on
 * one part, no full cancellation once part has left, return shipments inside a dispute (P2-10)
 * and tenant isolation.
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
import { Client, SAMPLE_PDF, loggedInAdmin, processEvents } from './helpers';

let app: INestApplication;
let prisma: PrismaClient;
let support: Client;

const ctx = {} as CommerceCtx;
const { seller, buyer, product, addToCart, checkoutFor, startPayment, deliverQueued } =
  commerceFixtures(ctx);

/** Smallest PNG the type sniffer accepts (signature and an IHDR chunk header). */
const SAMPLE_PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('0000000d49484452000000010000000108060000001f15c489', 'hex'),
]);
const DAY = 86_400_000;

beforeAll(async () => {
  Object.assign(ctx, await setupCommerce());
  ({ app, prisma } = ctx);
  support = (await loggedInAdmin(app, ctx.env, prisma, ['SUPPORT'])).client;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

/** A CONFIRMED order for 100 cartons on one line. */
async function paidOrder(s: Seller, b: Buyer) {
  const p = await product(s, 500);
  await addToCart(b, p.skuId, 100).expect(201);
  const c = await checkoutFor(b);
  const sessionId = await startPayment(b, c.id);
  expect(await completeSandboxSession(prisma, sessionId, 'success')).toBe(true);
  await deliverQueued(sessionId);
  await processEvents(prisma);
  const id = c.orders[0].id as string;
  return prisma.order.findUniqueOrThrow({ where: { id }, include: { lines: true } });
}

const sellerOrder = (s: Seller, id: string) => `/seller/workspaces/${s.ws}/orders/${id}`;
const buyerOrder = (b: Buyer, id: string) => `/buyer/workspaces/${b.ws}/orders/${id}`;

describe('Phase 9E production progress', () => {
  it('the supplier posts stages with a photo; the buyer sees the timeline and is notified', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await paidOrder(s, b);

    let d = (
      await s.client
        .upload(
          `${sellerOrder(s, o.id)}/progress`,
          {
            stage: 'IN_PRODUCTION',
            note: 'Printing plates ready',
            expected_ready_date: '2027-01-15',
          },
          { name: 'line.png', content: SAMPLE_PNG, type: 'image/png' },
        )
        .expect(200)
    ).body.data;
    expect(d.state).toBe('PROCESSING');
    expect(d.fulfilment.progress).toEqual([
      expect.objectContaining({
        stage: 'IN_PRODUCTION',
        note: 'Printing plates ready',
        expected_ready_date: '2027-01-15',
        has_photo: true,
      }),
    ]);
    d = (
      await s.client
        .post(`${sellerOrder(s, o.id)}/progress`, { stage: 'QUALITY_CHECK' })
        .expect(200)
    ).body.data;
    expect(d.fulfilment.progress.map((p: { stage: string }) => p.stage)).toEqual([
      'IN_PRODUCTION',
      'QUALITY_CHECK',
    ]);

    // A PDF is not a photo; an unknown stage is refused.
    await s.client
      .upload(
        `${sellerOrder(s, o.id)}/progress`,
        { stage: 'PACKING' },
        { name: 'x.pdf', content: SAMPLE_PDF },
      )
      .expect(422);
    await s.client.post(`${sellerOrder(s, o.id)}/progress`, { stage: 'ROBOTS' }).expect(422);

    const mine = (await b.client.get(buyerOrder(b, o.id)).expect(200)).body.data;
    expect(mine.fulfilment.progress).toHaveLength(2);
    expect(mine.events.map((e: { kind: string }) => e.kind)).toContain('order.progress');
    const photo = await b.client
      .get(`${buyerOrder(b, o.id)}/progress/${mine.fulfilment.progress[0].id}/photo`)
      .expect(200);
    expect(photo.headers['content-type']).toContain('image/png');
    expect(
      await prisma.notification.count({
        where: { type: 'order.progress', payload: { path: ['order_id'], equals: o.id } },
      }),
    ).toBe(2);
    expect(
      await prisma.auditEvent.count({
        where: { action: 'order.progress_posted', resourceId: o.id },
      }),
    ).toBe(2);

    // Another company cannot post or read; the photo of a progress update without one is 404.
    const other = await seller();
    const otherBuyer = await buyer();
    await other.client
      .post(`/seller/workspaces/${other.ws}/orders/${o.id}/progress`, { stage: 'PACKING' })
      .expect(404);
    await otherBuyer.client
      .get(
        `/buyer/workspaces/${otherBuyer.ws}/orders/${o.id}/progress/${mine.fulfilment.progress[0].id}/photo`,
      )
      .expect(404);
    await b.client
      .get(`${buyerOrder(b, o.id)}/progress/${mine.fulfilment.progress[1].id}/photo`)
      .expect(404);
  });
});

describe('Phase 9E partial shipments', () => {
  it('ships in two parts; delivered and verified only when both arrive with proof', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await paidOrder(s, b);
    const line = o.lines[0]!.id;

    // Asking for more than was ordered, or an unknown line, is refused.
    const over = await s.client
      .post(`${sellerOrder(s, o.id)}/dispatch`, {
        carrier: 'Test Freight',
        items: [{ order_line_id: line, quantity: 101 }],
      })
      .expect(422);
    expect(over.body.error.field_errors).toEqual({ items: 'exceeds_remaining' });

    // Part 1: 60 of 100 (multipart with the items as a JSON string, as the web form sends it).
    let d = (
      await s.client
        .upload(
          `${sellerOrder(s, o.id)}/dispatch`,
          {
            carrier: 'Test Freight',
            tracking_code: 'TF-PART-1',
            items: JSON.stringify([{ order_line_id: line, quantity: 60 }]),
          },
          { name: 'waybill.pdf', content: SAMPLE_PDF },
        )
        .expect(200)
    ).body.data;
    expect(d.state).toBe('PROCESSING');
    expect(d.fulfilment.shipments).toHaveLength(1);
    expect(d.fulfilment.shipments[0]).toMatchObject({ position: 1, has_dispatch_proof: true });
    expect(d.fulfilment.remaining).toEqual([{ order_line_id: line, quantity: 40 }]);
    expect(d.fulfilment.actions).toMatchObject({
      can_dispatch: true,
      can_deliver: true,
      can_cancel: false,
    });
    // Nothing can be cancelled in full once part has left.
    const cancel = await b.client
      .post(`${buyerOrder(b, o.id)}/cancel-request`, { reason: 'Changed our mind' })
      .expect(409);
    expect(cancel.body.error.message_key).toBe('order.cancel_after_dispatch');
    // Receipt is confirmed for the whole order, so not while part of it has not left.
    await b.client.post(`${buyerOrder(b, o.id)}/confirm-receipt`).expect(409);
    expect(
      await prisma.notification.count({
        where: { type: 'order.part_dispatched', payload: { path: ['order_id'], equals: o.id } },
      }),
    ).toBeGreaterThan(0);

    // Part 1 arrives with proof: the order is not delivered yet and no window starts.
    d = (
      await s.client
        .upload(`${sellerOrder(s, o.id)}/deliver`, {}, { name: 'pod1.pdf', content: SAMPLE_PDF })
        .expect(200)
    ).body.data;
    expect(d.state).toBe('PROCESSING');
    expect(d.fulfilment.shipments[0].state).toBe('DELIVERED');
    expect(d.fulfilment.dispute_window_ends_at).toBeNull();

    // Part 2: the rest (no items = everything left).
    d = (
      await s.client
        .post(`${sellerOrder(s, o.id)}/dispatch`, {
          carrier: 'Test Freight',
          tracking_code: 'TF-2',
        })
        .expect(200)
    ).body.data;
    expect(d.state).toBe('DISPATCHED');
    expect(d.fulfilment.remaining).toEqual([{ order_line_id: line, quantity: 0 }]);
    expect(d.fulfilment.shipments.map((x: { position: number }) => x.position)).toEqual([1, 2]);
    expect(d.fulfilment.actions.can_dispatch).toBe(false);
    await s.client.post(`${sellerOrder(s, o.id)}/dispatch`, { carrier: 'X' }).expect(409);

    // Part 2 arrives with proof: delivered, verified, the 14-day window runs from now.
    const second = d.fulfilment.shipments[1].id as string;
    const before = Date.now();
    d = (
      await s.client
        .upload(
          `${sellerOrder(s, o.id)}/deliver`,
          { shipment_id: second },
          { name: 'pod2.pdf', content: SAMPLE_PDF },
        )
        .expect(200)
    ).body.data;
    expect(d.state).toBe('DELIVERED');
    expect(d.fulfilment.delivery_verification).toBe('PROOF_OF_DELIVERY');
    expect(Date.parse(d.fulfilment.delivery_verified_at)).toBeGreaterThanOrEqual(before - 1000);
    expect(
      Date.parse(d.fulfilment.dispute_window_ends_at) -
        Date.parse(d.fulfilment.delivery_verified_at),
    ).toBe(14 * DAY);

    // The buyer can fetch each shipment's proof; a dispute can name one shipment.
    await b.client.get(`${buyerOrder(b, o.id)}/proof?shipment_id=${second}`).expect(200);
    const first = d.fulfilment.shipments[0].id as string;
    const dispute = (
      await b.client
        .post(`${buyerOrder(b, o.id)}/disputes`, {
          type: 'DAMAGED',
          reason: 'Ten cartons in the first delivery were crushed',
          shipment_id: first,
        })
        .expect(201)
    ).body.data;
    expect(dispute.shipment_position).toBe(1);
    const otherSeller = await seller();
    await otherSeller.client
      .get(`/seller/workspaces/${otherSeller.ws}/orders/${o.id}/proof?shipment_id=${first}`)
      .expect(404);
  });

  it('when one part arrives without proof the window waits for the buyer; two on the way need a choice', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await paidOrder(s, b);
    const line = o.lines[0]!.id;
    await s.client
      .post(`${sellerOrder(s, o.id)}/dispatch`, {
        carrier: 'A',
        items: [{ order_line_id: line, quantity: 30 }],
      })
      .expect(200);
    const d = (
      await s.client.post(`${sellerOrder(s, o.id)}/dispatch`, { carrier: 'B' }).expect(200)
    ).body.data;
    // Two shipments on the way: the supplier must say which one arrived.
    const which = await s.client.post(`${sellerOrder(s, o.id)}/deliver`, {}).expect(422);
    expect(which.body.error.field_errors).toEqual({ shipment_id: 'required' });
    // Part 1 arrives without proof, part 2 with proof.
    const [one, two] = d.fulfilment.shipments as { id: string }[];
    await s.client.post(`${sellerOrder(s, o.id)}/deliver`, { shipment_id: one!.id }).expect(200);
    const done = (
      await s.client
        .upload(
          `${sellerOrder(s, o.id)}/deliver`,
          { shipment_id: two!.id },
          { name: 'pod.pdf', content: SAMPLE_PDF },
        )
        .expect(200)
    ).body.data;
    expect(done.state).toBe('DELIVERED');
    // Part 1 had no proof, so delivery is not verified until the buyer confirms receipt.
    expect(done.fulfilment.delivery_verified_at).toBeNull();
    const c = (await b.client.post(`${buyerOrder(b, o.id)}/confirm-receipt`).expect(200)).body.data;
    expect(c.fulfilment.delivery_verification).toBe('BUYER_CONFIRMED');
  });
  it('a damaged first part can be disputed before the rest leaves; the order is then held (Phase 9K check)', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await paidOrder(s, b);
    const line = o.lines[0]!.id;
    const d = (
      await s.client
        .post(`${sellerOrder(s, o.id)}/dispatch`, {
          carrier: 'A',
          items: [{ order_line_id: line, quantity: 40 }],
        })
        .expect(200)
    ).body.data;
    const first = d.fulfilment.shipments[0].id as string;
    await s.client
      .upload(`${sellerOrder(s, o.id)}/deliver`, {}, { name: 'pod1.pdf', content: SAMPLE_PDF })
      .expect(200);
    // 60 cartons have not left yet: the buyer can still raise a case about the first 40.
    const dispute = (
      await b.client
        .post(`${buyerOrder(b, o.id)}/disputes`, {
          type: 'DAMAGED',
          reason: 'Cartons in the first part arrived crushed',
          shipment_id: first,
        })
        .expect(201)
    ).body.data;
    expect(dispute.shipment_position).toBe(1);
    // A second open case on the same order is refused.
    await b.client
      .post(`${buyerOrder(b, o.id)}/disputes`, {
        type: 'DAMAGED',
        reason: 'Second case on the same order',
        shipment_id: first,
      })
      .expect(409);
    // The open case holds the order: completion and payout cannot start while it is open.
    const order = await prisma.order.findUniqueOrThrow({ where: { id: o.id } });
    expect(order.state).toBe('PROCESSING');
    expect(order.settlementState).not.toBe('ELIGIBLE');
    expect(order.settlementState).not.toBe('PAID_OUT');
  });
});

describe('Phase 9E return shipments in disputes', () => {
  it('support asks for the goods back, the buyer ships them, the supplier confirms receipt', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await paidOrder(s, b);
    await s.client
      .post(`${sellerOrder(s, o.id)}/dispatch`, { carrier: 'Test Freight' })
      .expect(200);
    await s.client.post(`${sellerOrder(s, o.id)}/deliver`, {}).expect(200);
    const { id } = (
      await b.client
        .post(`${buyerOrder(b, o.id)}/disputes`, { type: 'WRONG_ITEMS', reason: 'Wrong size' })
        .expect(201)
    ).body.data;
    const bDispute = `/buyer/workspaces/${b.ws}/disputes/${id}`;
    const line = o.lines[0]!.id;
    const items = [{ order_line_id: line, quantity: 40 }];
    const sDispute = `/seller/workspaces/${s.ws}/disputes/${id}`;

    // Only the assigned case handler can ask; the buyer cannot ship before a request.
    await support
      .post(`/admin/disputes/${id}/return`, { instructions: 'Send to Warehouse 7', items })
      .expect(403);
    await b.client.post(`${bDispute}/return/ship`, { carrier: 'Aramex' }).expect(409);
    await support.post(`/admin/disputes/${id}/assign`).expect(200);
    const over = await support
      .post(`/admin/disputes/${id}/return`, {
        instructions: 'Send everything',
        items: [{ order_line_id: line, quantity: 101 }],
      })
      .expect(422);
    expect(over.body.error.field_errors).toEqual({ items: 'exceeds_shipped' });
    const asked = (
      await support
        .post(`/admin/disputes/${id}/return`, {
          instructions: 'Send to Warehouse 7, Al Quoz',
          items,
        })
        .expect(200)
    ).body.data;
    expect(asked.return_shipment).toMatchObject({
      state: 'REQUESTED',
      reason: 'WRONG_ITEMS',
      items: [{ order_line_id: line, quantity: 40, title: expect.any(String) }],
    });
    expect(asked.custom_goods).toBe(false);
    expect(asked.returnable).toEqual([
      { order_line_id: line, quantity: 100, title: expect.any(String) },
    ]);
    await support
      .post(`/admin/disputes/${id}/return`, { instructions: 'Again', items })
      .expect(409);

    let view = (await b.client.get(bDispute).expect(200)).body.data;
    expect(view.can_ship_return).toBe(true);
    // The supplier cannot record the buyer's shipment, nor confirm before it is sent.
    await s.client.post(`${sDispute}/return/receive`, { condition_note: 'ok' }).expect(409);
    view = (
      await b.client
        .post(`${bDispute}/return/ship`, { carrier: 'Aramex', tracking_code: 'AX-123' })
        .expect(200)
    ).body.data;
    expect(view.return_shipment).toMatchObject({
      state: 'SHIPPED',
      carrier: 'Aramex',
      tracking_code: 'AX-123',
    });
    await b.client.post(`${bDispute}/return/ship`, { carrier: 'Aramex' }).expect(409);
    await support.post(`/admin/disputes/${id}/return/cancel`, { reason: 'Not needed' }).expect(409);

    const sv = (
      await s.client
        .post(`${sDispute}/return/receive`, { condition_note: 'All 100 cartons back, unopened' })
        .expect(200)
    ).body.data;
    expect(sv.return_shipment).toMatchObject({
      state: 'RECEIVED',
      condition_note: 'All 100 cartons back, unopened',
    });
    expect(sv.messages.map((m: { body: string }) => m.body)).toEqual(
      expect.arrayContaining([
        'Return sent with Aramex, tracking AX-123.',
        'Return received. Condition: All 100 cartons back, unopened',
      ]),
    );
    // No money moved: nothing refunded, the case is still with support.
    expect((await prisma.order.findUniqueOrThrow({ where: { id: o.id } })).refundedFils).toBe(0n);
    expect(
      await prisma.auditEvent.count({
        where: { resourceId: id, action: { startsWith: 'dispute.return_' } },
      }),
    ).toBe(3);

    // Another company sees nothing.
    const other = await buyer();
    await other.client
      .post(`/buyer/workspaces/${other.ws}/disputes/${id}/return/ship`, { carrier: 'X' })
      .expect(404);
  });
});
