/**
 * Phase 9C integration tests against PostgreSQL: provider settlement reports and reconciliation.
 * Covers the sandbox provider's report matching the platform, an uploaded report with an amount
 * difference (case opened, payout held), an unknown reference, an unconfirmed capture, a fee
 * line, records missing from a report (reported the next day, or a REPORT_MISSING case), CSV
 * validation with row errors, duplicate and future dates, permissions and immutability. Report
 * days are random past Dubai dates so parallel tests never share a day.
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import {
  completeSandboxSession,
  parseSettlementCsv,
  runDailyReconciliation,
  runSettlementSweep,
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
import { Client, loggedInAdmin, processEvents } from './helpers';

let app: INestApplication;
let env: AppEnv;
let prisma: PrismaClient;
let finance: Client;
let support: Client;

const ctx = {} as CommerceCtx;
const { seller, buyer, product, addToCart, checkoutFor, startPayment, deliverQueued } =
  commerceFixtures(ctx);

const DAY = 86_400_000;
const HEADER = 'type,provider_ref,amount_fils,fee_fils,currency,occurred_at';
const csv = (rows: string[]) => Buffer.from([HEADER, ...rows].join('\n'));
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** A random past Dubai date (and the next day) with no sandbox report yet. */
async function freeDay(): Promise<Date> {
  for (;;) {
    const d = new Date(Date.UTC(1990 + Math.floor(Math.random() * 30), 0, 1));
    d.setUTCDate(1 + Math.floor(Math.random() * 360));
    const used = await prisma.settlementReport.count({
      where: { provider: 'sandbox', reportDate: { in: [d, new Date(d.getTime() + DAY)] } },
    });
    if (!used) return d;
  }
}
/** Noon in Dubai on that date (08:00 UTC). */
const noon = (d: Date) => new Date(d.getTime() + 8 * 3_600_000);

async function paidOrder(s: Seller, b: Buyer) {
  const p = await product(s, 500);
  await addToCart(b, p.skuId, 10).expect(201);
  const c = await checkoutFor(b);
  const sessionId = await startPayment(b, c.id);
  expect(await completeSandboxSession(prisma, sessionId, 'success')).toBe(true);
  await deliverQueued(sessionId);
  await processEvents(prisma);
  const o = await prisma.order.findUniqueOrThrow({ where: { id: c.orders[0].id as string } });
  const payment = await prisma.payment.findFirstOrThrow({ where: { checkoutId: c.id } });
  return { order: o, payment, sessionId };
}

/** Test clock: record the capture (platform and sandbox provider) on the given day. */
async function capturedOn(p: { payment: { id: string }; sessionId: string }, day: Date) {
  await prisma.payment.update({ where: { id: p.payment.id }, data: { capturedAt: noon(day) } });
  await prisma.$executeRaw`UPDATE mock_psp_sessions SET updated_at = ${noon(day)} WHERE id = ${p.sessionId}`;
}

async function eligible(o: Order) {
  await prisma.order.update({
    where: { id: o.id },
    data: {
      state: 'COMPLETED',
      deliveryVerifiedAt: new Date(Date.now() - 15 * DAY),
      disputeWindowEndsAt: new Date(Date.now() - DAY),
    },
  });
  await runSettlementSweep(prisma, { orderIds: [o.id] });
}

const upload = (day: Date, rows: string[], dryRun = false, name = 'report.csv') =>
  finance.upload(
    '/admin/settlement-reports',
    { provider: 'sandbox', report_date: iso(day), dry_run: String(dryRun) },
    { name, content: csv(rows), type: 'text/csv' },
  );

beforeAll(async () => {
  Object.assign(ctx, await setupCommerce());
  ({ app, env, prisma } = ctx);
  finance = (await loggedInAdmin(app, env, prisma, ['FINANCE'])).client;
  support = (await loggedInAdmin(app, env, prisma, ['SUPPORT'])).client;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe('settlement CSV parsing', () => {
  it('reports every row error and accepts quoted fields', () => {
    const ok = parseSettlementCsv(
      `${HEADER}\r\npayment,"cs_1",1000,0,AED,2026-01-01T08:00:00Z\nfee,f1,25,,aed,\n`,
    );
    expect(ok.errors).toEqual([]);
    expect(ok.lines.map((l) => [l.type, l.amountFils])).toEqual([
      ['PAYMENT', 1000n],
      ['FEE', 25n],
    ]);
    const bad = parseSettlementCsv(
      `${HEADER}\npayment,cs_1,10.50,0,AED,\nwire,x,1,0,AED,\npayment,cs_1,1,0,USD,yesterday`,
    );
    expect(bad.lines).toEqual([]);
    expect(bad.errors).toEqual([
      { row: 2, field: 'amount_fils', problem: 'format' },
      { row: 3, field: 'type', problem: 'unknown_type' },
      { row: 4, field: 'currency', problem: 'currency' },
      { row: 4, field: 'occurred_at', problem: 'format' },
      { row: 4, field: 'provider_ref', problem: 'duplicate' },
    ]);
    expect(parseSettlementCsv('kind,ref\npayment,x').errors[0]?.problem).toBe('columns');
  });
});

describe('Phase 9C settlement reports', () => {
  it('the sandbox report matches the platform records of that day', async () => {
    const s = await seller();
    const b = await buyer();
    const p = await paidOrder(s, b);
    const day = await freeDay();
    await capturedOn(p, day);
    const res = await finance
      .post('/admin/settlement-reports/sandbox', { report_date: iso(day) })
      .expect(200);
    const r = res.body.data;
    expect(r.source).toBe('SANDBOX');
    expect(r.difference_count).toBe(0);
    expect(r.cases_opened).toBe(0);
    const line = r.lines.find((l: { provider_ref: string }) => l.provider_ref === p.sessionId);
    expect(line).toMatchObject({ type: 'PAYMENT', status: 'MATCHED', resource_id: p.payment.id });
    expect(r.gross_in_fils).toBe(p.payment.amountFils.toString());
    // Once per day and provider.
    expect(
      (
        await finance
          .post('/admin/settlement-reports/sandbox', { report_date: iso(day) })
          .expect(409)
      ).body.error.message_key,
    ).toBe('settlement_report.exists');
  });

  it('the daily task imports the sandbox report for yesterday once', async () => {
    const s = await seller();
    const b = await buyer();
    const p = await paidOrder(s, b);
    const day = await freeDay();
    await capturedOn(p, day);
    const now = new Date(day.getTime() + DAY + 2 * 3_600_000); // 06:00 Dubai the next day
    const first = await runDailyReconciliation(prisma, { now });
    expect(first).toMatchObject({ report_date: iso(day), imported: true, differences: 0 });
    expect((await runDailyReconciliation(prisma, { now })).imported).toBe(false);
  });

  it('differences open cases; an amount difference holds the payout', async () => {
    const s = await seller();
    const b = await buyer();
    const paid = await paidOrder(s, b);
    await eligible(paid.order);
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: paid.order.id } })).settlementState,
    ).toBe('ELIGIBLE');
    // A second checkout whose payment was started but never captured on the platform.
    const p2 = await product(s, 500);
    await addToCart(b, p2.skuId, 10).expect(201);
    const c2 = await checkoutFor(b);
    const unconfirmed = await startPayment(b, c2.id);

    const day = await freeDay();
    await capturedOn(paid, day);
    const short = paid.payment.amountFils - 100n;
    const rows = [
      `payment,${paid.sessionId},${short},250,AED,${noon(day).toISOString()}`,
      `payment,${unconfirmed},5000,0,AED,`,
      `refund,rf_${'0'.repeat(32)},700,0,AED,`,
      `fee,monthly_fee,1500,0,AED,`,
    ];
    const dry = (await upload(day, rows, true).expect(200)).body.data;
    expect(dry).toEqual({ valid: true, rows: 4, errors: [] });
    expect(await prisma.settlementReport.count({ where: { reportDate: day } })).toBe(0);

    const r = (await upload(day, rows).expect(200)).body.data;
    const status = (ref: string) =>
      r.lines.find((l: { provider_ref: string }) => l.provider_ref === ref)?.status;
    expect(status(paid.sessionId)).toBe('AMOUNT_DIFFERS');
    expect(status(unconfirmed)).toBe('NOT_CONFIRMED');
    expect(status(`rf_${'0'.repeat(32)}`)).toBe('UNKNOWN_REFERENCE');
    expect(status('monthly_fee')).toBe('FEE');
    expect(r.cases_opened).toBe(3);
    expect(r.fees_fils).toBe('1750');
    expect(r.file_name).toBe('report.csv');
    const amountCase = await prisma.reconciliationCase.findFirstOrThrow({
      where: { kind: 'REPORT_AMOUNT_DIFFERS', paymentId: paid.payment.id },
    });
    expect(amountCase.checkoutId).toBe(paid.order.checkoutId);
    expect(amountCase.details).toMatchObject({
      reported_fils: short.toString(),
      platform_fils: paid.payment.amountFils.toString(),
    });
    // The open case holds the order until finance resolves it.
    expect(
      (await prisma.order.findUniqueOrThrow({ where: { id: paid.order.id } })).settlementState,
    ).toBe('HELD');
    expect(
      await prisma.auditEvent.count({
        where: { action: 'settlement_report.imported', resourceId: r.id },
      }),
    ).toBe(1);
  });

  it('a record missing from one day is matched the next day or opens a case', async () => {
    const s = await seller();
    const b = await buyer();
    const late = await paidOrder(s, b);
    const lost = await paidOrder(s, b);
    const day = await freeDay();
    const next = new Date(day.getTime() + DAY);
    await capturedOn(late, day);
    await capturedOn(lost, day);

    const first = (await upload(day, []).expect(200)).body.data;
    const missing = first.lines.filter(
      (l: { status: string }) => l.status === 'MISSING_FROM_REPORT',
    );
    expect(missing.map((l: { provider_ref: string }) => l.provider_ref).sort()).toEqual(
      [late.sessionId, lost.sessionId].sort(),
    );
    expect(first.cases_opened).toBe(0);

    const second = (
      await upload(next, [`payment,${late.sessionId},${late.payment.amountFils},0,AED,`]).expect(
        200,
      )
    ).body.data;
    expect(second.cases_opened).toBe(1);
    const after = (await finance.get(`/admin/settlement-reports/${first.id}`).expect(200)).body
      .data;
    const byRef = (ref: string) =>
      after.lines.find((l: { provider_ref: string }) => l.provider_ref === ref);
    expect(byRef(late.sessionId).status).toBe('REPORTED_LATER');
    expect(byRef(lost.sessionId).status).toBe('MISSING_FROM_REPORT');
    expect(byRef(lost.sessionId).case_id).not.toBeNull();
    const c = await prisma.reconciliationCase.findUniqueOrThrow({
      where: { id: byRef(lost.sessionId).case_id },
    });
    expect(c.kind).toBe('REPORT_MISSING');
    expect(c.paymentId).toBe(lost.payment.id);
  });

  it('validates files, dates and permissions; reports are immutable', async () => {
    const day = await freeDay();
    const dry = (await upload(day, ['payment,x,1.5,0,AED,'], true).expect(200)).body.data;
    expect(dry.valid).toBe(false);
    expect(dry.errors[0]).toEqual({ row: 2, field: 'amount_fils', problem: 'format' });
    const refused = await upload(day, ['payment,x,1.5,0,AED,']).expect(422);
    expect(refused.body.error.message_key).toBe('settlement_report.invalid_rows');
    await upload(day, [], false, 'report.pdf').expect(422);
    const tomorrow = new Date(Date.now() + DAY);
    const future = await upload(
      new Date(Date.UTC(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth(), tomorrow.getUTCDate())),
      [],
    ).expect(422);
    expect(future.body.error.message_key).toBe('settlement_report.future_date');
    await finance
      .upload(
        '/admin/settlement-reports',
        { report_date: '2001-02-30' },
        { name: 'r.csv', content: csv([]), type: 'text/csv' },
      )
      .expect(422);

    await support.get('/admin/settlement-reports').expect(403);
    await support
      .upload(
        '/admin/settlement-reports',
        { report_date: iso(day) },
        { name: 'r.csv', content: csv([]), type: 'text/csv' },
      )
      .expect(403);

    const r = (await upload(day, []).expect(200)).body.data;
    const listed = (await finance.get('/admin/settlement-reports').expect(200)).body.data;
    expect(Array.isArray(listed)).toBe(true);
    await expect(
      prisma.settlementReport.update({ where: { id: r.id }, data: { feesFils: 1n } }),
    ).rejects.toThrow(/immutable/);
    await expect(prisma.settlementReport.delete({ where: { id: r.id } })).rejects.toThrow(
      /immutable/,
    );
    await finance.get('/admin/settlement-reports/not-a-uuid').expect(404);
  });
});
