import { z } from 'zod';
import { filsString } from './catalog';
import { isoDateTime, uuid } from './common';

/**
 * Phase 9C (P0-06): card chargebacks reported by the payment provider and what suppliers owe back
 * after a lost chargeback on an order already paid out. Sandbox only until a provider is connected.
 */

export const CHARGEBACK_STATES = ['OPEN', 'WON', 'LOST'] as const;
export const SUPPLIER_RECOVERY_STATES = [
  'OPEN',
  'RECOVERED',
  'RECOVERED_EXTERNALLY',
  'WRITTEN_OFF',
] as const;

const text = (min: number, max: number) =>
  z
    .string()
    .trim()
    .min(min, min > 1 ? 'min' : 'required')
    .max(max, 'max');

export const chargebackListQuery = z.object({
  state: z.enum(CHARGEBACK_STATES).optional(),
  cursor: z.string().max(200).optional(),
});

export const chargebackAllocationView = z.object({
  order_id: uuid,
  order_number: z.string(),
  seller_workspace_id: uuid,
  seller_company_name: z.string(),
  amount_fils: filsString,
  /** Supplier's share (P9-6: the supplier bears it if the chargeback is lost). */
  seller_fils: filsString,
  /** Platform commission share (P9-6: the platform bears it if the chargeback is lost). */
  commission_fils: filsString,
});

export const chargebackItem = z.object({
  id: uuid,
  number: z.string(),
  payment_id: uuid,
  checkout_id: uuid,
  amount_fils: filsString,
  currency: z.string(),
  reason_code: z.string(),
  state: z.enum(CHARGEBACK_STATES),
  opened_at: isoDateTime,
  decided_at: isoDateTime.nullable(),
  evidence_note: z.string().nullable(),
  evidence_by: z.string().nullable(),
  evidence_at: isoDateTime.nullable(),
  sandbox: z.boolean(),
  allocations: z.array(chargebackAllocationView),
});

export const chargebackEvidenceRequest = z.object({ note: text(5, 2000) });

export const supplierRecoveryItem = z.object({
  id: uuid,
  number: z.string(),
  seller_workspace_id: uuid,
  seller_company_name: z.string(),
  chargeback_number: z.string(),
  order_id: uuid,
  order_number: z.string(),
  amount_fils: filsString,
  /** Already deducted by paid payouts. */
  recovered_fils: filsString,
  /** Deducted by payouts still in progress (not yet paid). */
  pending_fils: filsString,
  outstanding_fils: filsString,
  state: z.enum(SUPPLIER_RECOVERY_STATES),
  resolution: z.string().nullable(),
  created_at: isoDateTime,
  resolved_at: isoDateTime.nullable(),
});

export const supplierRecoveryListQuery = z.object({
  state: z.enum(SUPPLIER_RECOVERY_STATES).optional(),
  cursor: z.string().max(200).optional(),
});

export const supplierRecoveryResolveRequest = z.object({
  outcome: z.enum(['RECOVERED_EXTERNALLY', 'WRITTEN_OFF']),
  reason: text(5, 1000),
  totp_code: z.string().regex(/^\d{6}$/, 'code'),
});

/** Sandbox only: the simulated card network opens a chargeback on an order's captured payment. */
export const sandboxChargebackOpenRequest = z.object({
  order_id: uuid,
  amount_fils: filsString,
  reason_code: z
    .string()
    .regex(/^[a-z0-9_]{2,40}$/, 'format')
    .default('fraudulent'),
});
export const sandboxChargebackDecideRequest = z.object({ outcome: z.enum(['won', 'lost']) });
export const sandboxChargebackOpenResponse = z.object({ provider_ref: z.string() });

/** What a supplier sees: chargebacks on its orders (its share only) and recoveries it owes. */
export const sellerChargebackItem = z.object({
  number: z.string(),
  order_id: uuid,
  order_number: z.string(),
  amount_fils: filsString,
  seller_fils: filsString,
  state: z.enum(CHARGEBACK_STATES),
  reason_code: z.string(),
  opened_at: isoDateTime,
  decided_at: isoDateTime.nullable(),
});
export const sellerChargebacksResponse = z.object({
  sandbox: z.boolean(),
  chargebacks: z.array(sellerChargebackItem),
  recoveries: z.array(
    supplierRecoveryItem.omit({ seller_workspace_id: true, seller_company_name: true }),
  ),
});

/** Finance overview of chargebacks; `sandbox_tools` is true only in PAYMENT_MODE=mock. */
export const chargebackSummary = z.object({
  sandbox: z.boolean(),
  sandbox_tools: z.boolean(),
  open_count: z.number().int(),
  open_fils: filsString,
  lost_fils: filsString,
  recoveries_open: z.number().int(),
  recoveries_outstanding_fils: filsString,
});

export type ChargebackSummary = z.infer<typeof chargebackSummary>;
export type ChargebackItem = z.infer<typeof chargebackItem>;
export type SupplierRecoveryItem = z.infer<typeof supplierRecoveryItem>;
export type SellerChargebacksResponse = z.infer<typeof sellerChargebacksResponse>;
