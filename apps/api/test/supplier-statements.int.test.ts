/**
 * Phase 9C (P1-07) monthly supplier statements, integration tests against PostgreSQL: a month
 * with a sale, a partial refund and a paid payout ties to the ledger; months are Asia/Dubai
 * calendar months; the CSV download is audited; only the supplier's OWNER/FINANCE members and
 * platform finance can see it.
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import {
  completeSandboxSession,
  createSandboxPsp,
  dubaiMonthOf,
  dubaiMonthWindow,
  runSettlementSweep,
  signWebhook,
  submitApprovedSettlements,
  webhookSecret,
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
import { Client, loggedInAdmin, processEvents, signedInUser } from './helpers';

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
  return prisma.order.findUniqueOrThrow({ where: { id } });
}

/** Sends the sandbox provider's outcome for a refund or payout through the webhook. */
async function complete(providerRef: string) {
  await finance
    .post(`/admin/sandbox/operations/${providerRef}/complete`, { outcome: 'success' })
    .expect(200);
  const op = await prisma.mockPspOperation.findUniqueOrThrow({ where: { id: providerRef } });
  for (const e of op.outbox as unknown[]) {
    const body = JSON.stringify(e);
    await postWebhook(body, signWebhook(webhookSecret(env), body)).expect(200);
  }
  await processEvents(prisma);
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

describe('Phase 9C supplier statements', () => {
  it('Dubai months: boundaries at 20:00 UTC on the last day of the previous month', () => {
    expect(dubaiMonthWindow('2026-03')).toEqual({
      start: new Date('2026-02-28T20:00:00.000Z'),
      end: new Date('2026-03-31T20:00:00.000Z'),
    });
    expect(dubaiMonthWindow('2026-12').end).toEqual(new Date('2026-12-31T20:00:00.000Z'));
    expect(dubaiMonthOf(new Date('2026-03-31T19:59:59.999Z'))).toBe('2026-03');
    expect(dubaiMonthOf(new Date('2026-03-31T20:00:00.000Z'))).toBe('2026-04');
    expect(() => dubaiMonthWindow('2026-13')).toThrow();
  });

  it('a sale, a partial refund and a paid payout tie to the ledger', async () => {
    const s = await seller();
    const b = await buyer();
    const order = await eligibleOrder(s, b);
    const month = dubaiMonthOf(new Date());

    // Partial refund of AED 10 (merchandise part reverses part of the commission).
    const r = (
      await finance
        .post('/admin/refunds', { order_id: order.id, amount_fils: '1000', reason: 'Short item' })
        .expect(201)
    ).body.data as { id: string };
    await approver.post(`/admin/refunds/${r.id}/approve`, { reason: 'Checked' }).expect(200);
    await submitApprovedSettlements(prisma, createSandboxPsp(prisma, env));
    const refund = await prisma.refund.findUniqueOrThrow({ where: { id: r.id } });
    await complete(refund.providerRef!);
    expect((await prisma.refund.findUniqueOrThrow({ where: { id: r.id } })).state).toBe(
      'SUCCEEDED',
    );
    const refundSeller = refund.amountFils - refund.commissionFils;

    // Payout of what is left, paid by the provider.
    const p = (await finance.post('/admin/payouts', { seller_workspace_id: s.ws }).expect(201)).body
      .data as { id: string };
    await approver.post(`/admin/payouts/${p.id}/approve`, { reason: 'Checked' }).expect(200);
    await submitApprovedSettlements(prisma, createSandboxPsp(prisma, env));
    const payout = await prisma.payout.findUniqueOrThrow({ where: { id: p.id } });
    await complete(payout.providerRef!);
    expect((await prisma.payout.findUniqueOrThrow({ where: { id: p.id } })).state).toBe('PAID');
    expect(payout.amountFils).toBe(order.sellerPayableFils - refundSeller);

    const months = (await s.client.get(`/seller/workspaces/${s.ws}/finance/statements`).expect(200))
      .body.data.months;
    expect(months).toEqual([month]);
    const st = (
      await s.client.get(`/seller/workspaces/${s.ws}/finance/statements/${month}`).expect(200)
    ).body.data;
    expect(st).toMatchObject({
      month,
      complete: false,
      sandbox: true,
      opening_payable_fils: '0',
      gross_sales_fils: (order.sellerPayableFils + order.commissionFils).toString(),
      commission_fils: order.commissionFils.toString(),
      commission_reversed_fils: refund.commissionFils.toString(),
      commission_vat_fils: null,
      net_sales_fils: order.sellerPayableFils.toString(),
      refunds_fils: refundSeller.toString(),
      chargebacks_fils: '0',
      payouts_fils: payout.amountFils.toString(),
      other_fils: '0',
      closing_payable_fils: '0',
      closing_recovery_fils: '0',
      reconciles: true,
    });
    expect(order.sellerPayableFils + order.commissionFils).toBe(order.totalFils);
    expect(st.lines.map((l: { category: string }) => l.category)).toEqual([
      'SALE',
      'REFUND',
      'PAYOUT',
    ]);
    expect(st.lines[0]).toMatchObject({
      order_number: order.number,
      gross_fils: order.totalFils.toString(),
      payable_fils: order.sellerPayableFils.toString(),
    });
    expect(st.lines[2].payable_fils).toBe((-payout.amountFils).toString());

    // The previous month is empty for this new supplier; a future month does not exist.
    const [y, m] = month.split('-').map(Number) as [number, number];
    const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
    const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
    const empty = (
      await s.client.get(`/seller/workspaces/${s.ws}/finance/statements/${prev}`).expect(200)
    ).body.data;
    expect(empty).toMatchObject({ complete: true, lines: [], reconciles: true });
    await s.client.get(`/seller/workspaces/${s.ws}/finance/statements/${next}`).expect(404);
    const bad = await s.client
      .get(`/seller/workspaces/${s.ws}/finance/statements/2026-1`)
      .expect(422);
    expect(bad.body.error.field_errors).toEqual({ month: 'format' });

    // CSV download: summary, disclaimer, one row per movement; audited.
    const csv = await s.client
      .get(`/seller/workspaces/${s.ws}/finance/statements/${month}/csv`)
      .expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.headers['cache-control']).toContain('no-store');
    const text = csv.text;
    expect(text).toContain('Statement of account - not a tax invoice');
    expect(text).toContain('SANDBOX - not real money');
    expect(text).toContain('VAT on commission,pending professional tax advice');
    expect(text).toContain('Reconciles to ledger,yes');
    expect(text).toContain(`SALE,Checkout `);
    expect(
      await prisma.auditEvent.count({
        where: { action: 'supplier_statement.downloaded', resourceId: s.ws },
      }),
    ).toBe(1);

    // Platform finance sees the same statement; support does not.
    const admin = (await finance.get(`/admin/suppliers/${s.ws}/statements/${month}`).expect(200))
      .body.data;
    expect(admin).toEqual({ ...st, company_name: admin.company_name });
    await finance.get(`/admin/suppliers/${s.ws}/statements/${month}/csv`).expect(200);
    await support.get(`/admin/suppliers/${s.ws}/statements/${month}`).expect(403);
    // A buyer workspace is not a supplier.
    await finance.get(`/admin/suppliers/${b.ws}/statements/${month}`).expect(404);
  }, 120_000);

  it('only the supplier finance roles see statements; other companies get 404', async () => {
    const s = await seller();
    const other = await seller();
    const month = dubaiMonthOf(new Date());
    await other.client.get(`/seller/workspaces/${s.ws}/finance/statements/${month}`).expect(404);
    await other.client
      .get(`/seller/workspaces/${s.ws}/finance/statements/${month}/csv`)
      .expect(404);

    const { client: sales, email } = await signedInUser(app, env, prisma, 'sales');
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await prisma.membership.create({ data: { workspaceId: s.ws, userId: user.id, role: 'SALES' } });
    await sales.get(`/seller/workspaces/${s.ws}/finance/statements/${month}`).expect(403);
    await sales.get(`/seller/workspaces/${s.ws}/finance/statements`).expect(403);
  });
});
