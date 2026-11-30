/**
 * Phase 9A (P0-01) integration tests against PostgreSQL: a suspended or restricted supplier
 * receives no payout. Covers the eight scenarios the founder named on 30 November 2026
 * (suspension before eligibility, after eligibility, after proposal, after finance approval,
 * immediately before submission, reactivation with holds still active, concurrent suspension and
 * payout processing, unauthorised hold removal), plus a payout already with the provider when the
 * supplier is suspended, and licence-expiry suspension. Payouts go through the labelled sandbox
 * provider only; nothing is marked paid by hand.
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import {
  completeSandboxSession,
  createSandboxPsp,
  dubaiWeekStart,
  processPendingPaymentEvents,
  proposeWeeklyPayouts,
  runSettlementSweep,
  signWebhook,
  submitApprovedSettlements,
  webhookSecret,
  type Order,
  type PrismaClient,
} from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  commerceFixtures,
  setupCommerce,
  type Buyer,
  type CommerceCtx,
  type Seller,
} from './commerce-fixtures';
import { Client, SAMPLE_PDF, loggedInAdmin } from './helpers';

let app: INestApplication;
let env: AppEnv;
let prisma: PrismaClient;
let finance: Client;
let approver: Client;
let compliance: Client;
let support: Client;

const ctx = {} as CommerceCtx;
const { seller, buyer, product, addToCart, checkoutFor, startPayment, deliverQueued, postWebhook } =
  commerceFixtures(ctx);

const DAY = 86_400_000;
const sellerOrder = (s: Seller, id: string) => `/seller/workspaces/${s.ws}/orders/${id}`;
const buyerOrder = (b: Buyer, id: string) => `/buyer/workspaces/${b.ws}/orders/${id}`;

async function paidOrder(s: Seller, b: Buyer): Promise<Order> {
  const p = await product(s, 500);
  await addToCart(b, p.skuId, 100).expect(201);
  const c = await checkoutFor(b);
  const sessionId = await startPayment(b, c.id);
  expect(await completeSandboxSession(prisma, sessionId, 'success')).toBe(true);
  await deliverQueued(sessionId);
  await processPendingPaymentEvents(prisma);
  return prisma.order.findUniqueOrThrow({ where: { id: c.orders[0].id as string } });
}

/** Delivered with proof: the dispute window is open, so the order is not yet eligible. */
async function deliveredOrder(s: Seller, b: Buyer) {
  const o = await paidOrder(s, b);
  await s.client
    .post(`${sellerOrder(s, o.id)}/dispatch`, { carrier: 'Test Freight LLC' })
    .expect(200);
  await s.client
    .upload(`${sellerOrder(s, o.id)}/deliver`, {}, { name: 'pod.pdf', content: SAMPLE_PDF })
    .expect(200);
  return o;
}

/** Test clock: end this order's dispute window and run the settlement sweep for it only. */
async function endDisputeWindow(id: string) {
  await prisma.order.update({
    where: { id },
    data: {
      deliveryVerifiedAt: new Date(Date.now() - 15 * DAY),
      disputeWindowEndsAt: new Date(Date.now() - DAY),
    },
  });
  return runSettlementSweep(prisma, { orderIds: [id] });
}

/** A completed order whose dispute window has ended: ELIGIBLE for payout. */
async function eligibleOrder(s: Seller, b: Buyer) {
  const o = await paidOrder(s, b);
  await s.client
    .post(`${sellerOrder(s, o.id)}/dispatch`, { carrier: 'Test Freight LLC', tracking_code: 'T' })
    .expect(200);
  await b.client.post(`${buyerOrder(b, o.id)}/confirm-receipt`).expect(200);
  await endDisputeWindow(o.id);
  expect(await settlementOf(o.id)).toBe('ELIGIBLE');
  return o;
}

const settlementOf = async (id: string) =>
  (await prisma.order.findUniqueOrThrow({ where: { id } })).settlementState;
const payoutOf = (id: string) => prisma.payout.findUniqueOrThrow({ where: { id } });
const suspend = (s: Seller, reason = 'Trade licence documents under investigation') =>
  compliance.post(`/admin/companies/${s.companyId}/suspend`, { reason });
const activeSupplierHolds = (orderId: string) =>
  prisma.orderHold.findMany({
    where: { orderId, kind: 'SUPPLIER_SUSPENDED', releasedAt: null },
  });
const providerOps = (payoutId: string) =>
  prisma.mockPspOperation.count({ where: { idempotencyKey: `payout:${payoutId}` } });

/** An APPROVED payout (requested by finance, approved by a second finance user). */
async function approvedPayout(s: Seller) {
  const p = (await finance.post('/admin/payouts', { seller_workspace_id: s.ws }).expect(201)).body
    .data as { id: string };
  await approver.post(`/admin/payouts/${p.id}/approve`, { reason: 'Checked' }).expect(200);
  expect((await payoutOf(p.id)).state).toBe('APPROVED');
  return p.id;
}

/** A far-future Dubai week with no holidays, so this weekly run stays separate from others. */
async function freeWeek(): Promise<Date> {
  for (;;) {
    const year = 2100 + Math.floor(Math.random() * 700);
    const monday = dubaiWeekStart(new Date(Date.UTC(year, 0, 1 + Math.floor(Math.random() * 330))));
    const used =
      (await prisma.payoutRun.count({ where: { weekStart: monday } })) +
      (await prisma.payoutHoliday.count({
        where: {
          date: {
            gte: new Date(monday.getTime() - 7 * DAY),
            lte: new Date(monday.getTime() + 14 * DAY),
          },
        },
      }));
    if (used === 0) return monday;
  }
}

async function proposeFor(s: Seller) {
  const monday = await freeWeek();
  // Monday 10:00 Dubai is 06:00 UTC; run one hour later.
  return proposeWeeklyPayouts(
    prisma,
    { weekday: 1, time: '10:00' },
    { now: new Date(monday.getTime() + 7 * 3_600_000), sellerWorkspaceIds: [s.ws] },
  );
}

/** Sandbox provider finishes a submitted payout; the signed webhook is processed once. */
async function providerCompletes(payoutId: string, outcome: 'success' | 'failure') {
  const row = await payoutOf(payoutId);
  expect(row.providerRef).toMatch(/^po_/);
  await finance
    .post(`/admin/sandbox/operations/${row.providerRef}/complete`, { outcome })
    .expect(200);
  const op = await prisma.mockPspOperation.findUniqueOrThrow({ where: { id: row.providerRef! } });
  for (const e of op.outbox as unknown[]) {
    const body = JSON.stringify(e);
    await postWebhook(body, signWebhook(webhookSecret(env), body)).expect(200);
  }
  await prisma.mockPspOperation.update({ where: { id: op.id }, data: { outbox: [] } });
  await processPendingPaymentEvents(prisma);
}

beforeAll(async () => {
  Object.assign(ctx, await setupCommerce());
  ({ app, env, prisma } = ctx);
  finance = (await loggedInAdmin(app, env, prisma, ['FINANCE'])).client;
  approver = (await loggedInAdmin(app, env, prisma, ['FINANCE_APPROVER'])).client;
  compliance = (await loggedInAdmin(app, env, prisma, ['COMPLIANCE'])).client;
  support = (await loggedInAdmin(app, env, prisma, ['SUPPORT'])).client;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe('P0-01 suspended suppliers receive no payout', () => {
  it('1. suspension before eligibility: holds the order; no completion, proposal or payout', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await deliveredOrder(s, b);
    expect(await settlementOf(o.id)).toBe('NOT_ELIGIBLE');

    await suspend(s).expect(200);
    const holds = await activeSupplierHolds(o.id);
    expect(holds).toHaveLength(1);
    expect(holds[0]!.placedById).not.toBeNull();
    expect(await settlementOf(o.id)).toBe('HELD');
    const audit = await prisma.auditEvent.findFirst({
      where: { action: 'company.settlement_restricted', resourceId: s.companyId },
    });
    expect(audit?.redactedDiff).toMatchObject({ holds_placed: 1, payouts_cancelled: 0 });

    // The window ends: still held, not auto-completed, not offered for payout.
    expect((await endDisputeWindow(o.id)).auto_completed).toBe(0);
    expect(await settlementOf(o.id)).toBe('HELD');
    const eligible = (await finance.get('/admin/payouts/eligible').expect(200)).body.data as {
      seller_workspace_id: string;
    }[];
    expect(eligible.some((e) => e.seller_workspace_id === s.ws)).toBe(false);
    const manual = await finance.post('/admin/payouts', { seller_workspace_id: s.ws }).expect(409);
    expect(manual.body.error.message_key).toBe('payout.supplier_restricted');
    expect(await proposeFor(s)).toMatchObject({ proposed: 0 });
    expect(await prisma.payout.count({ where: { sellerWorkspaceId: s.ws } })).toBe(0);

    // Obligations stay manageable: finance can still request a refund for the buyer.
    await finance
      .post('/admin/refunds', { order_id: o.id, amount_fils: '1000', reason: 'Goodwill credit' })
      .expect(201);
  });

  it('2. suspension after eligibility: the eligible order becomes HELD and no payout is created', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await eligibleOrder(s, b);

    await suspend(s).expect(200);
    expect(await settlementOf(o.id)).toBe('HELD');
    expect(await activeSupplierHolds(o.id)).toHaveLength(1);
    expect(await proposeFor(s)).toMatchObject({ proposed: 0 });
    const manual = await finance.post('/admin/payouts', { seller_workspace_id: s.ws }).expect(409);
    expect(manual.body.error.message_key).toBe('payout.supplier_restricted');
    // A later sweep does not make it eligible again.
    await runSettlementSweep(prisma, { orderIds: [o.id] });
    expect(await settlementOf(o.id)).toBe('HELD');
  });

  it('3. suspension after proposal: the proposal is cancelled and cannot be confirmed', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await eligibleOrder(s, b);
    expect(await proposeFor(s)).toMatchObject({ proposed: 1 });
    const p = await prisma.payout.findFirstOrThrow({ where: { sellerWorkspaceId: s.ws } });
    expect(p.state).toBe('PROPOSED');
    expect(await settlementOf(o.id)).toBe('IN_PAYOUT');

    await suspend(s).expect(200);
    const after = await payoutOf(p.id);
    expect(after.state).toBe('REJECTED');
    expect(after.decisionReason).toBe('supplier_restricted:compliance_suspension');
    expect(await settlementOf(o.id)).toBe('HELD');
    const confirm = await finance.post(`/admin/payouts/${p.id}/confirm`).expect(409);
    expect(confirm.body.error.message_key).toBe('payout.invalid_transition');
    expect(
      await prisma.auditEvent.count({
        where: { action: 'payout.cancelled_supplier_restricted', resourceId: p.id },
      }),
    ).toBe(1);
  });

  it('4. suspension after finance approval: the payout is cancelled and never sent', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await eligibleOrder(s, b);
    const id = await approvedPayout(s);

    await suspend(s).expect(200);
    expect((await payoutOf(id)).state).toBe('REJECTED');
    expect(await settlementOf(o.id)).toBe('HELD');
    await submitApprovedSettlements(prisma, createSandboxPsp(prisma, env));
    const after = await payoutOf(id);
    expect(after.state).toBe('REJECTED');
    expect(after.providerRef).toBeNull();
    expect(await providerOps(id)).toBe(0);
    expect(await prisma.ledgerJournal.count({ where: { dedupeKey: `payout:${id}` } })).toBe(0);
  });

  it('5. restriction immediately before submission: the provider is never called', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await eligibleOrder(s, b);
    const id = await approvedPayout(s);
    // Defence in depth: the supplier workspace is restricted after approval without the
    // suspension flow (so no hold or cancellation happened); submission still re-checks.
    await prisma.workspace.update({ where: { id: s.ws }, data: { status: 'RESTRICTED' } });

    await submitApprovedSettlements(prisma, createSandboxPsp(prisma, env));
    const after = await payoutOf(id);
    expect(after.state).toBe('REJECTED');
    expect(after.decisionReason).toBe('submission_blocked:supplier_restricted');
    expect(after.providerRef).toBeNull();
    expect(await providerOps(id)).toBe(0);
    expect(await settlementOf(o.id)).toBe('HELD');
    expect(
      await prisma.auditEvent.count({
        where: { action: 'payout.submission_blocked', resourceId: id },
      }),
    ).toBe(1);
  });

  it('5b. a payout already with the provider is not called cancelled: a reconciliation case opens', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await eligibleOrder(s, b);
    const id = await approvedPayout(s);
    await submitApprovedSettlements(prisma, createSandboxPsp(prisma, env));
    expect((await payoutOf(id)).state).toBe('PENDING');

    await suspend(s).expect(200);
    expect((await payoutOf(id)).state).toBe('PENDING');
    const cases = await prisma.reconciliationCase.findMany({
      where: {
        kind: 'PAYOUT_SUPPLIER_RESTRICTED',
        state: 'OPEN',
        details: { path: ['payout_id'], equals: id },
      },
    });
    expect(cases).toHaveLength(1);
    expect(await activeSupplierHolds(o.id)).toHaveLength(1);

    // The provider fails the transfer: the order returns to checks and stays held.
    await providerCompletes(id, 'failure');
    expect((await payoutOf(id)).state).toBe('FAILED');
    expect(await settlementOf(o.id)).toBe('HELD');
    // Finance cannot pay the supplier again while suspended.
    await finance.post('/admin/payouts', { seller_workspace_id: s.ws }).expect(409);
  });

  it('6. reactivation keeps the holds; only a finance approver releases them afterwards', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await eligibleOrder(s, b);
    await suspend(s).expect(200);

    await compliance
      .post(`/admin/companies/${s.companyId}/reactivate`, { reason: 'Documents verified' })
      .expect(200);
    const c = await prisma.company.findUniqueOrThrow({ where: { id: s.companyId } });
    expect(c.status).toBe('APPROVED');
    expect(await settlementOf(o.id)).toBe('HELD');
    const [hold] = await activeSupplierHolds(o.id);
    expect(hold).toBeDefined();
    const audit = await prisma.auditEvent.findFirst({
      where: { action: 'company.reactivated', resourceId: s.companyId },
    });
    expect(audit?.redactedDiff).toMatchObject({ active_supplier_holds: 1 });
    const blocked = await finance.post('/admin/payouts', { seller_workspace_id: s.ws }).expect(409);
    expect(blocked.body.error.message_key).toBe('payout.nothing_eligible');

    await approver
      .post(`/admin/holds/${hold!.id}/release`, { reason: 'Supplier reinstated after review' })
      .expect(200);
    expect(await settlementOf(o.id)).toBe('ELIGIBLE');
    await finance.post('/admin/payouts', { seller_workspace_id: s.ws }).expect(201);
  });

  it('7. concurrent suspension and payout processing never pays a suspended supplier silently', async () => {
    const psp = createSandboxPsp(prisma, env);
    for (let i = 0; i < 2; i++) {
      const s = await seller();
      const b = await buyer();
      await eligibleOrder(s, b);
      const id = await approvedPayout(s);
      const [sus] = await Promise.all([
        suspend(s, `Concurrent suspension ${i}`),
        submitApprovedSettlements(prisma, psp),
      ]);
      expect(sus.status).toBe(200);
      const p = await payoutOf(id);
      const cases = await prisma.reconciliationCase.count({
        where: {
          kind: 'PAYOUT_SUPPLIER_RESTRICTED',
          details: { path: ['payout_id'], equals: id },
        },
      });
      if (p.state === 'REJECTED') {
        // Suspension won: nothing reached the provider.
        expect(await providerOps(id)).toBe(0);
        expect(cases).toBe(0);
      } else {
        // Submission won: the payout is with the provider and finance has a case.
        expect(p.state).toBe('PENDING');
        expect(cases).toBe(1);
      }
      // Either way, nothing further is sent for this supplier.
      await submitApprovedSettlements(prisma, psp);
      expect(await providerOps(id)).toBeLessThanOrEqual(1);
    }

    // Approval racing suspension: the payout never ends APPROVED for a suspended supplier.
    const s = await seller();
    const b = await buyer();
    await eligibleOrder(s, b);
    const p = (await finance.post('/admin/payouts', { seller_workspace_id: s.ws }).expect(201)).body
      .data as { id: string };
    const [, approve] = await Promise.all([
      suspend(s, 'Concurrent with approval'),
      approver.post(`/admin/payouts/${p.id}/approve`, { reason: 'Checked' }),
    ]);
    expect([200, 409]).toContain(approve.status);
    expect((await payoutOf(p.id)).state).toBe('REJECTED');
  });

  it('8. unauthorised hold removal is refused and system holds cannot be placed by hand', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await eligibleOrder(s, b);
    await suspend(s).expect(200);
    const [hold] = await activeSupplierHolds(o.id);

    await support.post(`/admin/holds/${hold!.id}/release`, { reason: 'Not my call' }).expect(403);
    for (const c of [compliance, finance]) {
      const r = await c
        .post(`/admin/holds/${hold!.id}/release`, { reason: 'Trying anyway' })
        .expect(403);
      expect(r.body.error.message_key).toBe('hold.finance_approver_required');
    }
    const still = await approver
      .post(`/admin/holds/${hold!.id}/release`, { reason: 'Too early' })
      .expect(409);
    expect(still.body.error.message_key).toBe('hold.supplier_still_restricted');
    expect(await activeSupplierHolds(o.id)).toHaveLength(1);
    await compliance
      .post('/admin/holds', { order_id: o.id, kind: 'SUPPLIER_SUSPENDED', reason: 'By hand' })
      .expect(422);
    // The suspension and holds are listed with the system kind label.
    const list = (await finance.get(`/admin/holds?order_id=${o.id}`).expect(200)).body.data;
    expect(list[0].kind).toBe('SUPPLIER_SUSPENDED');
    expect(list[0].placed_by).not.toBeNull();
  });

  it('licence expiry suspends with system-placed holds and cancels an approved payout', async () => {
    const { runLicenceExpiry } = await import('../../worker/src/jobs');
    const s = await seller();
    const b = await buyer();
    const o = await eligibleOrder(s, b);
    const id = await approvedPayout(s);
    await prisma.company.update({
      where: { id: s.companyId },
      data: { licenceExpiry: new Date(Date.now() - 2 * DAY) },
    });
    await runLicenceExpiry(prisma, env);
    const [hold] = await activeSupplierHolds(o.id);
    expect(hold?.placedById).toBeNull();
    const p = await payoutOf(id);
    expect(p.state).toBe('REJECTED');
    expect(p.decisionReason).toBe('supplier_restricted:licence_expired');
    const list = (await finance.get(`/admin/holds?order_id=${o.id}`).expect(200)).body.data;
    expect(list[0].placed_by).toBeNull();
  });
});
