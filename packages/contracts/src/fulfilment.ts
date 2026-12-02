/**
 * Phase 5 contracts: fulfilment (shipment, delivery, receipt), disputes, sandbox refunds and
 * payouts with dual control, reviews and seller finance (docs/02-buyer.md, docs/03-seller.md,
 * docs/04-admin.md, docs/08-finance.md, docs/09-workflows.md). Money is integer fils as a digit
 * string; timestamps are UTC ISO; dates are YYYY-MM-DD.
 */
import { z } from 'zod';
import { filsString } from './catalog';
import { isoDateTime, uuid } from './common';

export const SETTLEMENT_STATES = [
  'NOT_ELIGIBLE',
  'ELIGIBLE',
  'HELD',
  'IN_PAYOUT',
  'PAID_OUT',
] as const;
export const SHIPMENT_STATES = ['DISPATCHED', 'DELIVERED'] as const;
/** P1-05: production stages a supplier reports on made-to-order (or any undispatched) orders. */
export const PRODUCTION_STAGES = [
  'PRODUCTION_SCHEDULED',
  'MATERIALS',
  'PRODUCTION_STARTED',
  'IN_PRODUCTION',
  'QUALITY_CHECK',
  'PRODUCTION_COMPLETED',
  'PACKING',
  'READY_TO_SHIP',
  'DELAYED',
] as const;
/** P1-04: at most this many shipments per order. */
export const MAX_SHIPMENTS_PER_ORDER = 20;
export const DISPUTE_STATES = [
  'OPEN',
  'UNDER_REVIEW',
  'AWAITING_EVIDENCE',
  'RESOLUTION_PROPOSED',
  'RESOLVING',
  'CLOSED',
] as const;
export const DISPUTE_TYPES = [
  'NOT_RECEIVED',
  'DAMAGED',
  'WRONG_ITEMS',
  'QUANTITY_SHORT',
  'QUALITY',
  'OTHER',
] as const;
export const DISPUTE_PROPOSALS = ['NO_ACTION', 'REFUND'] as const;
export const REFUND_STATES = [
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'SUBMITTED',
  'SUCCEEDED',
  'FAILED',
] as const;
export const PAYOUT_STATES = [
  'PROPOSED',
  'REQUESTED',
  'APPROVED',
  'REJECTED',
  'PENDING',
  'PAID',
  'FAILED',
] as const;
export const REVIEW_STATES = ['PUBLISHED', 'HIDDEN'] as const;
export type SettlementState = (typeof SETTLEMENT_STATES)[number];
export type DisputeState = (typeof DISPUTE_STATES)[number];

/** Provisional limits (P5-x decisions pending founder); enforced server-side. */
export const FULFILMENT_LIMITS = {
  /**
   * Default days after verified delivery during which a dispute can be opened (founder decision
   * 28 Nov 2026). The API uses DISPUTE_WINDOW_DAYS; each order stores its own window end.
   */
  disputeWindowDays: 14,
  maxDisputeMessages: 200,
  reviewCommentMax: 1000,
} as const;

const text = (max: number) => z.string().trim().min(1, 'required').max(max, 'max');
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, 'max')
    .optional()
    .transform((v) => (v ? v : undefined));
const positiveFils = z
  .string()
  .regex(/^[1-9]\d{0,14}$/, 'invalid')
  .describe('Positive integer fils (1 AED = 100 fils)');

// ------------------------------------------------------------------ seller fulfilment

/** Multipart (optional `file`: proof of dispatch) or JSON. Carrier is optional for collection. */
const shipmentItems = z
  .array(
    z.object({
      order_line_id: uuid,
      quantity: z.coerce.number().int('invalid').positive('invalid'),
    }),
  )
  .min(1, 'required')
  .max(200, 'max');
export const shipmentDispatchRequest = z.object({
  /**
   * P1-04: lines and quantities in this shipment (multipart sends it as a JSON string). Omitted:
   * everything not yet shipped.
   */
  items: z
    .preprocess((v) => {
      if (typeof v !== 'string') return v;
      try {
        return JSON.parse(v) as unknown;
      } catch {
        return 'invalid';
      }
    }, shipmentItems)
    .optional(),
  carrier: optionalText(80),
  tracking_code: optionalText(80),
  expected_delivery_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'invalid')
    .optional(),
});
/** Multipart form field next to the optional `file` (proof of delivery, PDF/PNG/JPEG). */
/** C-07: supplier cancels an unfulfilled order; a full refund is requested for finance approval. */
export const sellerCancelRequest = z.object({ reason: text(1000) });
/** FD-09: buyer asks to cancel a paid order before dispatch. */
export const buyerCancelRequest = z.object({ reason: text(1000) });
/** FD-09: supplier decision on a buyer cancellation of custom goods; a decline needs a reason. */
export const buyerCancelDecisionRequest = z
  .object({ accept: z.boolean(), reason: optionalText(1000) })
  .refine((v) => v.accept || !!v.reason, { path: ['reason'], message: 'required' });
export const BUYER_CANCEL_STATES = [
  'SUPPLIER_REVIEW',
  'REFUND_REVIEW',
  'DECLINED',
  'REFUNDED',
] as const;
export const shipmentDeliverRequest = z.object({
  note: optionalText(500),
  /** P1-04: which shipment arrived; may be omitted when only one is on its way. */
  shipment_id: uuid.optional(),
});
/** P1-05: multipart fields next to the optional `file` (a photo, PNG or JPEG). */
export const progressCreateRequest = z.object({
  stage: z.enum(PRODUCTION_STAGES),
  note: optionalText(1000),
  expected_ready_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'invalid')
    .optional(),
});
export const progressView = z.object({
  id: uuid,
  stage: z.enum(PRODUCTION_STAGES),
  note: z.string().nullable(),
  expected_ready_date: z.string().nullable(),
  has_photo: z.boolean(),
  created_at: isoDateTime,
});

export const shipmentView = z.object({
  id: uuid,
  /** P1-04: 1 for the first shipment of the order, 2 for the second, and so on. */
  position: z.number().int(),
  state: z.enum(SHIPMENT_STATES),
  carrier: z.string(),
  tracking_code: z.string().nullable(),
  expected_delivery_date: z.string().nullable(),
  dispatched_at: isoDateTime,
  delivered_at: isoDateTime.nullable(),
  delivery_note: z.string().nullable(),
  has_proof: z.boolean(),
  /** C-10: the supplier attached a proof of dispatch (waybill or handover note). */
  has_dispatch_proof: z.boolean(),
  proof_rejected: z.boolean(),
  items: z.array(z.object({ order_line_id: uuid, quantity: z.number().int() })),
});

// ------------------------------------------------------------------ disputes

export const disputeOpenRequest = z.object({
  type: z.enum(DISPUTE_TYPES),
  reason: text(2000),
  /** FD-03: buyer contests the supplier's proof of delivery (only when it verified delivery). */
  contest_proof: z.boolean().default(false),
  /** P1-04: the shipment concerned, when the order was shipped in parts. */
  shipment_id: uuid.optional(),
});
export const PROOF_DECISIONS = ['UPHELD', 'REJECTED'] as const;
export const adminProofReviewRequest = z.object({
  decision: z.enum(PROOF_DECISIONS),
  reason: text(2000),
});
/** Multipart form field next to the optional `file` (evidence). */
export const disputeMessageRequest = z.object({ body: text(2000) });
export const adminDisputeEvidenceRequest = z.object({ message: text(2000) });
export const adminDisputeProposeRequest = z
  .object({
    proposal: z.enum(DISPUTE_PROPOSALS),
    amount_fils: positiveFils.optional(),
    note: text(2000),
  })
  .refine((v) => (v.proposal === 'REFUND') === (v.amount_fils !== undefined), {
    path: ['amount_fils'],
    message: 'required',
  });
export const adminDisputeCloseRequest = z.object({ resolution: text(2000) });
export const disputeListQuery = z.object({
  state: z.enum(DISPUTE_STATES).optional(),
  mine: z.enum(['true', 'false']).optional(),
  cursor: z.string().max(200).optional(),
});

export const disputeMessage = z.object({
  id: uuid,
  author_side: z.enum(['BUYER', 'SELLER', 'ADMIN', 'SYSTEM']),
  author_name: z.string(),
  body: z.string(),
  file: z.object({ id: uuid, name: z.string() }).nullable(),
  created_at: isoDateTime,
});
/** P2-10: return shipments inside a dispute (no money moves; refunds stay with the proposal). */
export const RETURN_STATES = ['REQUESTED', 'SHIPPED', 'RECEIVED', 'CANCELLED'] as const;
const returnItem = z.object({
  order_line_id: uuid,
  quantity: z.number().int('invalid').positive('invalid'),
});
export const adminReturnRequest = z.object({
  instructions: text(2000),
  /** Lines and quantities to send back (at most what was shipped). */
  items: z.array(returnItem).min(1, 'required').max(200, 'max'),
  /** Why the goods go back; defaults to the dispute's type. */
  reason: z.enum(DISPUTE_TYPES).optional(),
});
export const adminReturnCancelRequest = z.object({ reason: text(1000) });
export const returnShipRequest = z.object({
  carrier: text(80),
  tracking_code: optionalText(80),
});
export const returnReceiveRequest = z.object({ condition_note: text(1000) });
export const returnView = z.object({
  state: z.enum(RETURN_STATES),
  instructions: z.string(),
  reason: z.enum(DISPUTE_TYPES).nullable(),
  items: z.array(returnItem.extend({ title: z.string() })),
  carrier: z.string().nullable(),
  tracking_code: z.string().nullable(),
  shipped_at: isoDateTime.nullable(),
  received_at: isoDateTime.nullable(),
  condition_note: z.string().nullable(),
  cancelled_at: isoDateTime.nullable(),
  cancel_reason: z.string().nullable(),
  requested_at: isoDateTime,
});
export const disputeSummary = z.object({
  id: uuid,
  number: z.string(),
  order_id: uuid,
  order_number: z.string(),
  type: z.enum(DISPUTE_TYPES),
  state: z.enum(DISPUTE_STATES),
  opened_side: z.enum(['BUYER', 'SELLER']),
  buyer_company_name: z.string(),
  seller_company_name: z.string(),
  assigned_to_me: z.boolean(),
  assigned: z.boolean(),
  created_at: isoDateTime,
  updated_at: isoDateTime,
});
export const disputeDetail = disputeSummary.extend({
  reason: z.string(),
  order_total_fils: filsString,
  order_refunded_fils: filsString,
  proposal: z.enum(DISPUTE_PROPOSALS).nullable(),
  proposal_amount_fils: filsString.nullable(),
  proposal_note: z.string().nullable(),
  resolution: z.string().nullable(),
  closed_at: isoDateTime.nullable(),
  contests_proof: z.boolean(),
  /** P1-04: position of the shipment concerned, when the order was shipped in parts. */
  shipment_position: z.number().int().nullable(),
  proof_review: z
    .object({
      decision: z.enum(PROOF_DECISIONS),
      reason: z.string(),
      decided_at: isoDateTime,
    })
    .nullable(),
  can_review_proof: z.boolean(),
  /** P2-10: the return shipment, if support asked for the goods back. */
  return_shipment: returnView.nullable(),
  /** Made-to-order goods (a quote order): returns are normally for defects only (provisional). */
  custom_goods: z.boolean(),
  /** Lines and quantities shipped so far, i.e. what could be sent back. */
  returnable: z.array(returnItem.extend({ title: z.string() })),
  /** Admin (assigned): ask for the goods back / cancel that request. */
  can_request_return: z.boolean(),
  can_cancel_return: z.boolean(),
  /** Buyer: record the return carrier and tracking. Seller: confirm the goods came back. */
  can_ship_return: z.boolean(),
  can_receive_return: z.boolean(),
  messages: z.array(disputeMessage),
  refunds: z.array(
    z.object({
      id: uuid,
      number: z.string(),
      state: z.enum(REFUND_STATES),
      amount_fils: filsString,
    }),
  ),
  can_message: z.boolean(),
});

// ------------------------------------------------------------------ refunds and payouts (admin)

const nonNegativeFils = z
  .string()
  .regex(/^(0|[1-9]\d{0,14})$/, 'invalid')
  .describe('Non-negative integer fils');
/**
 * A refund may say which parts of the order it covers (merchandise, delivery, VAT). Commission is
 * reversed on the merchandise part only (C-06). Without a split the amount is spread pro rata.
 */
export const refundCreateRequest = z
  .object({
    order_id: uuid,
    amount_fils: positiveFils,
    reason: text(1000),
    dispute_id: uuid.optional(),
    merchandise_fils: nonNegativeFils.optional(),
    shipping_fils: nonNegativeFils.optional(),
    tax_fils: nonNegativeFils.optional(),
  })
  .superRefine((v, c) => {
    const parts = [v.merchandise_fils, v.shipping_fils, v.tax_fils];
    const given = parts.filter((p) => p !== undefined).length;
    if (given === 0) return;
    if (given !== 3) {
      for (const k of ['merchandise_fils', 'shipping_fils', 'tax_fils'] as const)
        if (v[k] === undefined) c.addIssue({ code: 'custom', path: [k], message: 'required' });
      return;
    }
    const sum = parts.reduce((s, p) => s + BigInt(p!), 0n);
    if (/^[1-9]\d{0,14}$/.test(v.amount_fils) && sum !== BigInt(v.amount_fils))
      c.addIssue({ code: 'custom', path: ['amount_fils'], message: 'split_mismatch' });
  });
export const financeDecisionRequest = z.object({ reason: text(1000) });
export const refundListQuery = z.object({
  state: z.enum(REFUND_STATES).optional(),
  cursor: z.string().max(200).optional(),
});
export const refundItem = z.object({
  id: uuid,
  number: z.string(),
  order_id: uuid,
  order_number: z.string(),
  dispute_id: uuid.nullable(),
  amount_fils: filsString,
  commission_fils: filsString,
  /** Null on refunds made before Phase 8 (they were split pro rata of the order total). */
  merchandise_fils: filsString.nullable(),
  shipping_fils: filsString.nullable(),
  tax_fils: filsString.nullable(),
  state: z.enum(REFUND_STATES),
  reason: z.string(),
  requested_by: z.string(),
  requested_by_me: z.boolean(),
  approved_by: z.string().nullable(),
  decision_reason: z.string().nullable(),
  provider_ref: z.string().nullable(),
  failure_code: z.string().nullable(),
  sandbox: z.boolean(),
  created_at: isoDateTime,
  completed_at: isoDateTime.nullable(),
});

export const payoutCreateRequest = z.object({ seller_workspace_id: uuid });
export const payoutListQuery = z.object({
  state: z.enum(PAYOUT_STATES).optional(),
  cursor: z.string().max(200).optional(),
});
export const payoutItem = z.object({
  id: uuid,
  number: z.string(),
  seller_workspace_id: uuid,
  seller_company_name: z.string(),
  amount_fils: filsString,
  /** Phase 9C: supplier recoveries deducted from this payout (amount_fils is after deduction). */
  recovered_fils: filsString,
  state: z.enum(PAYOUT_STATES),
  order_count: z.number().int(),
  requested_by: z.string().nullable(),
  requested_by_me: z.boolean(),
  /** Set when the weekly schedule proposed this payout; finance must confirm it (Q9). */
  proposed_at: isoDateTime.nullable(),
  approved_by: z.string().nullable(),
  decision_reason: z.string().nullable(),
  provider_ref: z.string().nullable(),
  failure_code: z.string().nullable(),
  sandbox: z.boolean(),
  /** Monday of the Dubai week whose payout run this payout belongs to (null before Phase 8). */
  week_start: z.string().nullable(),
  created_at: isoDateTime,
  paid_at: isoDateTime.nullable(),
});
export const payoutEligibleSeller = z.object({
  seller_workspace_id: uuid,
  seller_company_name: z.string(),
  order_count: z.number().int(),
  amount_fils: filsString,
});
export const sandboxOperationCompleteRequest = z.object({
  outcome: z.enum(['success', 'failure']),
});

// ------------------------------------------------------------------ reviews

export const reviewCreateRequest = z.object({
  rating: z.number().int('integer').min(1, 'min').max(5, 'max'),
  comment: optionalText(FULFILMENT_LIMITS.reviewCommentMax),
});
export const reviewHideRequest = z.object({ reason: text(500) });
export const reviewListQuery = z.object({
  state: z.enum(REVIEW_STATES).optional(),
  cursor: z.string().max(200).optional(),
});
export const reviewItem = z.object({
  id: uuid,
  rating: z.number().int(),
  comment: z.string().nullable(),
  /** Null on public storefront views: buyers are shown as "Verified buyer" (P5 decision). */
  buyer_company_name: z.string().nullable(),
  created_at: isoDateTime,
});
export const adminReviewItem = reviewItem.extend({
  order_id: uuid,
  order_number: z.string(),
  seller_company_name: z.string(),
  state: z.enum(REVIEW_STATES),
  hidden_reason: z.string().nullable(),
});
export const storefrontReviews = z.object({
  average: z.number().nullable(),
  count: z.number().int(),
  items: z.array(reviewItem),
});

// ------------------------------------------------------------------ order additions

export const orderActions = z.object({
  can_process: z.boolean(),
  can_dispatch: z.boolean(),
  can_deliver: z.boolean(),
  can_confirm_receipt: z.boolean(),
  can_dispute: z.boolean(),
  can_review: z.boolean(),
  /** Seller: cancel this paid, not yet dispatched order (C-07). */
  can_cancel: z.boolean(),
  /** Buyer: ask to cancel this paid, not yet dispatched order (FD-09). */
  can_request_cancel: z.boolean(),
  /** Seller: accept or decline a buyer cancellation of custom goods (FD-09). */
  can_decide_cancel: z.boolean(),
  /** Seller: post a production progress update (P1-05). */
  can_post_progress: z.boolean(),
});
export const buyerCancelView = z.object({
  state: z.enum(BUYER_CANCEL_STATES),
  requested_at: isoDateTime,
  reason: z.string(),
  /** Custom or made-to-order goods: the supplier reviews first. */
  custom: z.boolean(),
  decided_at: isoDateTime.nullable(),
  decision_reason: z.string().nullable(),
});
export const orderFulfilment = z.object({
  /** FD-09: the buyer's cancellation request, if any. */
  buyer_cancel: buyerCancelView.nullable(),
  /** The latest shipment (kept for older clients); every shipment is in `shipments`. */
  shipment: shipmentView.nullable(),
  /** P1-04: all shipments in dispatch order. */
  shipments: z.array(shipmentView),
  /** P1-04: quantities per order line not yet dispatched. */
  remaining: z.array(z.object({ order_line_id: uuid, quantity: z.number().int() })),
  /** P1-05: production progress updates, oldest first. */
  progress: z.array(progressView),
  /** Seller and admin only. */
  settlement_state: z.enum(SETTLEMENT_STATES).nullable(),
  refunded_fils: filsString,
  completed_at: isoDateTime.nullable(),
  /** Verified delivery (C-02): delivery with proof or buyer receipt, whichever came first. */
  delivery_verified_at: isoDateTime.nullable(),
  delivery_verification: z.enum(['PROOF_OF_DELIVERY', 'BUYER_CONFIRMED']).nullable(),
  /** Disputes can be opened until then; supplier payouts wait for it (C-01). */
  dispute_window_ends_at: isoDateTime.nullable(),
  dispute: z.object({ id: uuid, number: z.string(), state: z.enum(DISPUTE_STATES) }).nullable(),
  review: z
    .object({
      rating: z.number().int(),
      comment: z.string().nullable(),
      state: z.enum(REVIEW_STATES),
    })
    .nullable(),
  actions: orderActions,
});

// ------------------------------------------------------------------ seller finance

export const sellerFinanceSummary = z.object({
  sandbox: z.boolean(),
  gross_fils: filsString,
  commission_fils: filsString,
  refunded_fils: filsString,
  net_payable_fils: filsString,
  not_yet_eligible_fils: filsString,
  eligible_fils: filsString,
  held_fils: filsString,
  in_payout_fils: filsString,
  paid_out_fils: filsString,
  /** Phase 9C: supplier share of chargebacks that are open (held) or lost before payout. */
  chargeback_held_fils: filsString,
  chargeback_lost_fils: filsString,
  /** Phase 9C: still owed back to the platform after lost chargebacks on paid-out orders. */
  recovery_outstanding_fils: filsString,
  payouts: z.array(
    payoutItem.omit({ requested_by: true, requested_by_me: true, approved_by: true }),
  ),
});

export type ShipmentView = z.infer<typeof shipmentView>;
export type DisputeSummary = z.infer<typeof disputeSummary>;
export type DisputeDetail = z.infer<typeof disputeDetail>;
export type RefundItem = z.infer<typeof refundItem>;
export type PayoutItem = z.infer<typeof payoutItem>;
export type PayoutEligibleSeller = z.infer<typeof payoutEligibleSeller>;
export type ReviewItem = z.infer<typeof reviewItem>;
export type AdminReviewItem = z.infer<typeof adminReviewItem>;
export type StorefrontReviews = z.infer<typeof storefrontReviews>;
export type OrderFulfilment = z.infer<typeof orderFulfilment>;
export type SellerFinanceSummary = z.infer<typeof sellerFinanceSummary>;
