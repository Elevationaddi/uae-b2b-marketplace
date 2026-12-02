import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * Phase 9C (P1-07): monthly supplier statement, built only from ledger entries so that its
 * totals always tie to the ledger. A month is a calendar month in Asia/Dubai (UTC+4, no DST).
 *
 * Supplier-tagged accounts: `seller_payable` (credit = owed to the supplier) and
 * `supplier_recovery_receivable` (debit = owed by the supplier). Commission entries
 * (`platform_fee_revenue`) carry the order, which identifies the supplier.
 */

type Db = PrismaClient | Prisma.TransactionClient;

const DUBAI_OFFSET_MS = 4 * 3_600_000;
export const STATEMENT_MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function dubaiMonthWindow(month: string): { start: Date; end: Date } {
  const m = STATEMENT_MONTH.exec(month);
  if (!m) throw new Error(`bad month ${month}`);
  const y = Number(m[1]);
  const mo = Number(m[2]);
  return {
    start: new Date(Date.UTC(y, mo - 1, 1) - DUBAI_OFFSET_MS),
    end: new Date(Date.UTC(y, mo, 1) - DUBAI_OFFSET_MS),
  };
}

export function dubaiMonthOf(at: Date): string {
  return new Date(at.getTime() + DUBAI_OFFSET_MS).toISOString().slice(0, 7);
}

/** Statement line categories, one per kind of ledger movement that touches a supplier. */
export type StatementCategory =
  | 'SALE'
  | 'REFUND'
  | 'CHARGEBACK_LOST'
  | 'PAYOUT'
  | 'RECOVERY_EXTERNAL'
  | 'RECOVERY_WRITTEN_OFF'
  | 'OTHER';

export type StatementLine = {
  at: Date;
  category: StatementCategory;
  reference: string;
  orderNumber: string | null;
  /** Gross order value for a sale (supplier share plus commission); 0 otherwise. */
  grossFils: bigint;
  /** Commission charged (+) or reversed (-). */
  commissionFils: bigint;
  /** Movement of the amount owed to the supplier: credit (+) or debit (-). */
  payableFils: bigint;
  /** Movement of the amount the supplier owes back: raised (+) or settled (-). */
  recoveryFils: bigint;
};

export type SupplierStatement = {
  month: string;
  start: Date;
  end: Date;
  complete: boolean;
  openingPayableFils: bigint;
  closingPayableFils: bigint;
  openingRecoveryFils: bigint;
  closingRecoveryFils: bigint;
  grossSalesFils: bigint;
  commissionFils: bigint;
  commissionReversedFils: bigint;
  netSalesFils: bigint;
  refundsFils: bigint;
  chargebacksFils: bigint;
  payoutsFils: bigint;
  recoveryDeductedFils: bigint;
  recoveriesRaisedFils: bigint;
  recoveriesSettledOutsideFils: bigint;
  recoveriesWrittenOffFils: bigint;
  otherPayableFils: bigint;
  /** Opening + movements = closing for both balances, each recomputed from the ledger. */
  reconciles: boolean;
  lines: StatementLine[];
};

type Row = {
  journal_id: string;
  kind: string;
  created_at: Date;
  memo: string | null;
  account: string;
  debit_fils: bigint;
  credit_fils: bigint;
  order_number: string | null;
};

const CATEGORY: Record<string, StatementCategory> = {
  capture: 'SALE',
  refund: 'REFUND',
  chargeback_lost: 'CHARGEBACK_LOST',
  payout: 'PAYOUT',
  recovery_external: 'RECOVERY_EXTERNAL',
  recovery_written_off: 'RECOVERY_WRITTEN_OFF',
};

async function balances(db: Db, ws: string, before: Date) {
  const rows = await db.$queryRaw<
    { account: string; debit: bigint | null; credit: bigint | null }[]
  >`
    SELECT e.account, SUM(e.debit_fils)::bigint AS debit, SUM(e.credit_fils)::bigint AS credit
    FROM ledger_entries e JOIN ledger_journals j ON j.id = e.journal_id
    WHERE e.seller_workspace_id = ${ws}::uuid
      AND e.account IN ('seller_payable', 'supplier_recovery_receivable')
      AND j.created_at < ${before}
    GROUP BY e.account`;
  const get = (a: string) => rows.find((r) => r.account === a);
  const p = get('seller_payable');
  const r = get('supplier_recovery_receivable');
  return {
    payable: (p?.credit ?? 0n) - (p?.debit ?? 0n),
    recovery: (r?.debit ?? 0n) - (r?.credit ?? 0n),
  };
}

export async function buildSupplierStatement(
  db: Db,
  sellerWorkspaceId: string,
  month: string,
  now = new Date(),
): Promise<SupplierStatement> {
  const { start, end } = dubaiMonthWindow(month);
  const opening = await balances(db, sellerWorkspaceId, start);
  const closing = await balances(db, sellerWorkspaceId, end);
  const rows = await db.$queryRaw<Row[]>`
    SELECT j.id AS journal_id, j.kind, j.created_at, j.memo, e.account,
           e.debit_fils, e.credit_fils, o.number AS order_number
    FROM ledger_entries e
    JOIN ledger_journals j ON j.id = e.journal_id
    LEFT JOIN orders o ON o.id = e.order_id
    WHERE j.created_at >= ${start} AND j.created_at < ${end}
      AND (
        (e.seller_workspace_id = ${sellerWorkspaceId}::uuid
          AND e.account IN ('seller_payable', 'supplier_recovery_receivable'))
        OR (e.account = 'platform_fee_revenue' AND o.seller_workspace_id = ${sellerWorkspaceId}::uuid)
      )
    ORDER BY j.created_at, j.id, o.number NULLS FIRST, e.account`;

  // One line per journal and order (a capture or payout can cover several orders).
  const lines = new Map<string, StatementLine>();
  for (const r of rows) {
    const key = `${r.journal_id}:${r.order_number ?? ''}`;
    let l = lines.get(key);
    if (!l) {
      l = {
        at: r.created_at,
        category: CATEGORY[r.kind] ?? 'OTHER',
        reference: r.memo ?? r.kind,
        orderNumber: r.order_number,
        grossFils: 0n,
        commissionFils: 0n,
        payableFils: 0n,
        recoveryFils: 0n,
      };
      lines.set(key, l);
    }
    if (r.account === 'seller_payable') l.payableFils += r.credit_fils - r.debit_fils;
    else if (r.account === 'supplier_recovery_receivable')
      l.recoveryFils += r.debit_fils - r.credit_fils;
    else l.commissionFils += r.credit_fils - r.debit_fils;
  }
  const s: SupplierStatement = {
    month,
    start,
    end,
    complete: end <= now,
    openingPayableFils: opening.payable,
    closingPayableFils: closing.payable,
    openingRecoveryFils: opening.recovery,
    closingRecoveryFils: closing.recovery,
    grossSalesFils: 0n,
    commissionFils: 0n,
    commissionReversedFils: 0n,
    netSalesFils: 0n,
    refundsFils: 0n,
    chargebacksFils: 0n,
    payoutsFils: 0n,
    recoveryDeductedFils: 0n,
    recoveriesRaisedFils: 0n,
    recoveriesSettledOutsideFils: 0n,
    recoveriesWrittenOffFils: 0n,
    otherPayableFils: 0n,
    reconciles: false,
    lines: [...lines.values()],
  };
  for (const l of s.lines) {
    if (l.commissionFils > 0n) s.commissionFils += l.commissionFils;
    else s.commissionReversedFils -= l.commissionFils;
    switch (l.category) {
      case 'SALE':
        l.grossFils = l.payableFils + l.commissionFils;
        s.grossSalesFils += l.grossFils;
        s.netSalesFils += l.payableFils;
        break;
      case 'REFUND':
        s.refundsFils -= l.payableFils;
        break;
      case 'CHARGEBACK_LOST':
        s.chargebacksFils -= l.payableFils;
        s.recoveriesRaisedFils += l.recoveryFils;
        break;
      case 'PAYOUT':
        s.payoutsFils -= l.payableFils;
        s.recoveryDeductedFils -= l.recoveryFils;
        break;
      case 'RECOVERY_EXTERNAL':
        s.recoveriesSettledOutsideFils -= l.recoveryFils;
        break;
      case 'RECOVERY_WRITTEN_OFF':
        s.recoveriesWrittenOffFils -= l.recoveryFils;
        break;
      default:
        s.otherPayableFils += l.payableFils;
    }
  }
  s.reconciles =
    s.openingPayableFils +
      s.netSalesFils -
      s.refundsFils -
      s.chargebacksFils -
      s.payoutsFils +
      s.otherPayableFils ===
      s.closingPayableFils &&
    s.openingRecoveryFils +
      s.recoveriesRaisedFils -
      s.recoveryDeductedFils -
      s.recoveriesSettledOutsideFils -
      s.recoveriesWrittenOffFils ===
      s.closingRecoveryFils;
  return s;
}

/** Months (Dubai) in which the supplier has ledger movements, newest first. */
export async function supplierStatementMonths(db: Db, sellerWorkspaceId: string) {
  const rows = await db.$queryRaw<{ month: string }[]>`
    SELECT DISTINCT to_char(j.created_at AT TIME ZONE 'Asia/Dubai', 'YYYY-MM') AS month
    FROM ledger_entries e JOIN ledger_journals j ON j.id = e.journal_id
    WHERE e.seller_workspace_id = ${sellerWorkspaceId}::uuid
    ORDER BY month DESC
    LIMIT 120`;
  return rows.map((r) => r.month);
}
