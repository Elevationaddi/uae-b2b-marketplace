/**
 * Phase 9C (P0-06) integration tests against PostgreSQL: card chargebacks from the (sandbox)
 * provider. Covers a chargeback before payout (hold, won, lost), one that cancels a payout not yet
 * sent, one lost after the payout (supplier recovery deducted from the next payout and settled on
 * payment), finance settling a recovery with a TOTP code, refunds refused while a chargeback is
 * open, invalid amounts quarantined, authorisation, the supplier's own view, and balanced ledger
 * journals. Every chargeback arrives as a signed webhook through the normal intake; nothing is
 * set by hand.
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import {
  completeSandboxSession,
  createSandboxPsp,
  runSettlementSweep,
  signWebhook,
  splitProRata,
  submitApprovedSettlements,
  webhookSecret,
  type Order,
  type PrismaClient,
} from '@app/db';
import { authenticator } from 'otplib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  commerceFixtures,
  setupCommerce,
  type Buyer,
  type CommerceCtx,
  type Seller,
} from './commerce-fixtures';
import { Client, loggedInAdmin, processEvents } from './helpers';

let app: INestApplication;
let env: AppEnv;
let prisma: PrismaClient;
let finance: Client;
let approver: Client;
let support: Client;

const ctx = {} as CommerceCtx;
const { seller, buyer, product, addToCart, checkoutFor, startPayment, deliverQueued, postWebhook } =
  commerceFixtures(ctx);

const DAY = 86_400_000;
const sellerOrder = (s: Seller, id: string) => `/seller/workspaces/${s.ws}/orders/${id}`;
const buyerOrder = (b: Buyer, id: string) => `/buyer/workspaces/${b.ws}/orders/${id}`;

const usedCodes = new Map<string, Set<string>>();
const totpAt = (secret: string, step: number) =>
  authenticator.clone({ epoch: Date.now() + step * 30_000 }).generate(secret);
async function code(secret: string): Promise<string> {
  let used = usedCodes.get(secret);
  if (!used) usedCodes.set(secret, (used = new Set([totpAt(secret, 0), totpAt(secret, -1)])));
  for (;;) {
    for (const step of [1, 0, -1]) {
      const c = totpAt(secret, step);
      if (!used.has(c)) {
        used.add(c);
        return c;
      }
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

async function paidOrder(s: Seller, b: Buyer): Promise<Order & { sessionId: string }> {
  const p = await product(s, 500);
  await addToCart(b, p.skuId, 100).expect(201);
  const c = await checkoutFor(b);
  const sessionId = await startPayment(b, c.id);
  expect(await completeSandboxSession(prisma, sessionId, 'success')).toBe(true);
  await deliverQueued(sessionId);
  await processEvents(prisma);
  const o = await prisma.order.findUniqueOrThrow({ where: { id: c.orders[0].id as string } });
  return { ...o, sessionId };
}

async function eligibleOrder(s: Seller, b: Buyer) {
  const o = await paidOrder(s, b);
  await s.client
    .post(`${sellerOrder(s, o.id)}/dispatch`, { carrier: 'Test Freight LLC', tracking_code: 'T' })
    .expect(200);
  await b.client.post(`${buyerOrder(b, o.id)}/confirm-receipt`).expect(200);
  await prisma.order.update({
    where: { id: o.id },
    data: {
      deliveryVerifiedAt: new Date(Date.now() - 15 * DAY),
      disputeWindowEndsAt: new Date(Date.now() - DAY),
    },
  });
  await runSettlementSweep(prisma, { orderIds: [o.id] });
  expect(await settlementOf(o.id)).toBe('ELIGIBLE');
  return o;
}

const settlementOf = async (id: string) =>
  (await prisma.order.findUniqueOrThrow({ where: { id } })).settlementState;
const payoutOf = (id: string) => prisma.payout.findUniqueOrThrow({ where: { id } });

/** Sandbox network opens a chargeback; the signed notice goes through intake and the worker. */
async function openChargeback(o: { id: string; sessionId: string }, amount: bigint) {
  await finance
    .post('/admin/sandbox/chargebacks', {
      order_id: o.id,
      amount_fils: amount.toString(),
      reason_code: 'product_not_received',
    })
    .expect(200);
  await deliverQueued(o.sessionId);
  await processEvents(prisma);
  const alloc = await prisma.chargebackAllocation.findFirstOrThrow({
    where: { orderId: o.id },
    include: { chargeback: true },
    orderBy: { chargeback: { openedAt: 'desc' } },
  });
  return alloc.chargeback;
}

async function decide(cbId: string, sessionId: string, outcome: 'won' | 'lost') {
  await finance.post(`/admin/sandbox/chargebacks/${cbId}/decide`, { outcome }).expect(200);
  await deliverQueued(sessionId);
  await processEvents(prisma);
  return prisma.chargeback.findUniqueOrThrow({ where: { id: cbId } });
}

async function requestPayout(s: Seller) {
  const p = (await finance.post('/admin/payouts', { seller_workspace_id: s.ws }).expect(201)).body
    .data as { id: string; amount_fils: string; recovered_fils: string };
  return p;
}

async function approveAndPay(payoutId: string) {
  await approver.post(`/admin/payouts/${payoutId}/approve`, { reason: 'Checked' }).expect(200);
  // Another test file running in parallel may claim this payout first; wait until its provider
  // reference is recorded instead of reading the row mid-submission.
  let row = await payoutOf(payoutId);
  for (let i = 0; i < 100 && !row.providerRef; i++) {
    await submitApprovedSettlements(prisma, createSandboxPsp(prisma, env));
    row = await payoutOf(payoutId);
    if (!row.providerRef) await new Promise((r) => setTimeout(r, 50));
  }
  expect(row.providerRef).toMatch(/^po_/);
  await finance
    .post(`/admin/sandbox/operations/${row.providerRef}/complete`, { outcome: 'success' })
    .expect(200);
  const op = await prisma.mockPspOperation.findUniqueOrThrow({ where: { id: row.providerRef! } });
  for (const e of op.outbox as unknown[]) {
    const body = JSON.stringify(e);
    await postWebhook(body, signWebhook(webhookSecret(env), body)).expect(200);
  }
  await prisma.mockPspOperation.update({ where: { id: op.id }, data: { outbox: [] } });
  await processEvents(prisma);
  expect((await payoutOf(payoutId)).state).toBe('PAID');
}

/**
 * A finance approver of its own for each test that needs a TOTP code: a code can be used once,
 * so sharing one approver between tests could leave no unused code in the current time window.
 */
async function freshApprover() {
  const a = await loggedInAdmin(app, env, prisma, ['FINANCE_APPROVER']);
  return { client: a.client, totp: () => code(a.secret) };
}

/** Test clock: treat a paid payout as last week's, so this week's run can pay the supplier again. */
const lastWeek = (payoutId: string) =>
  prisma.payout.update({ where: { id: payoutId }, data: { runId: null } });

/** Every journal posted for this chargeback (and its recoveries) balances. */
async function expectBalanced(dedupePrefix: string) {
  const journals = await prisma.ledgerJournal.findMany({
    where: { dedupeKey: { startsWith: dedupePrefix } },
    include: { entries: true },
  });
  expect(journals.length).toBeGreaterThan(0);
  for (const j of journals) {
    const d = j.entries.reduce((s, e) => s + e.debitFils, 0n);
    const c = j.entries.reduce((s, e) => s + e.creditFils, 0n);
    expect(d).toBe(c);
  }
  return journals;
}

beforeAll(async () => {
  Object.assign(ctx, await setupCommerce());
  ({ app, env, prisma } = ctx);
  finance = (await loggedInAdmin(app, env, prisma, ['FINANCE'])).client;
  approver = (await loggedInAdmin(app, env, prisma, ['FINANCE_APPROVER'])).client;
  support = (await loggedInAdmin(app, env, prisma, ['SUPPORT'])).client;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe('splitProRata', () => {
  it('splits exactly by weight with the largest remainders', () => {
    expect(splitProRata(100n, [1n, 1n, 1n])).toEqual([34n, 33n, 33n]);
    expect(splitProRata(10n, [3n, 7n])).toEqual([3n, 7n]);
    expect(splitProRata(5n, [0n, 0n])).toEqual([0n, 0n]);
    const parts = splitProRata(99_999n, [12_345n, 1n, 54_321n]);
    expect(parts.reduce((a, b) => a + b, 0n)).toBe(99_999n);
  });
});

describe('P0-06 chargebacks', () => {
  it('opened before payout holds the order; won releases it and reverses the journal', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await eligibleOrder(s, b);
    const cb = await openChargeback(o, 20_000n);
    expect(cb.state).toBe('OPEN');
    expect(cb.number).toMatch(/^CBK-\d{6}$/);
    expect(await settlementOf(o.id)).toBe('HELD');

    // A refund cannot be started while the provider has the money back.
    const refund = await finance
      .post('/admin/refunds', { order_id: o.id, amount_fils: '1000', reason: 'Goodwill' })
      .expect(409);
    expect(refund.body.error.message_key).toBe('refund.chargeback_open');
    // Nor can a payout include it.
    expect(
      (await finance.post('/admin/payouts', { seller_workspace_id: s.ws }).expect(409)).body.error
        .message_key,
    ).toBe('payout.nothing_eligible');

    const alloc = await prisma.chargebackAllocation.findFirstOrThrow({ where: { orderId: o.id } });
    expect(alloc.amountFils).toBe(20_000n);
    expect(alloc.sellerFils + alloc.commissionFils).toBe(20_000n);
    // Commission share follows the order's own proportion.
    expect(alloc.commissionFils).toBe((20_000n * o.commissionFils) / o.totalFils);

    const won = await decide(cb.id, o.sessionId, 'won');
    expect(won.state).toBe('WON');
    expect(await settlementOf(o.id)).toBe('ELIGIBLE');
    const journals = await expectBalanced(`chargeback:${cb.id}:`);
    expect(journals.map((j) => j.kind).sort()).toEqual(['chargeback_opened', 'chargeback_won']);
    const events = await prisma.orderEvent.findMany({
      where: { orderId: o.id, kind: { startsWith: 'order.chargeback' } },
    });
    expect(events.map((e) => e.kind).sort()).toEqual([
      'order.chargeback_opened',
      'order.chargeback_won',
    ]);
    expect(
      await prisma.notification.count({
        where: { type: 'order.chargeback_opened', payload: { path: ['order_id'], equals: o.id } },
      }),
    ).toBeGreaterThan(0);
  });

  it('lost before payout: supplier share is not payable; platform bears its commission', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await eligibleOrder(s, b);
    const cb = await openChargeback(o, o.totalFils);
    await decide(cb.id, o.sessionId, 'lost');
    const alloc = await prisma.chargebackAllocation.findFirstOrThrow({ where: { orderId: o.id } });
    expect(alloc.sellerFils).toBe(o.sellerPayableFils);
    // Nothing left to pay: no payout, no recovery.
    expect(await settlementOf(o.id)).toBe('NOT_ELIGIBLE');
    expect(await prisma.supplierRecovery.count({ where: { orderId: o.id } })).toBe(0);
    const journals = await expectBalanced(`chargeback:${cb.id}:`);
    const lost = journals.find((j) => j.kind === 'chargeback_lost')!;
    expect(lost.entries.find((e) => e.account === 'seller_payable')?.debitFils).toBe(
      alloc.sellerFils,
    );
    expect(lost.entries.find((e) => e.account === 'platform_fee_revenue')?.debitFils).toBe(
      alloc.commissionFils,
    );

    const view = (await s.client.get(`/seller/workspaces/${s.ws}/finance`).expect(200)).body.data;
    expect(view.chargeback_lost_fils).toBe(alloc.sellerFils.toString());
    expect(view.net_payable_fils).toBe('0');
  });

  it('partial lost chargeback leaves the rest payable', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await eligibleOrder(s, b);
    const cb = await openChargeback(o, 10_000n);
    await decide(cb.id, o.sessionId, 'lost');
    const alloc = await prisma.chargebackAllocation.findFirstOrThrow({ where: { orderId: o.id } });
    expect(await settlementOf(o.id)).toBe('ELIGIBLE');
    const p = await requestPayout(s);
    expect(BigInt(p.amount_fils)).toBe(o.sellerPayableFils - alloc.sellerFils);
  });

  it('cancels a payout not yet sent to the provider', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await eligibleOrder(s, b);
    const p = await requestPayout(s);
    expect(await settlementOf(o.id)).toBe('IN_PAYOUT');
    const cb = await openChargeback(o, 5_000n);
    const after = await payoutOf(p.id);
    expect(after.state).toBe('REJECTED');
    expect(after.decisionReason).toBe(`chargeback_opened:${cb.number}`);
    expect(await settlementOf(o.id)).toBe('HELD');
    expect(
      await prisma.auditEvent.count({
        where: { action: 'payout.cancelled_chargeback', resourceId: p.id },
      }),
    ).toBe(1);
  });

  it('lost after payout: recovery deducted from the next payout and settled when paid', async () => {
    const s = await seller();
    const b = await buyer();
    const first = await eligibleOrder(s, b);
    const p1 = await requestPayout(s);
    await approveAndPay(p1.id);
    await lastWeek(p1.id);
    expect(await settlementOf(first.id)).toBe('PAID_OUT');

    const cb = await openChargeback(first, 30_000n);
    // Already paid out: the order stays PAID_OUT (the money has left).
    expect(await settlementOf(first.id)).toBe('PAID_OUT');
    await decide(cb.id, first.sessionId, 'lost');
    const recovery = await prisma.supplierRecovery.findFirstOrThrow({
      where: { orderId: first.id },
    });
    const alloc = await prisma.chargebackAllocation.findFirstOrThrow({
      where: { orderId: first.id },
    });
    expect(recovery.amountFils).toBe(alloc.sellerFils);
    expect(recovery.state).toBe('OPEN');
    expect(recovery.number).toMatch(/^REC-\d{6}$/);
    const listed = (await finance.get('/admin/recoveries').expect(200)).body.data as {
      id: string;
      outstanding_fils: string;
    }[];
    expect(listed.find((r) => r.id === recovery.id)?.outstanding_fils).toBe(
      recovery.amountFils.toString(),
    );

    // The next order's payout is reduced by the recovery.
    const second = await eligibleOrder(s, b);
    const p2 = await requestPayout(s);
    expect(p2.recovered_fils).toBe(recovery.amountFils.toString());
    expect(BigInt(p2.amount_fils)).toBe(second.sellerPayableFils - recovery.amountFils);
    // Finance cannot settle it separately while that payout is in progress.
    const settler = await freshApprover();
    const busy = await settler.client
      .post(`/admin/recoveries/${recovery.id}/resolve`, {
        outcome: 'WRITTEN_OFF',
        reason: 'Testing the in-progress guard',
        totp_code: await settler.totp(),
      })
      .expect(409);
    expect(busy.body.error.message_key).toBe('recovery.payout_in_progress');

    await approveAndPay(p2.id);
    expect(
      (await prisma.supplierRecovery.findUniqueOrThrow({ where: { id: recovery.id } })).state,
    ).toBe('RECOVERED');
    const payoutJournal = await prisma.ledgerJournal.findUniqueOrThrow({
      where: { dedupeKey: `payout:${p2.id}` },
      include: { entries: true },
    });
    const d = payoutJournal.entries.reduce((x, e) => x + e.debitFils, 0n);
    const c = payoutJournal.entries.reduce((x, e) => x + e.creditFils, 0n);
    expect(d).toBe(c);
    expect(
      payoutJournal.entries.find((e) => e.account === 'supplier_recovery_receivable')?.creditFils,
    ).toBe(recovery.amountFils);
    await expectBalanced(`chargeback:${cb.id}:`);

    const view = (await s.client.get(`/seller/workspaces/${s.ws}/finance/chargebacks`).expect(200))
      .body.data;
    expect(view.chargebacks[0].state).toBe('LOST');
    expect(view.recoveries[0].state).toBe('RECOVERED');
    expect(view.recoveries[0].outstanding_fils).toBe('0');

    // P1-07: the monthly statement shows the lost share, the recovery and its deduction, and ties
    // to the ledger (summed over months in case the test crossed a Dubai month boundary).
    const months: string[] = (
      await s.client.get(`/seller/workspaces/${s.ws}/finance/statements`).expect(200)
    ).body.data.months;
    const sum = { chargebacks: 0n, raised: 0n, deducted: 0n, payouts: 0n };
    for (const m of months) {
      const st = (
        await s.client.get(`/seller/workspaces/${s.ws}/finance/statements/${m}`).expect(200)
      ).body.data;
      expect(st.reconciles).toBe(true);
      sum.chargebacks += BigInt(st.chargebacks_fils);
      sum.raised += BigInt(st.recoveries_raised_fils);
      sum.deducted += BigInt(st.recovery_deducted_fils);
      sum.payouts += BigInt(st.payouts_fils);
    }
    expect(sum).toEqual({
      chargebacks: 0n, // the lost share was already paid out: it became a recovery instead
      raised: recovery.amountFils,
      deducted: recovery.amountFils,
      payouts: first.sellerPayableFils + second.sellerPayableFils,
    });
  }, 90_000);

  it('refuses a payout fully offset by recoveries; finance writes the recovery off with TOTP', async () => {
    const s = await seller();
    const b = await buyer();
    const first = await eligibleOrder(s, b);
    const p1 = await requestPayout(s);
    await approveAndPay(p1.id);
    await lastWeek(p1.id);
    const cb = await openChargeback(first, first.totalFils);
    await decide(cb.id, first.sessionId, 'lost');
    const recovery = await prisma.supplierRecovery.findFirstOrThrow({
      where: { orderId: first.id },
    });
    // The next order is smaller than what is owed back.
    const p = await product(s, 100);
    await addToCart(b, p.skuId, 10).expect(201);
    const c = await checkoutFor(b);
    const sessionId = await startPayment(b, c.id);
    expect(await completeSandboxSession(prisma, sessionId, 'success')).toBe(true);
    await deliverQueued(sessionId);
    await processEvents(prisma);
    const small = c.orders[0].id as string;
    await s.client
      .post(`${sellerOrder(s, small)}/dispatch`, {
        carrier: 'Test Freight LLC',
        tracking_code: 'T',
      })
      .expect(200);
    await b.client.post(`${buyerOrder(b, small)}/confirm-receipt`).expect(200);
    await prisma.order.update({
      where: { id: small },
      data: {
        deliveryVerifiedAt: new Date(Date.now() - 15 * DAY),
        disputeWindowEndsAt: new Date(Date.now() - DAY),
      },
    });
    await runSettlementSweep(prisma, { orderIds: [small] });
    const refused = await finance.post('/admin/payouts', { seller_workspace_id: s.ws }).expect(409);
    expect(refused.body.error.message_key).toBe('payout.offset_by_recovery');
    expect(await settlementOf(small)).toBe('ELIGIBLE');

    // Wrong code, then not a finance approver, then a correct write-off.
    const settler = await freshApprover();
    const bad = await settler.client
      .post(`/admin/recoveries/${recovery.id}/resolve`, {
        outcome: 'WRITTEN_OFF',
        reason: 'Supplier closed its business',
        totp_code: '000000',
      })
      .expect(422);
    expect(bad.body.error.field_errors.totp_code).toBe('invalid');
    await finance
      .post(`/admin/recoveries/${recovery.id}/resolve`, {
        outcome: 'WRITTEN_OFF',
        reason: 'Supplier closed its business',
        totp_code: '123456',
      })
      .expect(403);
    const ok = await settler.client
      .post(`/admin/recoveries/${recovery.id}/resolve`, {
        outcome: 'WRITTEN_OFF',
        reason: 'Supplier closed its business',
        totp_code: await settler.totp(),
      })
      .expect(200);
    expect(ok.body.data.state).toBe('WRITTEN_OFF');
    expect(ok.body.data.outstanding_fils).toBe('0');
    const j = await expectBalanced(`recovery:${recovery.id}:`);
    expect(j[0]!.entries.find((e) => e.account === 'chargeback_losses')?.debitFils).toBe(
      recovery.amountFils,
    );
    expect(
      await prisma.auditEvent.count({
        where: { action: 'recovery.written_off', resourceId: recovery.id },
      }),
    ).toBe(1);
    // Now the small order can be paid in full.
    const p2 = await requestPayout(s);
    expect(p2.recovered_fils).toBe('0');
  }, 90_000);

  it('quarantines a chargeback larger than what is left and records evidence notes', async () => {
    const s = await seller();
    const b = await buyer();
    const o = await eligibleOrder(s, b);
    // Simulated network sends more than the payment (bypassing the admin form's own check).
    const tooMuch = await finance
      .post('/admin/sandbox/chargebacks', { order_id: o.id, amount_fils: '999999999' })
      .expect(422);
    expect(tooMuch.body.error.field_errors.amount_fils).toBe('max');

    const cb = await openChargeback(o, 7_500n);
    const second = await openChargeback(o, o.totalFils); // exceeds what is left after the first
    expect(second.id).toBe(cb.id);
    expect(
      await prisma.reconciliationCase.count({
        where: { kind: 'AMOUNT_MISMATCH', checkoutId: o.checkoutId },
      }),
    ).toBe(1);

    await support.get('/admin/chargebacks').expect(403);
    const noted = await finance
      .post(`/admin/chargebacks/${cb.id}/evidence`, {
        note: 'Signed delivery note and carrier tracking sent to the provider',
      })
      .expect(200);
    expect(noted.body.data.evidence_note).toContain('carrier tracking');
    const detail = (await finance.get(`/admin/chargebacks/${cb.id}`).expect(200)).body.data;
    expect(detail.allocations[0].order_id).toBe(o.id);
    const summary = (await finance.get('/admin/chargebacks/summary').expect(200)).body.data;
    expect(summary.sandbox_tools).toBe(true);
    expect(summary.open_count).toBeGreaterThan(0);
    await finance.get('/admin/chargebacks/not-a-uuid').expect(404);
  });

  it('suppliers see only their own chargebacks', async () => {
    const s = await seller();
    const other = await seller();
    const b = await buyer();
    const o = await eligibleOrder(s, b);
    await openChargeback(o, 1_000n);
    const mine = (await s.client.get(`/seller/workspaces/${s.ws}/finance/chargebacks`).expect(200))
      .body.data;
    expect(mine.chargebacks).toHaveLength(1);
    const theirs = (
      await other.client.get(`/seller/workspaces/${other.ws}/finance/chargebacks`).expect(200)
    ).body.data;
    expect(theirs.chargebacks).toHaveLength(0);
    // Cross-tenant: another supplier cannot read this workspace.
    await other.client.get(`/seller/workspaces/${s.ws}/finance/chargebacks`).expect(404);
    await b.client.get(`/seller/workspaces/${s.ws}/finance/chargebacks`).expect(404);
  });
});
