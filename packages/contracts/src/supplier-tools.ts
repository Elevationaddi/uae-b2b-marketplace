import { z } from 'zod';
import { isoDate, isoDateTime, uuid } from './common';

/** Founder Phase 9 section 6: bulk stock and price updates (CSV or XLSX, first sheet). */
export const bulkUpdateFields = z.object({
  dry_run: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

export const bulkUpdateChange = z.object({
  row: z.number().int(),
  sku_id: uuid,
  sku_code: z.string(),
  product_title: z.string(),
  on_hand: z.object({ from: z.number().int(), to: z.number().int() }).nullable(),
  pricing: z
    .object({
      from: z.string(),
      to: z.string(),
      moq: z.object({ from: z.number().int(), to: z.number().int() }),
      order_increment: z.object({ from: z.number().int(), to: z.number().int() }),
    })
    .nullable(),
});

export const bulkUpdateResult = z.object({
  dry_run: z.boolean(),
  valid: z.boolean(),
  rows: z.number().int(),
  errors: z.array(z.object({ row: z.number().int(), field: z.string(), problem: z.string() })),
  changes: z.array(bulkUpdateChange),
  unchanged: z.number().int(),
  applied: z.boolean(),
});
export type BulkUpdateResult = z.infer<typeof bulkUpdateResult>;

/** P1-08: supplier sales analytics for a period of Dubai calendar days (at most 366). */
export const salesAnalyticsQuery = z
  .object({ from: isoDate.optional(), to: isoDate.optional() })
  .strict();

const filsString = z.string().regex(/^-?\d+$/);

export const salesAnalytics = z.object({
  from: isoDate,
  to: isoDate,
  generated_at: isoDateTime,
  orders: z.object({
    paid: z.number().int(),
    cancelled: z.number().int(),
    completed: z.number().int(),
    in_progress: z.number().int(),
  }),
  sales: z.object({
    merchandise_fils: filsString,
    delivery_fils: filsString,
    tax_fils: filsString,
    total_fils: filsString,
    refunded_fils: filsString,
    average_order_fils: filsString,
    /** Only for roles with seller.finance. */
    commission_fils: filsString.nullable(),
    payable_fils: filsString.nullable(),
  }),
  buyers: z.object({ distinct: z.number().int(), repeat: z.number().int(), new: z.number().int() }),
  quotes: z.object({
    submitted: z.number().int(),
    accepted: z.number().int(),
    declined: z.number().int(),
    expired: z.number().int(),
    /** Accepted share of decided quotes, in basis points; null when none were decided. */
    win_rate_bps: z.number().int().nullable(),
  }),
  daily: z.array(
    z.object({ date: isoDate, orders: z.number().int(), merchandise_fils: filsString }),
  ),
  top_products: z.array(
    z.object({
      product_id: uuid.nullable(),
      title: z.string(),
      quantity: z.number().int(),
      merchandise_fils: filsString,
      orders: z.number().int(),
    }),
  ),
});
export type SalesAnalytics = z.infer<typeof salesAnalytics>;
