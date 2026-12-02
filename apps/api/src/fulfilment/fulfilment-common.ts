import {
  type BUYER_CANCEL_STATES,
  hasCapability,
  type Capability,
  type MembershipRole,
  type OrderFulfilment,
  type WorkspaceKind,
} from '@app/contracts';
import {
  withinDisputeWindow,
  type Dispute,
  type Order,
  type OrderLine,
  type OrderProgressUpdate,
  type Prisma,
  type Review,
  type Shipment,
  type ShipmentItem,
} from '@app/db';
import { ApiError } from '../common/api-error';
import type { WorkspaceContext } from '../rfq/access';

type Tx = Prisma.TransactionClient;

/**
 * Fulfilment and after-sale actions on existing orders check the role only, not current trading
 * eligibility: a supplier whose licence lapses must still ship and a buyer must still confirm or
 * dispute paid orders (docs/09-workflows.md, T35). New trades stay blocked elsewhere.
 */
export function roleCan(ctx: WorkspaceContext, cap: Capability): boolean {
  return hasCapability(
    ctx.workspace.kind as WorkspaceKind,
    ctx.membership.role as MembershipRole,
    true,
    cap,
  );
}

export function requireRole(ctx: WorkspaceContext, cap: Capability): void {
  if (!roleCan(ctx, cap)) throw new ApiError('FORBIDDEN', 'common.forbidden');
}

/** Seller roles that may open or answer a dispute (not finance-only or read-only roles). */
export function sellerCanDispute(ctx: WorkspaceContext): boolean {
  return roleCan(ctx, 'seller.inventory.ship') || roleCan(ctx, 'seller.catalog.edit');
}

export async function nextCaseNumber(tx: Tx, kind: 'dispute' | 'refund' | 'payout') {
  const r =
    kind === 'dispute'
      ? await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('dispute_number_seq') AS n`
      : kind === 'refund'
        ? await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('refund_number_seq') AS n`
        : await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('payout_number_seq') AS n`;
  const prefix = kind === 'dispute' ? 'DSP' : kind === 'refund' ? 'RFD' : 'PAY';
  return `${prefix}-${String(r[0]!.n).padStart(6, '0')}`;
}

/** P1-05: progress updates per order. */
export const MAX_PROGRESS_UPDATES = 100;

const DISPUTABLE = ['CONFIRMED', 'PROCESSING', 'DISPATCHED', 'DELIVERED', 'COMPLETED'];

/**
 * Paid, not yet paid out and, once delivery is verified, within the dispute window that started
 * then (C-02: 14 days after verified delivery; buyer confirmation does not waive it).
 */
export function disputable(o: Order, now = new Date()): boolean {
  if (!DISPUTABLE.includes(o.state) || o.settlementState === 'PAID_OUT') return false;
  return withinDisputeWindow(o, now);
}

type ShipmentWithItems = Shipment & { items: ShipmentItem[] };

export type OrderForFulfilment = Order & {
  lines: OrderLine[];
  shipments: ShipmentWithItems[];
  progressUpdates: OrderProgressUpdate[];
  disputes: Dispute[];
  review: Review | null;
};

export const FULFILMENT_INCLUDE = {
  shipments: { include: { items: true }, orderBy: { position: 'asc' as const } },
  progressUpdates: { orderBy: { createdAt: 'asc' as const } },
  disputes: { orderBy: { createdAt: 'desc' as const } },
  review: true,
};

/** P1-04: quantity of each order line not yet in any shipment (line id to quantity, in order). */
export function remainingByLine(
  lines: Pick<OrderLine, 'id' | 'quantity' | 'position'>[],
  shipments: { items: Pick<ShipmentItem, 'orderLineId' | 'quantity'>[] }[],
): Map<string, number> {
  const out = new Map<string, number>();
  for (const l of [...lines].sort((a, b) => a.position - b.position)) out.set(l.id, l.quantity);
  for (const s of shipments)
    for (const i of s.items) out.set(i.orderLineId, (out.get(i.orderLineId) ?? 0) - i.quantity);
  return out;
}

function shipmentView(s: ShipmentWithItems) {
  return {
    id: s.id,
    position: s.position,
    state: s.state,
    carrier: s.carrier,
    tracking_code: s.trackingCode,
    expected_delivery_date: s.expectedDeliveryDate
      ? s.expectedDeliveryDate.toISOString().slice(0, 10)
      : null,
    dispatched_at: s.dispatchedAt.toISOString(),
    delivered_at: s.deliveredAt?.toISOString() ?? null,
    delivery_note: s.deliveryNote,
    has_proof: !!s.proofFileId,
    has_dispatch_proof: !!s.dispatchProofFileId,
    proof_rejected: !!s.proofRejectedAt,
    items: s.items.map((i) => ({ order_line_id: i.orderLineId, quantity: i.quantity })),
  };
}

export function buildFulfilment(
  o: OrderForFulfilment,
  side: 'buyer' | 'seller' | 'admin',
  ctx: WorkspaceContext | null,
): OrderFulfilment {
  const active = o.disputes.find((d) => d.state !== 'CLOSED') ?? null;
  const latest = active ?? o.disputes[0] ?? null;
  const ship = side === 'seller' && ctx ? roleCan(ctx, 'seller.inventory.ship') : false;
  const act = side === 'buyer' && ctx ? roleCan(ctx, 'buyer.orders.act') : false;
  const canDispute =
    !active &&
    disputable(o) &&
    ((side === 'buyer' && act) || (side === 'seller' && !!ctx && sellerCanDispute(ctx)));
  const shipments = o.shipments.map(shipmentView);
  const remaining = [...remainingByLine(o.lines, o.shipments)].map(([id, q]) => ({
    order_line_id: id,
    quantity: Math.max(0, q),
  }));
  const open = o.state === 'CONFIRMED' || o.state === 'PROCESSING';
  // Cancelling and refunding in full is only possible before anything has left (P1-04).
  const unshipped = open && o.shipments.length === 0;
  const buyerPending =
    o.buyerCancelState === 'SUPPLIER_REVIEW' || o.buyerCancelState === 'REFUND_REVIEW';
  const pending = !!o.sellerCancelRequestedAt || buyerPending;
  const settled = o.settlementState === 'IN_PAYOUT' || o.settlementState === 'PAID_OUT';
  return {
    buyer_cancel:
      o.buyerCancelState && o.buyerCancelRequestedAt
        ? {
            state: o.buyerCancelState as (typeof BUYER_CANCEL_STATES)[number],
            requested_at: o.buyerCancelRequestedAt.toISOString(),
            reason: o.buyerCancelReason ?? '',
            custom: !!o.buyerCancelCustom,
            decided_at: o.buyerCancelDecidedAt?.toISOString() ?? null,
            decision_reason: o.buyerCancelDecisionReason,
          }
        : null,
    shipment: shipments[shipments.length - 1] ?? null,
    shipments,
    remaining,
    progress: o.progressUpdates.map((p) => ({
      id: p.id,
      stage: p.stage,
      note: p.note,
      expected_ready_date: p.expectedReadyDate?.toISOString().slice(0, 10) ?? null,
      has_photo: !!p.photoFileId,
      created_at: p.createdAt.toISOString(),
    })),
    settlement_state: side === 'buyer' ? null : o.settlementState,
    refunded_fils: o.refundedFils.toString(),
    completed_at: o.completedAt?.toISOString() ?? null,
    delivery_verified_at: o.deliveryVerifiedAt?.toISOString() ?? null,
    delivery_verification: (o.deliveryVerification ?? null) as
      | 'PROOF_OF_DELIVERY'
      | 'BUYER_CONFIRMED'
      | null,
    dispute_window_ends_at: o.disputeWindowEndsAt?.toISOString() ?? null,
    dispute: latest ? { id: latest.id, number: latest.number, state: latest.state } : null,
    review: o.review
      ? { rating: o.review.rating, comment: o.review.comment, state: o.review.state }
      : null,
    actions: {
      can_process: ship && o.state === 'CONFIRMED' && !pending,
      can_dispatch: ship && open && !pending && remaining.some((r) => r.quantity > 0),
      can_deliver:
        ship &&
        (o.state === 'DISPATCHED' || o.state === 'PROCESSING') &&
        o.shipments.some((x) => x.state === 'DISPATCHED'),
      can_confirm_receipt: act && (o.state === 'DISPATCHED' || o.state === 'DELIVERED'),
      can_dispute: canDispute,
      can_review: act && o.state === 'COMPLETED' && !o.review,
      can_cancel: ship && unshipped && !pending && !settled,
      can_request_cancel: act && unshipped && !pending && !o.buyerCancelState && !settled,
      can_decide_cancel: ship && unshipped && o.buyerCancelState === 'SUPPLIER_REVIEW',
      can_post_progress: ship && open && o.progressUpdates.length < MAX_PROGRESS_UPDATES,
    },
  };
}
