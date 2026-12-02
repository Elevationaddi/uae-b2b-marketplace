import { z } from 'zod';
import { filsString } from './catalog';
import { isoDateTime } from './common';

/** Phase 9C (P1-07): monthly supplier statement built from the ledger (Asia/Dubai months). */

/** Signed integer fils: a ledger movement can be a credit (+) or a debit (-). */
export const signedFils = z.string().regex(/^-?\d{1,15}$/, 'money');

export const statementMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'format');

export const STATEMENT_CATEGORIES = [
  'SALE',
  'REFUND',
  'CHARGEBACK_LOST',
  'PAYOUT',
  'RECOVERY_EXTERNAL',
  'RECOVERY_WRITTEN_OFF',
  'OTHER',
] as const;

export const supplierStatementLine = z.object({
  at: isoDateTime,
  category: z.enum(STATEMENT_CATEGORIES),
  reference: z.string(),
  order_number: z.string().nullable(),
  gross_fils: filsString,
  commission_fils: signedFils,
  payable_fils: signedFils,
  recovery_fils: signedFils,
});

export const supplierStatement = z.object({
  month: z.string(),
  period_start: isoDateTime,
  period_end: isoDateTime,
  complete: z.boolean(),
  sandbox: z.boolean(),
  company_name: z.string(),
  opening_payable_fils: signedFils,
  gross_sales_fils: filsString,
  commission_fils: filsString,
  commission_reversed_fils: filsString,
  /** Always null until a tax adviser approves the treatment of VAT on commission. */
  commission_vat_fils: filsString.nullable(),
  net_sales_fils: filsString,
  refunds_fils: filsString,
  chargebacks_fils: filsString,
  payouts_fils: filsString,
  other_fils: signedFils,
  closing_payable_fils: signedFils,
  opening_recovery_fils: filsString,
  recoveries_raised_fils: filsString,
  recovery_deducted_fils: filsString,
  recoveries_settled_outside_fils: filsString,
  recoveries_written_off_fils: filsString,
  closing_recovery_fils: filsString,
  reconciles: z.boolean(),
  lines: z.array(supplierStatementLine),
});

export const supplierStatementMonths = z.object({ months: z.array(z.string()) });

export type SupplierStatementResponse = z.infer<typeof supplierStatement>;
export type SupplierStatementLineItem = z.infer<typeof supplierStatementLine>;
