/**
 * Phase 9C failure and recovery handling, integration tests against PostgreSQL: a provider notice
 * that keeps failing is set aside after five attempts without blocking later notices; a failed
 * payout holds every order of that supplier until finance resolves the case; refunds and payouts
 * with the provider for over 24 hours without an outcome open one case each.
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import {
  MAX_EVENT_ATTEMPTS,
  checkStuckOperations,
  completeSandboxSession,
  createSandboxPsp,
  recordEventFailure,
  runSettlementSweep,
  signWebhook,
  submitApprovedSettlements,
  webhookSecret,
  type PrismaClient,
} from '@app/db';
import { randomBytes } from 'node:crypto';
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

const ctx = {} as CommerceCtx;
const { seller, buyer, product, addToCart, checkoutFor, startPayment, deliverQueued, postWebhook } =
  commerceFixtures(ctx);
const DAY = 86_400_000;

async function eligibleOrder(s: Seller, b: Buyer) {
  const p = await product(s, 500);
  await addToCart(b, p.skuId, 10).expect(201);
  const c = await checkoutFor(b);
  const sessionId = await startPayment(b, c.id);
  expect(await completeSandboxSession(prisma, sessionId, 'success')).toBe(true);
  await deliverQueued(sessionId);
  await processEvents(prisma);
  const id = c.orders[0].id as string;
  await s.client
    .post(`/seller/workspaces/${s.ws}/orders/${id}/dispatch`, {
      carrier: 'Test Freight LLC',
      tracking_code: 'T',
    })
    .expect(200);
  await b.client.post(`/buyer/workspaces/${b.ws}/orders/${id}/confirm-receipt`).expect(200);
  await prisma.order.update({
    where: { id },
    data: {
      deliveryVerifiedAt: new Date(Date.now() - 15 * DAY),
      disputeWindowEndsAt: new Date(Date.now() - DAY),
    },
  });
  await runSettlementSweep(prisma, { orderIds: [id] });
  expect(await stateOf(id)).toBe('ELIGIBLE');
  return id;
}
const stateOf = async (id: string) =>
  (await prisma.order.findUniqueOrThrow({ where: { id } })).settlementState;

/** Requested, approved and submitted to the sandbox provider: PENDING with a provider ref. */
async function pendingPayout(s: Seller) {
  const p = (await finance.post('/admin/payouts', { seller_workspace_id: s.ws }).expect(201)).body
    .data as { id: string };
  await approver.post(`/admin/payouts/${p.id}/approve`, { reason: 'Checked' }).expect(200);
  await submitApprovedSettlements(prisma, createSandboxPsp(prisma, env));
  const row = await prisma.payout.findUniqueOrThrow({ where: { id: p.id } });
  expect(row.state).toBe('PENDING');
  return row;
}

beforeAll(async () => {
  Object.assign(ctx, await setupCommerce());
  ({ app, env, prisma } = ctx);
  finance = (await loggedInAdmin(app, env, prisma, ['FINANCE'])).client;
  approver = (await loggedInAdmin(app, env, prisma, ['FINANCE_APPROVER'])).client;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe('Phase 9C failure and recovery', () => {
  it('a notice that keeps failing is set aside after five attempts with a case', async () => {
    const ev = await prisma.paymentEvent.create({
      data: {
        provider: 'sandbox',
        eventId: `evt_${randomBytes(8).toString('hex')}`,
        type: 'payment.captured',
        providerRef: `ps_${randomBytes(16).toString('hex')}`,
        amountFils: 100n,
        currency: 'AED',
        signatureValid: true,
        payload: {},
      },
    });
    for (let i = 1; i < MAX_EVENT_ATTEMPTS; i++) {
      expect(await recordEventFailure(prisma, ev.id, new Error('simulated failure'))).toBe(
        'FAILED',
      );
    }
    const mid = await prisma.paymentEvent.findUniqueOrThrow({ where: { id: ev.id } });
    expect(mid).toMatchObject({ status: 'RECEIVED', attempts: MAX_EVENT_ATTEMPTS - 1 });
    expect(mid.error).toContain('simulated failure');
    expect(await recordEventFailure(prisma, ev.id, new Error('simulated failure'))).toBe(
      'QUARANTINED',
    );
    const done = await prisma.paymentEvent.findUniqueOrThrow({ where: { id: ev.id } });
    expect(done).toMatchObject({ status: 'QUARANTINED', attempts: MAX_EVENT_ATTEMPTS });
    const c = await prisma.reconciliationCase.findFirstOrThrow({
      where: { kind: 'EVENT_PROCESSING_FAILED', paymentEventId: ev.id },
    });
    expect(c.details).toMatchObject({ attempts: String(MAX_EVENT_ATTEMPTS) });
    // Already set aside: a late failure report changes nothing.
    expect(await recordEventFailure(prisma, ev.id, new Error('again'))).toBe('SKIPPED');
  });

  it('a failed payout holds the supplier until finance resolves the case', async () => {
    const s = await seller();
    const b = await buyer();
    const first = await eligibleOrder(s, b);
    const payout = await pendingPayout(s);
    // The provider reports the transfer failed (for example, the account was closed).
    await finance
      .post(`/admin/sandbox/operations/${payout.providerRef}/complete`, { outcome: 'failure' })
      .expect(200);
    const op = await prisma.mockPspOperation.findUniqueOrThrow({
      where: { id: payout.providerRef! },
    });
    for (const e of op.outbox as unknown[]) {
      const body = JSON.stringify(e);
      await postWebhook(body, signWebhook(webhookSecret(env), body)).expect(200);
    }
    await processEvents(prisma);
    expect((await prisma.payout.findUniqueOrThrow({ where: { id: payout.id } })).state).toBe(
      'FAILED',
    );
    const c = await prisma.reconciliationCase.findFirstOrThrow({
      where: { kind: 'PAYOUT_FAILED', sellerWorkspaceId: s.ws },
    });
    expect(c.providerRef).toBe(payout.providerRef);
    expect(await stateOf(first)).toBe('HELD');

    // A newer order of the same supplier is held too; no payout can be requested.
    const second = await eligibleOrder(s, b).catch(() => null);
    expect(second).toBeNull(); // eligibleOrder expects ELIGIBLE: it is HELD instead
    const refused = await finance.post('/admin/payouts', { seller_workspace_id: s.ws }).expect(409);
    expect(refused.body.error.message_key).toBe('payout.nothing_eligible');

    await approver
      .post(`/admin/finance/reconciliation/${c.id}/resolve`, {
        resolution: 'Supplier confirmed new bank details with the provider',
      })
      .expect(200);
    expect(await stateOf(first)).toBe('ELIGIBLE');
    const retry = (await finance.post('/admin/payouts', { seller_workspace_id: s.ws }).expect(201))
      .body.data as { order_count: number };
    expect(retry.order_count).toBe(2);
  });

  it('flags a payout with the provider for over a day, once', async () => {
    const s = await seller();
    const b = await buyer();
    await eligibleOrder(s, b);
    const payout = await pendingPayout(s);
    // Test clock: submitted 25 hours ago.
    await prisma.payout.update({
      where: { id: payout.id },
      data: { submittedAt: new Date(Date.now() - 25 * 3_600_000) },
    });
    const psp = createSandboxPsp(prisma, env);
    await checkStuckOperations(prisma, psp);
    const c = await prisma.reconciliationCase.findFirstOrThrow({
      where: { kind: 'OPERATION_STUCK', providerRef: payout.providerRef! },
    });
    expect(c.details).toMatchObject({
      operation: 'payout',
      number: payout.number,
      provider_state: 'OPEN',
    });
    await checkStuckOperations(prisma, psp);
    expect(
      await prisma.reconciliationCase.count({
        where: { kind: 'OPERATION_STUCK', providerRef: payout.providerRef! },
      }),
    ).toBe(1);
    // A payout submitted recently is not flagged.
    expect((await checkStuckOperations(prisma, psp, { olderThanHours: 30 })).cases_opened).toBe(0);
  });
});
