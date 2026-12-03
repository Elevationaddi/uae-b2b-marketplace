/**
 * Phase 3 contracts: RFQs, versioned quotes and award, conversations and notifications
 * (docs/02-buyer.md, docs/03-seller.md, docs/07-api.md, docs/09-workflows.md).
 * JSON keys are snake_case; money is integer fils as a digit string; timestamps are UTC ISO.
 */
import { z } from 'zod';
import { filsString, QUANTITY_UNITS } from './catalog';
import { emirate, isoDate, isoDateTime, uuid } from './common';
import { MAX_QUANTITY, MAX_UNIT_PRICE_FILS } from './money';

export const RFQ_STATES = ['DRAFT', 'OPEN', 'AWARDED', 'CANCELLED', 'EXPIRED'] as const;
export const RFQ_VISIBILITIES = ['POOL', 'INVITE'] as const;
/** FD-13 B: a sample request is an RFQ type; suppliers answer free, paid or unavailable. */
export const RFQ_KINDS = ['STANDARD', 'SAMPLE'] as const;
export const SAMPLE_TERMS = ['FREE', 'PAID', 'UNAVAILABLE'] as const;
export const QUOTE_STATES = [
  'DRAFT',
  'SUBMITTED',
  'ACCEPTED',
  'DECLINED',
  'WITHDRAWN',
  'EXPIRED',
] as const;
export const QUOTE_VERSION_STATES = [
  'DRAFT',
  'SUBMITTED',
  'SUPERSEDED',
  'ACCEPTED',
  'DECLINED',
  'WITHDRAWN',
  'EXPIRED',
] as const;
export const TAX_CODES = ['STANDARD', 'ZERO_RATED', 'EXEMPT'] as const;
export type RfqState = (typeof RFQ_STATES)[number];
export type QuoteState = (typeof QUOTE_STATES)[number];
export type TaxCodeValue = (typeof TAX_CODES)[number];

/** Provisional development limits (Phase 3 decision 2 is open); enforced server-side. */
export const RFQ_LIMITS = {
  maxDeadlineDays: 90,
  minDeadlineMinutes: 60,
  maxInvites: 20,
  maxFiles: 5,
  maxQuoteFiles: 5,
  maxQuoteValidityDays: 90,
  maxOpenPerWorkspace: 50,
} as const;

const boolean_ = () => z.boolean();
const text = (max: number) => z.string().trim().min(1, 'required').max(max, 'max');
const optionalText = (max: number) => z.string().trim().max(max, 'max').optional();
const quantity = z.number().int('integer').min(1, 'min').max(MAX_QUANTITY, 'max');
const money = filsString.refine((v) => !/^\d+$/.test(v) || BigInt(v) <= MAX_UNIT_PRICE_FILS, 'max');

export const rfqVisibility = z.enum(RFQ_VISIBILITIES);
export const taxCode = z.enum(TAX_CODES);
const unit = z.enum(QUANTITY_UNITS);

export const rfqCreateRequest = z.object({
  title: text(160),
  category_id: uuid,
  specs: text(5000),
  quantity,
  unit: unit.default('PIECE'),
  target_date: isoDate,
  emirate,
  budget_fils: money.nullable().optional(),
  deadline: isoDateTime,
  visibility: rfqVisibility.default('POOL'),
  kind: z.enum(RFQ_KINDS).default('STANDARD'),
  invitee_storefront_ids: z.array(uuid).max(RFQ_LIMITS.maxInvites, 'max').default([]),
});
// partial() keeps zod defaults, so fields with a default are re-declared without one: a PATCH
// that leaves them out must not reset them.
export const rfqUpdateRequest = rfqCreateRequest.partial().extend({
  expected_version: z.number().int().positive(),
  visibility: rfqVisibility.optional(),
  kind: z.enum(RFQ_KINDS).optional(),
  invitee_storefront_ids: z.array(uuid).max(RFQ_LIMITS.maxInvites, 'max').optional(),
});
export const rfqCancelRequest = z.object({
  expected_version: z.number().int().positive(),
  reason: z.string().trim().max(1000).optional(),
});
export const rfqListQuery = z.object({
  state: z.enum(RFQ_STATES).optional(),
  cursor: z.string().max(200).optional(),
});
export const sellerRfqListQuery = z.object({
  scope: z.enum(['all', 'invited', 'pool', 'quoted']).default('all'),
  category_id: uuid.optional(),
  q: z.string().trim().max(100).optional(),
  cursor: z.string().max(200).optional(),
});

export const quoteFields = z.object({
  quantity,
  unit,
  unit_price_fils: money,
  shipping_fils: money.default('0'),
  tax_code: taxCode,
  specs: text(5000),
  deviations: optionalText(2000).nullable(),
  lead_days: z.number().int().min(0).max(730),
  delivery_date: isoDate,
  valid_until: isoDateTime,
  terms: optionalText(3000).nullable(),
  /** Required on sample requests, refused on standard RFQs (FD-13 B). */
  sample_terms: z.enum(SAMPLE_TERMS).nullable().optional(),
});
export const quoteDraftRequest = quoteFields;
export const quoteUpdateRequest = quoteFields.partial().extend({
  expected_version: z.number().int().positive(),
});
export const quoteReviseRequest = quoteFields.extend({
  expected_version: z.number().int().positive(),
});
export const quoteVersionActionRequest = z.object({
  version_id: uuid,
  reason: z.string().trim().max(1000).optional(),
});
/** C-14 (FD-10 C): at most this many buyer negotiation rounds per supplier quote. */
export const NEGOTIATION_MAX_ROUNDS = 3;
/**
 * Revision request, optionally with a structured counteroffer (C-14). Each request is one round;
 * the supplier answers with a new version, and only the latest version can be accepted.
 */
export const quoteRevisionRequest = quoteVersionActionRequest.extend({
  unit_price_fils: z
    .string()
    .regex(/^[1-9]\d{0,14}$/, 'invalid')
    .optional(),
  quantity: quantity.optional(),
  delivery_date: isoDate.optional(),
});
export const quoteExpectedRequest = z.object({ expected_version: z.number().int().positive() });
/** docs/07-api.md: accept the exact version shown; totals are never taken from the client. */
export const quoteAcceptRequest = z.object({
  version_id: uuid,
  po_reference: z.string().trim().max(60).optional(),
});

// ---------------------------------------------------------------- responses

const party = z.object({
  workspace_id: uuid,
  company_name: z.string(),
  emirate: z.string(),
});
export const sellerParty = party.extend({ storefront_id: uuid.nullable() });

export const rfqFileItem = z.object({
  id: uuid,
  name: z.string(),
  mime: z.string(),
  bytes: z.number().int(),
  scan_state: z.enum(['PENDING', 'CLEAN', 'INFECTED']),
  created_at: isoDateTime,
});

export const quoteVersionResponse = z.object({
  id: uuid,
  version: z.number().int(),
  state: z.enum(QUOTE_VERSION_STATES),
  quantity: z.number().int(),
  unit,
  unit_price_fils: filsString,
  subtotal_fils: filsString,
  shipping_fils: filsString,
  tax_code: taxCode,
  tax_bps: z.number().int(),
  tax_fils: filsString,
  total_fils: filsString,
  specs: z.string(),
  deviations: z.string().nullable(),
  lead_days: z.number().int(),
  delivery_date: isoDate,
  valid_until: isoDateTime,
  terms: z.string().nullable(),
  sample_terms: z.enum(SAMPLE_TERMS).nullable(),
  submitted_at: isoDateTime.nullable(),
  files: z.array(rfqFileItem),
});

export const quoteResponse = z.object({
  id: uuid,
  rfq_id: uuid,
  state: z.enum(QUOTE_STATES),
  version: z.number().int(),
  seller: sellerParty,
  current: quoteVersionResponse.nullable(),
  /** Older submitted versions, newest first (buyer and the quoting seller only). */
  history: z.array(quoteVersionResponse),
  revision_requested: z.boolean(),
  /** C-14: negotiation rounds and the buyer's counteroffers, oldest first. */
  negotiation: z.object({
    rounds_used: z.number().int(),
    rounds_max: z.number().int(),
    counteroffers: z.array(
      z.object({
        round: z.number().int(),
        version: z.number().int(),
        unit_price_fils: filsString.nullable(),
        quantity: z.number().int().nullable(),
        delivery_date: isoDate.nullable(),
        note: z.string().nullable(),
        created_at: isoDateTime,
        /** A newer version was submitted after this round. */
        answered: z.boolean(),
      }),
    ),
  }),
  /** C-14: what changed in the current version against the previous submitted version. */
  changes: z.array(
    z.object({ field: z.string(), from: z.string().nullable(), to: z.string().nullable() }),
  ),
  created_at: isoDateTime,
  updated_at: isoDateTime,
});

export const rfqEventItem = z.object({
  id: uuid,
  kind: z.string(),
  actor_side: z.string(),
  quote_id: uuid.nullable(),
  quote_version_id: uuid.nullable(),
  reason: z.string().nullable(),
  created_at: isoDateTime,
});

export const rfqSummary = z.object({
  id: uuid,
  number: z.string(),
  title: z.string(),
  state: z.enum(RFQ_STATES),
  visibility: rfqVisibility,
  kind: z.enum(RFQ_KINDS),
  category_id: uuid,
  category_name_en: z.string(),
  category_name_ar: z.string(),
  quantity: z.number().int(),
  unit,
  emirate: z.string(),
  target_date: isoDate,
  deadline: isoDateTime,
  published_at: isoDateTime.nullable(),
  /** Submitted quotes; buyer and admin views only (null for sellers: competitive information). */
  quote_count: z.number().int().nullable(),
  created_at: isoDateTime,
});

/** Free sample award (total 0): fulfilment without an order (founder review 2026-11-29). */
export const SAMPLE_FULFILMENT_STATES = [
  'AWAITING_DISPATCH',
  'DISPATCHED',
  'READY_FOR_COLLECTION',
  'RECEIVED',
  'CANCELLED',
] as const;
export const sampleFulfilmentView = z.object({
  state: z.enum(SAMPLE_FULFILMENT_STATES),
  method: z.enum(['DELIVERY', 'COLLECTION']).nullable(),
  carrier: z.string().nullable(),
  tracking_code: z.string().nullable(),
  collection_instructions: z.string().nullable(),
  cancel_reason: z.string().nullable(),
  dispatched_at: isoDateTime.nullable(),
  received_at: isoDateTime.nullable(),
  cancelled_at: isoDateTime.nullable(),
  can_dispatch: z.boolean(),
  can_confirm_received: z.boolean(),
  can_cancel: z.boolean(),
});
export type SampleFulfilmentView = z.infer<typeof sampleFulfilmentView>;
export const sampleDispatchRequest = z
  .object({
    method: z.enum(['DELIVERY', 'COLLECTION']),
    carrier: z.string().trim().min(2).max(100).optional(),
    tracking_code: z.string().trim().min(1).max(100).optional(),
    collection_instructions: z.string().trim().min(5).max(1000).optional(),
  })
  .superRefine((v, c) => {
    if (v.method === 'DELIVERY' && !v.carrier)
      c.addIssue({ code: 'custom', path: ['carrier'], message: 'required' });
    if (v.method === 'COLLECTION' && !v.collection_instructions)
      c.addIssue({ code: 'custom', path: ['collection_instructions'], message: 'required' });
  });
export const sampleCancelRequest = z.object({ reason: z.string().trim().min(5).max(500) });

export const rfqDetail = rfqSummary.extend({
  version: z.number().int(),
  specs: z.string(),
  budget_fils: filsString.nullable(),
  cancel_reason: z.string().nullable(),
  awarded_at: isoDateTime.nullable(),
  accepted_quote_version_id: uuid.nullable(),
  payment_due_at: isoDateTime.nullable(),
  admin_hidden: boolean_(),
  buyer: party,
  invitees: z.array(sellerParty),
  files: z.array(rfqFileItem),
  events: z.array(rfqEventItem),
  /** Buyer view: every quote. Seller view: only the caller's own quote (or none). */
  quotes: z.array(quoteResponse),
  can: z.object({
    edit: z.boolean(),
    publish: z.boolean(),
    cancel: z.boolean(),
    quote: z.boolean(),
    message: z.boolean(),
  }),
  /** Seller view only: why quoting is unavailable (message key), if it is. */
  quote_blocked_reason: z.string().nullable(),
  /** Seller view only: the caller's workspace was invited. */
  invited: z.boolean().optional(),
  /** Free sample award only (total 0): its fulfilment status. Buyer and winning seller. */
  sample_fulfilment: sampleFulfilmentView.nullable().optional(),
  /** Buyer view only (Phase 4): the order created by the award and its checkout. */
  award_order: z
    .object({
      checkout_id: uuid,
      order_id: uuid,
      checkout_state: z.string(),
      order_state: z.string(),
    })
    .nullable()
    .optional(),
});

export const sellerRfqItem = rfqSummary.extend({
  invited: z.boolean(),
  buyer_company_name: z.string(),
  my_quote_state: z.enum(QUOTE_STATES).nullable(),
});

export const sellerQuoteItem = z.object({
  id: uuid,
  state: z.enum(QUOTE_STATES),
  rfq: rfqSummary.pick({ id: true, number: true, title: true, state: true, deadline: true }),
  buyer_company_name: z.string(),
  current: quoteVersionResponse
    .pick({
      version: true,
      state: true,
      total_fils: true,
      valid_until: true,
    })
    .nullable(),
  updated_at: isoDateTime,
});
export const sellerQuoteListQuery = z.object({
  state: z.enum(QUOTE_STATES).optional(),
  cursor: z.string().max(200).optional(),
});

export const awardResponse = z.object({
  rfq_id: uuid,
  quote_id: uuid,
  quote_version_id: uuid,
  state: z.literal('AWARDED'),
  total_fils: filsString,
  awarded_at: isoDateTime,
  /** Null in the sourcing pilot: selecting a quote creates no payment obligation. */
  payment_due_at: isoDateTime.nullable(),
  /** Founder Phase 9 section 15: the order and payment are arranged outside the platform. */
  sourcing_only: z.boolean(),
  /** The unpaid order and checkout created by the award (Phase 4); pay before payment_due_at. */
  order_id: uuid.nullable(),
  checkout_id: uuid.nullable(),
});

/** Eligible sellers a buyer may invite (public storefronts of trading-eligible sellers). */
export const inviteCandidateQuery = z.object({
  category_id: uuid.optional(),
  q: z.string().trim().max(100).optional(),
});
export const inviteCandidate = sellerParty.extend({ business_type: z.string().nullable() });

// ---------------------------------------------------------------- conversations

export const conversationStartRequest = z.object({
  /** Buyer starting a conversation with a supplier (storefront id), optionally about an RFQ. */
  storefront_id: uuid.optional(),
  /** Seller asking a question about an RFQ visible to them. */
  rfq_id: uuid.optional(),
  /** Roadmap P1-16: either party writing about one of its orders (one conversation per order). */
  order_id: uuid.optional(),
  body: text(4000),
});
export const messageCreateRequest = z.object({ body: text(4000) });
export const readRequest = z.object({ last_message_id: uuid });
export const conversationListQuery = z.object({
  workspace_id: uuid,
  cursor: z.string().max(200).optional(),
});

export const messageItem = z.object({
  id: uuid,
  body: z.string().nullable(),
  file: rfqFileItem.nullable(),
  sender_name: z.string(),
  mine: z.boolean(),
  /** BUYER or SELLER side of the conversation. */
  side: z.enum(['BUYER', 'SELLER']),
  created_at: isoDateTime,
});
export const conversationItem = z.object({
  id: uuid,
  /** The other party as seen by the caller's workspace. */
  counterpart: z.object({ workspace_id: uuid, company_name: z.string() }),
  my_side: z.enum(['BUYER', 'SELLER']),
  my_workspace_id: uuid,
  rfq: z.object({ id: uuid, number: z.string(), title: z.string() }).nullable(),
  order: z.object({ id: uuid, number: z.string() }).nullable(),
  last_message: messageItem.pick({ body: true, created_at: true, mine: true }).nullable(),
  unread: z.number().int(),
  last_message_at: isoDateTime,
});
export const conversationDetail = conversationItem.extend({
  can_send: z.boolean(),
  send_blocked_reason: z.string().nullable(),
});

// ---------------------------------------------------------------- notifications

export const NOTIFICATION_TYPES = [
  'rfq.invited',
  'rfq.matched',
  'rfq.question',
  'rfq.cancelled',
  'rfq.expired',
  'rfq.awarded_other',
  'quote.sample_dispatched',
  'quote.sample_ready',
  'quote.sample_received',
  'quote.sample_cancelled',
  'quote.submitted',
  'quote.revised',
  'quote.withdrawn',
  'quote.revision_requested',
  'quote.declined',
  'quote.accepted',
  'quote.expired',
  'message.new',
  /** Phase 4 orders and payments. */
  'order.paid',
  'order.received',
  'order.cancelled',
  'order.payment_due',
  /** Phase 5 fulfilment, disputes and settlement. */
  'order.dispatched',
  'order.delivered',
  'order.completed',
  /** Phase 8: completed automatically after the dispute window (C-03). */
  'order.auto_completed',
  'order.supplier_cancelled',
  /** FD-09 buyer cancellation requests. */
  'order.buyer_cancel_requested',
  'order.buyer_cancel_review',
  'order.cancel_declined',
  'order.cancel_refund_review',
  'order.refunded',
  'dispute.opened',
  'dispute.updated',
  'payout.paid',
  'payout.failed',
  /** Phase 9C chargebacks (sandbox until a provider is connected). */
  'order.chargeback_opened',
  'order.chargeback_won',
  'order.chargeback_lost',
  'certificate.verified',
  'certificate.rejected',
  'certificate.expiring',
  'certificate.expired',
  /** Phase 9E: production progress and part shipments. */
  'order.progress',
  'order.part_dispatched',
  'support.replied',
  'support.resolved',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const notificationItem = z.object({
  id: uuid,
  type: z.string(),
  payload: z.record(z.string(), z.union([z.string(), z.number(), z.null()])),
  read_at: isoDateTime.nullable(),
  created_at: isoDateTime,
});
export const notificationListQuery = z.object({
  unread: z.enum(['true', 'false']).optional(),
  cursor: z.string().max(200).optional(),
});
export const unreadCounts = z.object({
  notifications: z.number().int(),
  messages: z.number().int(),
});
export const notificationPreferences = z.object({
  email_rfqs: z.boolean(),
  email_quotes: z.boolean(),
  email_messages: z.boolean(),
  /** Opt-in only (T36); never affects transactional or security notices. */
  email_marketing: z.boolean(),
});
export const notificationPreferencesRequest = notificationPreferences.partial();

// ---------------------------------------------------------------- admin

export const adminRfqQuery = z.object({
  state: z.enum(RFQ_STATES).optional(),
  hidden: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(100).optional(),
  cursor: z.string().max(200).optional(),
});
export const adminRfqItem = rfqSummary.extend({
  buyer_company_name: z.string(),
  hidden: z.boolean(),
});
/** Metadata only: quote contents stay private (docs/04-admin.md). */
export const adminRfqDetail = adminRfqItem.extend({
  specs: z.string(),
  hidden_reason: z.string().nullable(),
  invitee_count: z.number().int(),
  file_count: z.number().int(),
  quotes: z.array(
    z.object({
      id: uuid,
      seller_company_name: z.string(),
      state: z.enum(QUOTE_STATES),
      version: z.number().int(),
      updated_at: isoDateTime,
    }),
  ),
  events: z.array(rfqEventItem),
});

/** Tax and total for one quote line (docs/08-finance.md): tax on goods and shipping, half-up. */
export function quoteTotals(
  qty: number,
  unitPriceFils: bigint,
  shippingFils: bigint,
  taxBps: number,
): { subtotal: bigint; tax: bigint; total: bigint } {
  const subtotal = BigInt(qty) * unitPriceFils;
  const base = (subtotal + shippingFils) * BigInt(taxBps);
  const tax = (base + 5000n) / 10000n;
  return { subtotal, tax, total: subtotal + shippingFils + tax };
}

export type RfqSummary = z.infer<typeof rfqSummary>;
export type RfqDetail = z.infer<typeof rfqDetail>;
export type QuoteResponse = z.infer<typeof quoteResponse>;
export type QuoteVersionResponse = z.infer<typeof quoteVersionResponse>;
export type SellerRfqItem = z.infer<typeof sellerRfqItem>;
export type SellerQuoteItem = z.infer<typeof sellerQuoteItem>;
export type AwardResponse = z.infer<typeof awardResponse>;
export type InviteCandidate = z.infer<typeof inviteCandidate>;
export type ConversationItem = z.infer<typeof conversationItem>;
export type ConversationDetail = z.infer<typeof conversationDetail>;
export type MessageItem = z.infer<typeof messageItem>;
export type NotificationItem = z.infer<typeof notificationItem>;
export type UnreadCounts = z.infer<typeof unreadCounts>;
export type NotificationPreferences = z.infer<typeof notificationPreferences>;
export type AdminRfqItem = z.infer<typeof adminRfqItem>;
export type AdminRfqDetail = z.infer<typeof adminRfqDetail>;
