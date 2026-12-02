import { z } from 'zod';
import { filsString } from './catalog';
import { isoDateTime, uuid } from './common';

/** Phase 9C: provider settlement reports and daily reconciliation (sandbox until a provider). */

export const SETTLEMENT_LINE_TYPES = [
  'PAYMENT',
  'REFUND',
  'PAYOUT',
  'CHARGEBACK',
  'CHARGEBACK_REVERSAL',
  'FEE',
] as const;
export const SETTLEMENT_LINE_STATUSES = [
  'MATCHED',
  'AMOUNT_DIFFERS',
  'UNKNOWN_REFERENCE',
  'NOT_CONFIRMED',
  'MISSING_FROM_REPORT',
  'REPORTED_LATER',
  'FEE',
] as const;

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'format');

export const settlementReportListQuery = z.object({ cursor: z.string().max(200).optional() });

export const settlementReportItem = z.object({
  id: uuid,
  provider: z.string(),
  report_date: z.string(),
  source: z.enum(['SANDBOX', 'UPLOAD']),
  file_name: z.string().nullable(),
  imported_by: z.string().nullable(),
  line_count: z.number().int(),
  matched_count: z.number().int(),
  difference_count: z.number().int(),
  cases_opened: z.number().int(),
  gross_in_fils: filsString,
  gross_out_fils: filsString,
  fees_fils: filsString,
  created_at: isoDateTime,
});

export const settlementReportLine = z.object({
  line_no: z.number().int().nullable(),
  type: z.enum(SETTLEMENT_LINE_TYPES),
  provider_ref: z.string(),
  amount_fils: filsString,
  fee_fils: filsString,
  platform_fils: filsString.nullable(),
  occurred_at: isoDateTime.nullable(),
  status: z.enum(SETTLEMENT_LINE_STATUSES),
  resource_type: z.string().nullable(),
  resource_id: uuid.nullable(),
  case_id: uuid.nullable(),
});

export const settlementReportDetail = settlementReportItem.extend({
  lines: z.array(settlementReportLine),
});

/** Multipart fields sent with the CSV file (`file`). */
export const settlementReportUploadFields = z.object({
  provider: z
    .string()
    .regex(/^[a-z0-9_-]{2,40}$/, 'format')
    .default('sandbox'),
  report_date: isoDate,
  /** "true": validate only and return the row errors; nothing is stored. */
  dry_run: z.enum(['true', 'false']).default('false'),
});

export const settlementReportValidation = z.object({
  valid: z.boolean(),
  rows: z.number().int(),
  errors: z.array(
    z.object({
      row: z.number().int(),
      field: z.string(),
      problem: z.string(),
    }),
  ),
});

/** Sandbox only: build and import the sandbox provider's report for a past Dubai date. */
export const sandboxSettlementRunRequest = z.object({ report_date: isoDate });

export type SettlementReportItem = z.infer<typeof settlementReportItem>;
export type SettlementReportDetail = z.infer<typeof settlementReportDetail>;
export type SettlementReportValidation = z.infer<typeof settlementReportValidation>;
