import type { Prisma, PrismaClient } from '@prisma/client';
import { writeAudit } from './audit';
import { recomputeSettlement } from './settlement';

/**
 * Phase 9C (part of roadmap P0-05): provider settlement reports and daily reconciliation.
 *
 * A settlement report is the provider's own list of what moved on one day (Dubai time): captured
 * payments, refunds, payouts, chargebacks and their reversals, and fees. Each line is matched to
 * the platform's record by type and provider reference, and every platform record of that day
 * that the report does not contain is listed too. Differences open reconciliation cases, which
 * hold the affected orders' payouts until finance resolves them (C-01 `reconciliation_open`).
 *
 * Timing: a record reported one day later (around midnight) is not an error. A platform record
 * missing from day D's report is marked REPORTED_LATER when day D+1's report contains it, and
 * only otherwise opens a REPORT_MISSING case when day D+1's report is imported.
 *
 * Reports are immutable once imported (database triggers). Fees are recorded on the report but
 * not posted to the ledger: fee accounting waits for the provider agreement and tax adviser.
 * Sandbox: the labelled sandbox provider produces its report from its own tables; no provider
 * file has been received from a real provider (C-23, C-24).
 */

type TxClient = Prisma.TransactionClient;
type LineType = 'PAYMENT' | 'REFUND' | 'PAYOUT' | 'CHARGEBACK' | 'CHARGEBACK_REVERSAL' | 'FEE';
type LineStatus =
  | 'MATCHED'
  | 'AMOUNT_DIFFERS'
  | 'UNKNOWN_REFERENCE'
  | 'NOT_CONFIRMED'
  | 'MISSING_FROM_REPORT'
  | 'FEE';

export const SETTLEMENT_CSV_COLUMNS = [
  'type',
  'provider_ref',
  'amount_fils',
  'fee_fils',
  'currency',
  'occurred_at',
] as const;
export const SETTLEMENT_MAX_ROWS = 10_000;
const TYPES: Record<string, LineType> = {
  payment: 'PAYMENT',
  refund: 'REFUND',
  payout: 'PAYOUT',
  chargeback: 'CHARGEBACK',
  chargeback_reversal: 'CHARGEBACK_REVERSAL',
  fee: 'FEE',
};
const MONEY_IN: LineType[] = ['PAYMENT', 'CHARGEBACK_REVERSAL'];
const DUBAI_OFFSET_MS = 4 * 3_600_000;
const DAY_MS = 86_400_000;

export interface SettlementLineInput {
  lineNo: number;
  type: LineType;
  providerRef: string;
  amountFils: bigint;
  feeFils: bigint;
  occurredAt: Date | null;
}
export interface SettlementCsvError {
  row: number;
  field: string;
  problem: 'required' | 'format' | 'unknown_type' | 'currency' | 'duplicate' | 'columns' | 'rows';
}

/** The UTC instants bounding a Dubai calendar day given as YYYY-MM-DD (UTC midnight Date). */
export function dubaiDayWindow(reportDate: Date): { start: Date; end: Date } {
  const start = new Date(reportDate.getTime() - DUBAI_OFFSET_MS);
  return { start, end: new Date(start.getTime() + DAY_MS) };
}

/** Yesterday's Dubai date (as a UTC-midnight Date for @db.Date columns). */
export function previousDubaiDate(now: Date = new Date()): Date {
  const local = new Date(now.getTime() + DUBAI_OFFSET_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - 1));
}

/** Minimal RFC 4180 CSV parser (quoted fields, doubled quotes, CRLF or LF). */
export function parseCsv(text: string, keepEmptyRows = false): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"' && field === '') quoted = true;
    else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return keepEmptyRows ? rows : rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/**
 * Parse a settlement report in the platform's normalised CSV format (columns in
 * SETTLEMENT_CSV_COLUMNS; money in integer fils, AED only). Returns every row error; a file with
 * any error is not imported.
 */
export function parseSettlementCsv(text: string): {
  lines: SettlementLineInput[];
  errors: SettlementCsvError[];
} {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''));
  const errors: SettlementCsvError[] = [];
  const header = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
  if (
    header.length !== SETTLEMENT_CSV_COLUMNS.length ||
    SETTLEMENT_CSV_COLUMNS.some((c, i) => header[i] !== c)
  )
    return { lines: [], errors: [{ row: 1, field: 'header', problem: 'columns' }] };
  if (rows.length - 1 > SETTLEMENT_MAX_ROWS)
    return { lines: [], errors: [{ row: 1, field: 'file', problem: 'rows' }] };
  const lines: SettlementLineInput[] = [];
  const seen = new Set<string>();
  rows.slice(1).forEach((cells, idx) => {
    const row = idx + 2;
    const v = (i: number) => (cells[i] ?? '').trim();
    const type = TYPES[v(0).toLowerCase()];
    if (!v(0)) errors.push({ row, field: 'type', problem: 'required' });
    else if (!type) errors.push({ row, field: 'type', problem: 'unknown_type' });
    const ref = v(1);
    if (!ref) errors.push({ row, field: 'provider_ref', problem: 'required' });
    else if (!/^[A-Za-z0-9_.:-]{1,100}$/.test(ref))
      errors.push({ row, field: 'provider_ref', problem: 'format' });
    const amount = v(2);
    if (!/^\d{1,15}$/.test(amount)) errors.push({ row, field: 'amount_fils', problem: 'format' });
    const fee = v(3) || '0';
    if (!/^\d{1,15}$/.test(fee)) errors.push({ row, field: 'fee_fils', problem: 'format' });
    if (v(4).toUpperCase() !== 'AED') errors.push({ row, field: 'currency', problem: 'currency' });
    let occurredAt: Date | null = null;
    if (v(5)) {
      const d = new Date(v(5));
      if (Number.isNaN(d.getTime()) || !/^\d{4}-\d{2}-\d{2}T/.test(v(5)))
        errors.push({ row, field: 'occurred_at', problem: 'format' });
      else occurredAt = d;
    }
    if (type && ref) {
      const key = `${type}:${ref}`;
      if (type !== 'FEE' && seen.has(key))
        errors.push({ row, field: 'provider_ref', problem: 'duplicate' });
      seen.add(key);
    }
    if (type && ref && /^\d{1,15}$/.test(amount) && /^\d{1,15}$/.test(fee))
      lines.push({
        lineNo: row,
        type,
        providerRef: ref,
        amountFils: BigInt(amount),
        feeFils: BigInt(fee),
        occurredAt,
      });
  });
  return { lines: errors.length ? [] : lines, errors };
}

type PlatformRecord = {
  type: LineType;
  providerRef: string;
  amountFils: bigint;
  resourceType: string;
  resourceId: string;
  checkoutId: string | null;
  paymentId: string | null;
};

/** What the platform recorded as moving with this provider during the report day. */
async function platformRecords(
  tx: TxClient,
  provider: string,
  start: Date,
  end: Date,
): Promise<PlatformRecord[]> {
  const window = { gte: start, lt: end };
  const [payments, refunds, payouts, opened, reversed] = await Promise.all([
    tx.payment.findMany({ where: { provider, capturedAt: window } }),
    tx.refund.findMany({
      where: { state: 'SUCCEEDED', completedAt: window },
      include: { order: { select: { checkoutId: true } } },
    }),
    tx.payout.findMany({ where: { state: 'PAID', paidAt: window } }),
    tx.chargeback.findMany({ where: { provider, openedAt: window } }),
    tx.chargeback.findMany({ where: { provider, state: 'WON', decidedAt: window } }),
  ]);
  return [
    ...payments.map((p) => ({
      type: 'PAYMENT' as const,
      providerRef: p.providerRef,
      amountFils: p.amountFils,
      resourceType: 'payment',
      resourceId: p.id,
      checkoutId: p.checkoutId,
      paymentId: p.id,
    })),
    ...refunds
      .filter((r) => r.providerRef)
      .map((r) => ({
        type: 'REFUND' as const,
        providerRef: r.providerRef!,
        amountFils: r.amountFils,
        resourceType: 'refund',
        resourceId: r.id,
        checkoutId: r.order.checkoutId,
        paymentId: r.paymentId,
      })),
    ...payouts
      .filter((p) => p.providerRef)
      .map((p) => ({
        type: 'PAYOUT' as const,
        providerRef: p.providerRef!,
        amountFils: p.amountFils,
        resourceType: 'payout',
        resourceId: p.id,
        checkoutId: null,
        paymentId: null,
      })),
    ...opened.map((c) => ({
      type: 'CHARGEBACK' as const,
      providerRef: c.providerRef,
      amountFils: c.amountFils,
      resourceType: 'chargeback',
      resourceId: c.id,
      checkoutId: c.checkoutId,
      paymentId: c.paymentId,
    })),
    ...reversed.map((c) => ({
      type: 'CHARGEBACK_REVERSAL' as const,
      providerRef: c.providerRef,
      amountFils: c.amountFils,
      resourceType: 'chargeback',
      resourceId: c.id,
      checkoutId: c.checkoutId,
      paymentId: c.paymentId,
    })),
  ];
}

type Match = {
  status: LineStatus;
  platformFils: bigint | null;
  resourceType: string | null;
  resourceId: string | null;
  checkoutId: string | null;
  paymentId: string | null;
};

/** Find the platform record a provider line refers to, whatever day it was recorded. */
async function matchLine(tx: TxClient, provider: string, l: SettlementLineInput): Promise<Match> {
  const none: Match = {
    status: 'UNKNOWN_REFERENCE',
    platformFils: null,
    resourceType: null,
    resourceId: null,
    checkoutId: null,
    paymentId: null,
  };
  if (l.type === 'FEE') return { ...none, status: 'FEE' };
  const judge = (
    confirmed: boolean,
    amount: bigint,
    base: Omit<Match, 'status' | 'platformFils'>,
  ) =>
    ({
      ...base,
      platformFils: amount,
      status: !confirmed ? 'NOT_CONFIRMED' : amount !== l.amountFils ? 'AMOUNT_DIFFERS' : 'MATCHED',
    }) as Match;
  if (l.type === 'PAYMENT') {
    const p = await tx.payment.findFirst({ where: { provider, providerRef: l.providerRef } });
    if (!p) return none;
    return judge(
      ['CAPTURED', 'PARTIALLY_REFUNDED', 'REFUNDED'].includes(p.state) && !!p.capturedAt,
      p.amountFils,
      { resourceType: 'payment', resourceId: p.id, checkoutId: p.checkoutId, paymentId: p.id },
    );
  }
  if (l.type === 'REFUND') {
    const r = await tx.refund.findFirst({
      where: { providerRef: l.providerRef },
      include: { order: { select: { checkoutId: true } } },
    });
    if (!r) return none;
    return judge(r.state === 'SUCCEEDED', r.amountFils, {
      resourceType: 'refund',
      resourceId: r.id,
      checkoutId: r.order.checkoutId,
      paymentId: r.paymentId,
    });
  }
  if (l.type === 'PAYOUT') {
    const p = await tx.payout.findFirst({ where: { providerRef: l.providerRef } });
    if (!p) return none;
    return judge(p.state === 'PAID', p.amountFils, {
      resourceType: 'payout',
      resourceId: p.id,
      checkoutId: null,
      paymentId: null,
    });
  }
  const c = await tx.chargeback.findFirst({ where: { provider, providerRef: l.providerRef } });
  if (!c) return none;
  return judge(l.type === 'CHARGEBACK' || c.state === 'WON', c.amountFils, {
    resourceType: 'chargeback',
    resourceId: c.id,
    checkoutId: c.checkoutId,
    paymentId: c.paymentId,
  });
}

const CASE_FOR: Partial<Record<LineStatus, string>> = {
  AMOUNT_DIFFERS: 'REPORT_AMOUNT_DIFFERS',
  UNKNOWN_REFERENCE: 'REPORT_UNKNOWN_REFERENCE',
  NOT_CONFIRMED: 'REPORT_NOT_CONFIRMED',
};

async function openReportCase(
  tx: TxClient,
  kind: string,
  ids: { checkoutId: string | null; paymentId: string | null },
  details: Record<string, string | null>,
  touched: Set<string>,
): Promise<string> {
  const c = await tx.reconciliationCase.create({
    data: {
      kind: kind as Prisma.ReconciliationCaseCreateInput['kind'],
      checkoutId: ids.checkoutId,
      paymentId: ids.paymentId,
      details: details as Prisma.InputJsonValue,
    },
  });
  if (ids.checkoutId) touched.add(ids.checkoutId);
  return c.id;
}

export type ImportResult =
  | { ok: true; reportId: string; differences: number; casesOpened: number }
  | { ok: false; error: 'settlement_report.exists' | 'settlement_report.future_date' };

/**
 * Import one day's report for a provider, match it and open cases for differences (one
 * transaction; a report per provider and day). Also settles the previous day's missing records.
 */
export async function importSettlementReport(
  prisma: PrismaClient,
  input: {
    provider: string;
    reportDate: Date;
    source: 'SANDBOX' | 'UPLOAD';
    fileName?: string | null;
    importedById?: string | null;
    lines: SettlementLineInput[];
    now?: Date;
  },
): Promise<ImportResult> {
  const now = input.now ?? new Date();
  const { start, end } = dubaiDayWindow(input.reportDate);
  if (end.getTime() > now.getTime()) return { ok: false, error: 'settlement_report.future_date' };
  return prisma.$transaction(
    async (tx): Promise<ImportResult> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`settlement-report:${input.provider}`}))`;
      const exists = await tx.settlementReport.findUnique({
        where: {
          provider_reportDate: { provider: input.provider, reportDate: input.reportDate },
        },
      });
      if (exists) return { ok: false, error: 'settlement_report.exists' };

      const touched = new Set<string>();
      const rows: Prisma.SettlementReportLineCreateManyInput[] = [];
      let matched = 0;
      let differences = 0;
      let cases = 0;
      let grossIn = 0n;
      let grossOut = 0n;
      let fees = 0n;
      const reportedKeys = new Set<string>();
      const reportedRefs = new Set<string>();
      const reportId = (await tx.$queryRaw<{ id: string }[]>`SELECT gen_random_uuid() AS id`)[0]!
        .id;
      for (const l of input.lines) {
        reportedKeys.add(`${l.type}:${l.providerRef}`);
        reportedRefs.add(l.providerRef);
        fees += l.feeFils;
        if (l.type === 'FEE') fees += l.amountFils;
        else if (MONEY_IN.includes(l.type)) grossIn += l.amountFils;
        else grossOut += l.amountFils;
        const m = await matchLine(tx, input.provider, l);
        let caseId: string | null = null;
        const kind = CASE_FOR[m.status];
        if (kind) {
          differences++;
          cases++;
          caseId = await openReportCase(
            tx,
            kind,
            m,
            {
              report_date: input.reportDate.toISOString().slice(0, 10),
              line: String(l.lineNo),
              type: l.type,
              provider_ref: l.providerRef,
              reported_fils: l.amountFils.toString(),
              platform_fils: m.platformFils?.toString() ?? null,
            },
            touched,
          );
        } else if (m.status === 'MATCHED') matched++;
        rows.push({
          reportId,
          lineNo: l.lineNo,
          type: l.type,
          providerRef: l.providerRef,
          amountFils: l.amountFils,
          feeFils: l.feeFils,
          occurredAt: l.occurredAt,
          status: m.status,
          platformFils: m.platformFils,
          resourceType: m.resourceType,
          resourceId: m.resourceId,
          caseId,
        });
      }
      // Platform records of the day that the provider did not report (case only if still
      // missing from the next day's report).
      for (const r of await platformRecords(tx, input.provider, start, end)) {
        if (reportedKeys.has(`${r.type}:${r.providerRef}`)) continue;
        differences++;
        rows.push({
          reportId,
          lineNo: null,
          type: r.type,
          providerRef: r.providerRef,
          amountFils: r.amountFils,
          status: 'MISSING_FROM_REPORT',
          platformFils: r.amountFils,
          resourceType: r.resourceType,
          resourceId: r.resourceId,
        });
      }

      // The previous day's missing records: reported today (timing) or a REPORT_MISSING case.
      const prev = await tx.settlementReport.findUnique({
        where: {
          provider_reportDate: {
            provider: input.provider,
            reportDate: new Date(input.reportDate.getTime() - DAY_MS),
          },
        },
      });
      if (prev) {
        const missing = await tx.settlementReportLine.findMany({
          where: { reportId: prev.id, status: 'MISSING_FROM_REPORT', caseId: null },
        });
        for (const m of missing) {
          if (reportedRefs.has(m.providerRef)) {
            await tx.settlementReportLine.update({
              where: { id: m.id },
              data: { status: 'REPORTED_LATER' },
            });
            continue;
          }
          const ids = await recordIds(tx, m.resourceType, m.resourceId);
          const caseId = await openReportCase(
            tx,
            'REPORT_MISSING',
            ids,
            {
              report_date: prev.reportDate.toISOString().slice(0, 10),
              type: m.type,
              provider_ref: m.providerRef,
              platform_fils: m.amountFils.toString(),
            },
            touched,
          );
          cases++;
          await tx.settlementReportLine.update({ where: { id: m.id }, data: { caseId } });
        }
      }
      await tx.settlementReport.create({
        data: {
          id: reportId,
          provider: input.provider,
          reportDate: input.reportDate,
          source: input.source,
          fileName: input.fileName ?? null,
          importedById: input.importedById ?? null,
          lineCount: input.lines.length,
          matchedCount: matched,
          differenceCount: differences,
          casesOpened: cases,
          grossInFils: grossIn,
          grossOutFils: grossOut,
          feesFils: fees,
        },
      });
      if (rows.length) await tx.settlementReportLine.createMany({ data: rows });
      for (const checkoutId of touched) {
        const orders = await tx.order.findMany({ where: { checkoutId }, select: { id: true } });
        for (const o of orders) await recomputeSettlement(tx, o.id, now);
      }
      await writeAudit(tx, {
        actorId: input.importedById ?? null,
        actorType: input.importedById ? 'admin' : 'system',
        action: 'settlement_report.imported',
        resourceType: 'settlement_report',
        resourceId: reportId,
        details: {
          provider: input.provider,
          report_date: input.reportDate.toISOString().slice(0, 10),
          source: input.source,
          lines: input.lines.length,
          matched,
          differences,
          cases_opened: cases,
        },
      });
      return { ok: true, reportId, differences, casesOpened: cases };
    },
    { timeout: 60_000 },
  );
}

async function recordIds(
  tx: TxClient,
  type: string | null,
  id: string | null,
): Promise<{ checkoutId: string | null; paymentId: string | null }> {
  if (!id) return { checkoutId: null, paymentId: null };
  if (type === 'payment') {
    const p = await tx.payment.findUnique({ where: { id } });
    return { checkoutId: p?.checkoutId ?? null, paymentId: id };
  }
  if (type === 'refund') {
    const r = await tx.refund.findUnique({
      where: { id },
      include: { order: { select: { checkoutId: true } } },
    });
    return { checkoutId: r?.order.checkoutId ?? null, paymentId: r?.paymentId ?? null };
  }
  if (type === 'chargeback') {
    const c = await tx.chargeback.findUnique({ where: { id } });
    return { checkoutId: c?.checkoutId ?? null, paymentId: c?.paymentId ?? null };
  }
  return { checkoutId: null, paymentId: null };
}

// ------------------------------------------------------------------ sandbox provider report

/**
 * Sandbox only: the simulated provider's report for a Dubai day, built from the sandbox
 * provider's own tables (sessions, refund and payout operations) and the chargeback notices it
 * sent. The sandbox charges no fees.
 */
export async function sandboxSettlementLines(
  prisma: PrismaClient,
  reportDate: Date,
): Promise<SettlementLineInput[]> {
  const { start, end } = dubaiDayWindow(reportDate);
  const window = { gte: start, lt: end };
  const [sessions, ops, events] = await Promise.all([
    prisma.mockPspSession.findMany({ where: { state: 'CAPTURED', updatedAt: window } }),
    prisma.mockPspOperation.findMany({ where: { state: 'SUCCEEDED', updatedAt: window } }),
    prisma.paymentEvent.findMany({
      where: {
        provider: 'sandbox',
        signatureValid: true,
        type: { in: ['chargeback.opened', 'chargeback.won'] },
        receivedAt: window,
      },
    }),
  ]);
  const out: SettlementLineInput[] = [];
  let n = 1;
  for (const s of sessions)
    out.push({
      lineNo: ++n,
      type: 'PAYMENT',
      providerRef: s.id,
      amountFils: s.amountFils,
      feeFils: 0n,
      occurredAt: s.updatedAt,
    });
  for (const o of ops)
    out.push({
      lineNo: ++n,
      type: o.kind === 'REFUND' ? 'REFUND' : 'PAYOUT',
      providerRef: o.id,
      amountFils: o.amountFils,
      feeFils: 0n,
      occurredAt: o.updatedAt,
    });
  const seen = new Set<string>();
  for (const e of events) {
    const data = ((e.payload as { data?: { chargeback_id?: string } }).data ?? {}) as {
      chargeback_id?: string;
    };
    if (!data.chargeback_id || e.amountFils === null) continue;
    const type = e.type === 'chargeback.opened' ? 'CHARGEBACK' : 'CHARGEBACK_REVERSAL';
    const key = `${type}:${data.chargeback_id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      lineNo: ++n,
      type,
      providerRef: data.chargeback_id,
      amountFils: e.amountFils,
      feeFils: 0n,
      occurredAt: e.receivedAt,
    });
  }
  return out;
}

/**
 * Daily reconciliation task (sandbox mode): imports the sandbox provider's report for yesterday
 * (Dubai) once. Idempotent: a day already imported is skipped.
 */
export async function runDailyReconciliation(
  prisma: PrismaClient,
  opts: { now?: Date; provider?: string } = {},
): Promise<{ report_date: string; imported: boolean; differences: number; cases_opened: number }> {
  const now = opts.now ?? new Date();
  const provider = opts.provider ?? 'sandbox';
  const reportDate = previousDubaiDate(now);
  const iso = reportDate.toISOString().slice(0, 10);
  const existing = await prisma.settlementReport.findUnique({
    where: { provider_reportDate: { provider, reportDate } },
  });
  if (existing) return { report_date: iso, imported: false, differences: 0, cases_opened: 0 };
  const lines = await sandboxSettlementLines(prisma, reportDate);
  const r = await importSettlementReport(prisma, {
    provider,
    reportDate,
    source: 'SANDBOX',
    lines,
    now,
  });
  if (!r.ok) return { report_date: iso, imported: false, differences: 0, cases_opened: 0 };
  return {
    report_date: iso,
    imported: true,
    differences: r.differences,
    cases_opened: r.casesOpened,
  };
}
