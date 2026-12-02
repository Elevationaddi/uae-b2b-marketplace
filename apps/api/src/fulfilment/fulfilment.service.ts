import { Inject, Injectable } from '@nestjs/common';
import { MAX_SHIPMENTS_PER_ORDER } from '@app/contracts';
import type {
  progressCreateRequest,
  reviewCreateRequest,
  reviewHideRequest,
  reviewListQuery,
  shipmentDeliverRequest,
  shipmentDispatchRequest,
  sellerCancelRequest,
  buyerCancelRequest,
  buyerCancelDecisionRequest,
} from '@app/contracts';
import type { AppEnv } from '@app/config';
import {
  allocateRefund,
  merchandiseCommissionShare,
  Prisma,
  recomputeSettlement,
  refundParts,
  verifyDelivery,
  writeAudit,
  type PrismaClient,
  type User,
} from '@app/db';
import type { z } from 'zod';
import { assertUuid, decodeOffset, encodeOffset } from '../catalog/access';
import { ApiError } from '../common/api-error';
import type { RequestMeta } from '../common/request-context';
import { APP_ENV, PRISMA } from '../infra/tokens';
import { AttachmentService, type Upload } from '../rfq/attachments';
import { loadWorkspaceContext, type WorkspaceContext } from '../rfq/access';
import { notify } from '../rfq/notify';
import { companyNames } from '../commerce/commerce-common';
import {
  MAX_PROGRESS_UPDATES,
  nextCaseNumber,
  remainingByLine,
  requireRole,
} from './fulfilment-common';

type Tx = Prisma.TransactionClient;
const PAGE = 20;
const BUYER_NOTIFY = ['OWNER', 'PROCUREMENT'] as const;
const SELLER_NOTIFY = ['OWNER', 'SALES', 'WAREHOUSE', 'FINANCE'] as const;

export async function workspaceUsers(tx: Tx, workspaceId: string, roles: readonly string[]) {
  const m = await tx.membership.findMany({
    where: {
      workspaceId,
      status: 'ACTIVE',
      role: { in: roles as Prisma.EnumMembershipRoleFilter['in'] },
      user: { status: 'ACTIVE' },
    },
    select: { userId: true },
  });
  return [...new Set(m.map((x) => x.userId))];
}

/** A supplier or buyer cancellation is awaiting a decision; fulfilment waits (C-07, FD-09). */
export function cancellationPending(o: {
  sellerCancelRequestedAt: Date | null;
  buyerCancelState: string | null;
}) {
  return (
    !!o.sellerCancelRequestedAt ||
    o.buyerCancelState === 'SUPPLIER_REVIEW' ||
    o.buyerCancelState === 'REFUND_REVIEW'
  );
}

/**
 * FD-09: custom or made-to-order goods. Catalogue checkout only sells ready stock (made-to-order
 * products are quoted through RFQs), so an order is custom exactly when it came from a quote.
 */
export async function isCustomOrder(tx: Tx, o: { checkoutId: string }) {
  const checkout = await tx.checkout.findUniqueOrThrow({
    where: { id: o.checkoutId },
    select: { source: true },
  });
  return checkout.source === 'QUOTE';
}

/** Lock an order row and load it within the caller's scope; anything else is 404. */
export async function lockScopedOrder(tx: Tx, id: string, scope: Prisma.OrderWhereInput) {
  assertUuid(id);
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${id}::uuid FOR UPDATE`;
  const o = await tx.order.findFirst({ where: { id, ...scope }, include: { lines: true } });
  if (!o) throw new ApiError('NOT_FOUND', 'common.not_found');
  return o;
}

/** P1-04: nothing may be cancelled and refunded in full once part of the order has left. */
async function assertNothingShipped(tx: Tx, orderId: string) {
  if (await tx.shipment.count({ where: { orderId } }))
    throw new ApiError('CONFLICT', 'order.cancel_after_dispatch');
}

const shipmentsOf = (tx: Tx, orderId: string) =>
  tx.shipment.findMany({
    where: { orderId },
    include: { items: true },
    orderBy: { position: 'asc' },
  });

/**
 * Seller fulfilment (one or more shipments per order, P1-04), production progress (P1-05), buyer receipt and reviews (docs/02-buyer.md,
 * docs/03-seller.md, docs/09-workflows.md). Each transition is a server command with a state
 * check under a row lock; unsupported transitions return 409. Seller delivery evidence is not
 * buyer receipt, and nothing completes automatically.
 */
@Injectable()
export class FulfilmentService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly attachments: AttachmentService,
  ) {}

  private async seller(user: User, ws: string) {
    const ctx = await loadWorkspaceContext(this.prisma, user.id, ws, 'SELLER');
    requireRole(ctx, 'seller.inventory.ship');
    return ctx;
  }

  private async buyer(user: User, ws: string) {
    const ctx = await loadWorkspaceContext(this.prisma, user.id, ws, 'BUYER');
    requireRole(ctx, 'buyer.orders.act');
    return ctx;
  }

  private async event(
    tx: Tx,
    orderId: string,
    kind: string,
    side: 'BUYER' | 'SELLER',
    userId: string,
    reason: string | null = null,
  ) {
    await tx.orderEvent.create({
      data: { orderId, kind, actorSide: side, actorId: userId, reason },
    });
  }

  private async audit(
    tx: Tx,
    ctx: WorkspaceContext,
    user: User,
    action: string,
    orderId: string,
    meta: RequestMeta,
    details?: Record<string, unknown>,
  ) {
    await writeAudit(tx, {
      actorId: user.id,
      actorType: 'user',
      action,
      resourceType: 'order',
      resourceId: orderId,
      companyId: ctx.company.id,
      details,
      requestId: meta.requestId,
      ip: meta.ip,
    });
  }

  private async tellBuyer(
    tx: Tx,
    o: { id: string; number: string; buyerWorkspaceId: string },
    type:
      | 'order.dispatched'
      | 'order.part_dispatched'
      | 'order.progress'
      | 'order.delivered'
      | 'order.supplier_cancelled'
      | 'order.cancel_declined'
      | 'order.cancel_refund_review',
    extra: Record<string, string | number> = {},
  ) {
    await notify(
      tx,
      await workspaceUsers(tx, o.buyerWorkspaceId, BUYER_NOTIFY),
      type,
      { order_id: o.id, order_number: o.number, ...extra },
      {
        path: `/app/buyer/${o.buyerWorkspaceId}/orders/${o.id}`,
        webOrigin: this.env.WEB_ORIGIN,
      },
    );
  }

  // ---------------------------------------------------------------- seller

  async process(user: User, ws: string, id: string, meta: RequestMeta) {
    const ctx = await this.seller(user, ws);
    await this.prisma.$transaction(async (tx) => {
      const o = await lockScopedOrder(tx, id, { sellerWorkspaceId: ctx.workspace.id });
      if (o.state === 'AWAITING_PAYMENT') throw new ApiError('CONFLICT', 'order.not_paid');
      if (o.state !== 'CONFIRMED') throw new ApiError('CONFLICT', 'order.invalid_transition');
      if (cancellationPending(o)) throw new ApiError('CONFLICT', 'order.cancellation_pending');
      await tx.order.update({
        where: { id: o.id },
        data: { state: 'PROCESSING', processingAt: new Date(), version: { increment: 1 } },
      });
      await this.event(tx, o.id, 'order.processing', 'SELLER', user.id);
      await this.audit(tx, ctx, user, 'order.processing', o.id, meta);
    });
  }

  async dispatch(
    user: User,
    ws: string,
    id: string,
    body: z.infer<typeof shipmentDispatchRequest>,
    meta: RequestMeta,
    file?: Upload,
  ) {
    const ctx = await this.seller(user, ws);
    assertUuid(id);
    if (body.expected_delivery_date && Number.isNaN(Date.parse(body.expected_delivery_date)))
      throw new ApiError('VALIDATION_FAILED', 'common.validation', {
        expected_delivery_date: 'invalid',
      });
    // C-10: optional proof of dispatch (waybill, handover note), scanned like any upload.
    const fileData = file
      ? await this.attachments.prepare(
          user.id,
          ctx.company.id,
          file,
          'DELIVERY_PROOF',
          `orders/${id}`,
        )
      : null;
    await this.prisma.$transaction(async (tx) => {
      const o = await lockScopedOrder(tx, id, { sellerWorkspaceId: ctx.workspace.id });
      // T24: an unpaid order can never be shipped.
      if (o.state === 'AWAITING_PAYMENT') throw new ApiError('CONFLICT', 'order.not_paid');
      if (o.state !== 'CONFIRMED' && o.state !== 'PROCESSING')
        throw new ApiError('CONFLICT', 'order.invalid_transition');
      if (cancellationPending(o)) throw new ApiError('CONFLICT', 'order.cancellation_pending');
      // FD-08: a collection order is handed over at the supplier's premises; no carrier needed.
      const carrier =
        body.carrier ?? (o.deliveryMethod === 'COLLECTION' ? 'Buyer collection' : null);
      if (!carrier)
        throw new ApiError('VALIDATION_FAILED', 'common.validation', { carrier: 'required' });
      const existing = await shipmentsOf(tx, o.id);
      if (existing.length >= MAX_SHIPMENTS_PER_ORDER)
        throw new ApiError('CONFLICT', 'order.too_many_shipments');
      const left = remainingByLine(o.lines, existing);
      const items = this.shipmentItems(left, body.items);
      if (!items.length) throw new ApiError('CONFLICT', 'order.nothing_to_ship');
      for (const i of items) left.set(i.orderLineId, left.get(i.orderLineId)! - i.quantity);
      const complete = [...left.values()].every((q) => q <= 0);
      const f = fileData ? await tx.file.create({ data: fileData }) : null;
      if (f && f.scanState !== 'CLEAN') {
        await this.audit(tx, ctx, user, 'order.dispatch_proof_quarantined', o.id, meta, {
          file_id: f.id,
        });
        return;
      }
      const now = new Date();
      const position = existing.length + 1;
      await tx.shipment.create({
        data: {
          orderId: o.id,
          position,
          carrier,
          dispatchProofFileId: f?.id ?? null,
          trackingCode: body.tracking_code ?? null,
          expectedDeliveryDate: body.expected_delivery_date
            ? new Date(`${body.expected_delivery_date}T00:00:00Z`)
            : null,
          dispatchedAt: now,
          dispatchedById: user.id,
          items: { create: items },
        },
      });
      // The order is DISPATCHED once everything has left; until then it stays in PROCESSING.
      await tx.order.update({
        where: { id: o.id },
        data: {
          state: complete ? 'DISPATCHED' : 'PROCESSING',
          ...(complete && { dispatchedAt: now }),
          processingAt: o.processingAt ?? now,
          version: { increment: 1 },
        },
      });
      const kind = complete ? 'order.dispatched' : 'order.part_dispatched';
      await this.event(
        tx,
        o.id,
        kind,
        'SELLER',
        user.id,
        position > 1 || !complete ? `Shipment ${position}` : null,
      );
      await this.audit(tx, ctx, user, kind, o.id, meta, {
        carrier,
        dispatch_proof: !!f,
        shipment: position,
        items: items.map((i) => ({ order_line_id: i.orderLineId, quantity: i.quantity })),
      });
      await this.tellBuyer(tx, o, kind, { position });
    });
    if (fileData && fileData.scanState !== 'CLEAN')
      throw new ApiError('VALIDATION_FAILED', 'file.infected', { file: 'infected' });
  }

  /** Lines and quantities for a new shipment: as asked (checked), or everything not yet shipped. */
  private shipmentItems(
    left: Map<string, number>,
    asked: { order_line_id: string; quantity: number }[] | undefined,
  ): { orderLineId: string; quantity: number }[] {
    if (!asked)
      return [...left]
        .filter(([, q]) => q > 0)
        .map(([orderLineId, quantity]) => ({ orderLineId, quantity }));
    const seen = new Set<string>();
    return asked.map((i) => {
      const bad = (problem: string) =>
        new ApiError('VALIDATION_FAILED', 'common.validation', { items: problem });
      if (seen.has(i.order_line_id)) throw bad('duplicate');
      seen.add(i.order_line_id);
      const q = left.get(i.order_line_id);
      if (q === undefined) throw bad('unknown_line');
      if (i.quantity > q) throw bad('exceeds_remaining');
      return { orderLineId: i.order_line_id, quantity: i.quantity };
    });
  }

  /**
   * Request a full refund of what is left on a paid, undispatched order (C-07, FD-09). Finance
   * approves it; the requester can never approve their own refund.
   */
  private async requestFullRefund(
    tx: Tx,
    o: Awaited<ReturnType<typeof lockScopedOrder>>,
    requestedById: string,
    reason: string,
    by: 'seller' | 'buyer',
  ) {
    if (o.settlementState === 'IN_PAYOUT' || o.settlementState === 'PAID_OUT')
      throw new ApiError('CONFLICT', 'refund.order_settled');
    const payment = await tx.payment.findFirst({
      where: { checkoutId: o.checkoutId, state: { in: ['CAPTURED', 'PARTIALLY_REFUNDED'] } },
    });
    if (!payment) throw new ApiError('CONFLICT', 'refund.no_capture');
    const prior = await tx.refund.findMany({
      where: {
        orderId: o.id,
        state: { in: ['REQUESTED', 'APPROVED', 'SUBMITTED', 'SUCCEEDED'] },
      },
    });
    const amount = o.totalFils - prior.reduce((sum, r) => sum + r.amountFils, 0n);
    const parts = allocateRefund(o, prior, amount);
    if (typeof parts === 'string') throw new ApiError('CONFLICT', parts);
    const refund = await tx.refund.create({
      data: {
        number: await nextCaseNumber(tx, 'refund'),
        orderId: o.id,
        paymentId: payment.id,
        amountFils: amount,
        merchandiseFils: parts.merchandise,
        shippingFils: parts.shipping,
        taxFils: parts.tax,
        commissionFils: merchandiseCommissionShare(
          o,
          prior.reduce((sum, r) => sum + refundParts(o, r).merchandise, 0n),
          parts.merchandise,
          prior.reduce((sum, r) => sum + r.commissionFils, 0n),
        ),
        reason,
        requestedById,
        sellerCancellation: by === 'seller',
        buyerCancellation: by === 'buyer',
      },
    });
    return { refund, amount };
  }

  /**
   * C-07: the supplier cancels an unfulfilled (paid, not dispatched) order. This requests a full
   * refund of what is left, which finance must approve (the supplier is the requester, so a second
   * person always decides). Fulfilment stops; the order is cancelled when the refund succeeds, and
   * the request is withdrawn if finance rejects it.
   */
  async sellerCancel(
    user: User,
    ws: string,
    id: string,
    body: z.infer<typeof sellerCancelRequest>,
    meta: RequestMeta,
  ) {
    const ctx = await this.seller(user, ws);
    await this.prisma.$transaction(async (tx) => {
      const o = await lockScopedOrder(tx, id, { sellerWorkspaceId: ctx.workspace.id });
      if (o.state === 'AWAITING_PAYMENT') throw new ApiError('CONFLICT', 'order.not_paid');
      if (o.state !== 'CONFIRMED' && o.state !== 'PROCESSING')
        throw new ApiError('CONFLICT', 'order.invalid_transition');
      if (cancellationPending(o)) throw new ApiError('CONFLICT', 'order.cancellation_pending');
      await assertNothingShipped(tx, o.id);
      const { refund, amount } = await this.requestFullRefund(
        tx,
        o,
        user.id,
        `Supplier cancellation: ${body.reason}`,
        'seller',
      );
      await tx.order.update({
        where: { id: o.id },
        data: {
          sellerCancelRequestedAt: new Date(),
          sellerCancelReason: body.reason,
          version: { increment: 1 },
        },
      });
      await recomputeSettlement(tx, o.id);
      await this.event(tx, o.id, 'order.seller_cancel_requested', 'SELLER', user.id, body.reason);
      await this.audit(tx, ctx, user, 'order.seller_cancel_requested', o.id, meta, {
        refund_id: refund.id,
        amount_fils: amount.toString(),
      });
      await this.tellBuyer(tx, o, 'order.supplier_cancelled');
    });
  }

  async deliver(
    user: User,
    ws: string,
    id: string,
    body: z.infer<typeof shipmentDeliverRequest>,
    file: Upload | undefined,
    meta: RequestMeta,
  ) {
    const ctx = await this.seller(user, ws);
    assertUuid(id);
    const fileData = file
      ? await this.attachments.prepare(
          user.id,
          ctx.company.id,
          file,
          'DELIVERY_PROOF',
          `orders/${id}`,
        )
      : null;
    await this.prisma.$transaction(async (tx) => {
      const o = await lockScopedOrder(tx, id, { sellerWorkspaceId: ctx.workspace.id });
      if (o.state !== 'DISPATCHED' && o.state !== 'PROCESSING')
        throw new ApiError('CONFLICT', 'order.invalid_transition');
      const all = await shipmentsOf(tx, o.id);
      const onTheWay = all.filter((x) => x.state === 'DISPATCHED');
      let target = body.shipment_id ? all.find((x) => x.id === body.shipment_id) : undefined;
      if (body.shipment_id && !target) throw new ApiError('NOT_FOUND', 'common.not_found');
      if (!body.shipment_id) {
        if (onTheWay.length > 1)
          throw new ApiError('VALIDATION_FAILED', 'common.validation', { shipment_id: 'required' });
        target = onTheWay[0];
      }
      if (!target || target.state !== 'DISPATCHED')
        throw new ApiError('CONFLICT', 'order.invalid_transition');
      const f = fileData ? await tx.file.create({ data: fileData }) : null;
      if (f && f.scanState !== 'CLEAN') {
        await this.audit(tx, ctx, user, 'order.proof_quarantined', o.id, meta, { file_id: f.id });
        return;
      }
      const now = new Date();
      await tx.shipment.update({
        where: { id: target.id },
        data: {
          state: 'DELIVERED',
          deliveredAt: now,
          deliveredById: user.id,
          deliveryNote: body.note ?? null,
          proofFileId: f?.id ?? null,
        },
      });
      // P1-04: the order is delivered when everything has left and every shipment has arrived.
      const others = all.filter((x) => x.id !== target.id);
      const last = o.state === 'DISPATCHED' && others.every((x) => x.state === 'DELIVERED');
      if (last) {
        await tx.order.update({
          where: { id: o.id },
          data: { state: 'DELIVERED', deliveredAt: now, version: { increment: 1 } },
        });
        // Delivery with proof is verified delivery (C-02): the dispute window starts at the last
        // delivery, and only when every shipment has an accepted proof. Otherwise it starts when
        // the buyer confirms receipt.
        const proven = others.every((x) => !!x.proofFileId && !x.proofRejectedAt);
        if (f && proven) {
          await verifyDelivery(tx, o, now, 'PROOF_OF_DELIVERY', this.env.DISPUTE_WINDOW_DAYS);
          await recomputeSettlement(tx, o.id, now);
        }
      }
      const kind = last ? 'order.delivered' : 'order.part_delivered';
      await this.event(
        tx,
        o.id,
        kind,
        'SELLER',
        user.id,
        all.length > 1 ? `Shipment ${target.position}` : null,
      );
      await this.audit(tx, ctx, user, kind, o.id, meta, {
        proof: !!f,
        shipment: target.position,
      });
      if (last) await this.tellBuyer(tx, o, 'order.delivered');
    });
    if (fileData && fileData.scanState !== 'CLEAN')
      throw new ApiError('VALIDATION_FAILED', 'file.infected', { file: 'infected' });
  }

  async proof(
    user: User,
    side: 'buyer' | 'seller',
    ws: string,
    id: string,
    meta: RequestMeta,
    kind: 'delivery' | 'dispatch' = 'delivery',
    shipmentId?: string,
  ) {
    const ctx = await loadWorkspaceContext(
      this.prisma,
      user.id,
      ws,
      side === 'buyer' ? 'BUYER' : 'SELLER',
    );
    requireRole(ctx, side === 'buyer' ? 'buyer.orders.read' : 'seller.orders.read');
    assertUuid(id);
    const o = await this.prisma.order.findFirst({
      where: {
        id,
        ...(side === 'buyer'
          ? { buyerWorkspaceId: ctx.workspace.id }
          : { sellerWorkspaceId: ctx.workspace.id }),
      },
      include: { shipments: { orderBy: { position: 'desc' } } },
    });
    if (shipmentId) assertUuid(shipmentId);
    // P1-04: a given shipment, or the latest one that has this kind of proof.
    const fileOf = (x: { dispatchProofFileId: string | null; proofFileId: string | null }) =>
      kind === 'dispatch' ? x.dispatchProofFileId : x.proofFileId;
    const ship = (o?.shipments ?? []).find((x) => (shipmentId ? x.id === shipmentId : !!fileOf(x)));
    const fileId = ship ? fileOf(ship) : null;
    if (!fileId) throw new ApiError('NOT_FOUND', 'common.not_found');
    const out = await this.attachments.stream(fileId);
    await writeAudit(this.prisma, {
      actorId: user.id,
      actorType: 'user',
      action: 'order.proof_downloaded',
      resourceType: 'file',
      resourceId: fileId,
      companyId: ctx.company.id,
      details: { kind },
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return out;
  }

  /**
   * P1-05: the supplier reports production progress (stage, note, expected ready date and an
   * optional photo) on a paid order that has not fully left. The first update moves a confirmed
   * order to PROCESSING. Updates are append-only, audited and notified to the buyer.
   */
  async postProgress(
    user: User,
    ws: string,
    id: string,
    body: z.infer<typeof progressCreateRequest>,
    file: Upload | undefined,
    meta: RequestMeta,
  ) {
    const ctx = await this.seller(user, ws);
    assertUuid(id);
    if (body.expected_ready_date && Number.isNaN(Date.parse(body.expected_ready_date)))
      throw new ApiError('VALIDATION_FAILED', 'common.validation', {
        expected_ready_date: 'invalid',
      });
    const fileData = file
      ? await this.attachments.prepare(
          user.id,
          ctx.company.id,
          file,
          'PRODUCTION_PHOTO',
          `orders/${id}/progress`,
        )
      : null;
    if (fileData && !String(fileData.mime).startsWith('image/'))
      throw new ApiError('VALIDATION_FAILED', 'file.type_not_allowed', { file: 'type' });
    const created = await this.prisma.$transaction(async (tx) => {
      const o = await lockScopedOrder(tx, id, { sellerWorkspaceId: ctx.workspace.id });
      if (o.state === 'AWAITING_PAYMENT') throw new ApiError('CONFLICT', 'order.not_paid');
      if (o.state !== 'CONFIRMED' && o.state !== 'PROCESSING')
        throw new ApiError('CONFLICT', 'order.invalid_transition');
      if (
        (await tx.orderProgressUpdate.count({ where: { orderId: o.id } })) >= MAX_PROGRESS_UPDATES
      )
        throw new ApiError('CONFLICT', 'order.progress_limit');
      const f = fileData ? await tx.file.create({ data: fileData }) : null;
      if (f && f.scanState !== 'CLEAN') {
        await this.audit(tx, ctx, user, 'order.progress_photo_quarantined', o.id, meta, {
          file_id: f.id,
        });
        return null;
      }
      const now = new Date();
      if (o.state === 'CONFIRMED')
        await tx.order.update({
          where: { id: o.id },
          data: { state: 'PROCESSING', processingAt: now, version: { increment: 1 } },
        });
      const u = await tx.orderProgressUpdate.create({
        data: {
          orderId: o.id,
          stage: body.stage,
          note: body.note ?? null,
          expectedReadyDate: body.expected_ready_date
            ? new Date(`${body.expected_ready_date}T00:00:00Z`)
            : null,
          photoFileId: f?.id ?? null,
          createdById: user.id,
          createdAt: now,
        },
      });
      await this.event(tx, o.id, 'order.progress', 'SELLER', user.id, body.stage);
      await this.audit(tx, ctx, user, 'order.progress_posted', o.id, meta, {
        progress_id: u.id,
        stage: body.stage,
        photo: !!f,
      });
      await this.tellBuyer(tx, o, 'order.progress', { stage: body.stage });
      return u;
    });
    if (!created) throw new ApiError('VALIDATION_FAILED', 'file.infected', { file: 'infected' });
  }

  /** A progress photo, for either party of the order; audited. */
  async progressPhoto(
    user: User,
    side: 'buyer' | 'seller',
    ws: string,
    id: string,
    progressId: string,
    meta: RequestMeta,
  ) {
    const ctx = await loadWorkspaceContext(
      this.prisma,
      user.id,
      ws,
      side === 'buyer' ? 'BUYER' : 'SELLER',
    );
    requireRole(ctx, side === 'buyer' ? 'buyer.orders.read' : 'seller.orders.read');
    assertUuid(id);
    assertUuid(progressId);
    const u = await this.prisma.orderProgressUpdate.findFirst({
      where: {
        id: progressId,
        order: {
          id,
          ...(side === 'buyer'
            ? { buyerWorkspaceId: ctx.workspace.id }
            : { sellerWorkspaceId: ctx.workspace.id }),
        },
      },
    });
    if (!u?.photoFileId) throw new ApiError('NOT_FOUND', 'common.not_found');
    const out = await this.attachments.stream(u.photoFileId);
    await writeAudit(this.prisma, {
      actorId: user.id,
      actorType: 'user',
      action: 'order.progress_photo_downloaded',
      resourceType: 'file',
      resourceId: u.photoFileId,
      companyId: ctx.company.id,
      details: { order_id: id, progress_id: progressId },
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return out;
  }

  /**
   * FD-09: the supplier accepts or declines a buyer's cancellation of custom or made-to-order
   * goods. Accepting only requests the full refund; finance still approves it, so nothing is
   * refunded automatically. Declining lets fulfilment continue.
   */
  async decideBuyerCancel(
    user: User,
    ws: string,
    id: string,
    body: z.infer<typeof buyerCancelDecisionRequest>,
    meta: RequestMeta,
  ) {
    const ctx = await this.seller(user, ws);
    await this.prisma.$transaction(async (tx) => {
      const o = await lockScopedOrder(tx, id, { sellerWorkspaceId: ctx.workspace.id });
      if (o.buyerCancelState !== 'SUPPLIER_REVIEW')
        throw new ApiError('CONFLICT', 'order.invalid_transition');
      if (o.state !== 'CONFIRMED' && o.state !== 'PROCESSING')
        throw new ApiError('CONFLICT', 'order.invalid_transition');
      const now = new Date();
      if (body.accept) await assertNothingShipped(tx, o.id);
      if (body.accept) {
        const { refund, amount } = await this.requestFullRefund(
          tx,
          o,
          user.id,
          `Buyer cancellation accepted by the supplier: ${o.buyerCancelReason ?? ''}`.trim(),
          'buyer',
        );
        await tx.order.update({
          where: { id: o.id },
          data: {
            buyerCancelState: 'REFUND_REVIEW',
            buyerCancelDecidedAt: now,
            buyerCancelDecisionReason: body.reason ?? null,
            version: { increment: 1 },
          },
        });
        await recomputeSettlement(tx, o.id);
        await this.event(tx, o.id, 'order.buyer_cancel_accepted', 'SELLER', user.id, body.reason);
        await this.audit(tx, ctx, user, 'order.buyer_cancel_accepted', o.id, meta, {
          refund_id: refund.id,
          amount_fils: amount.toString(),
        });
        await this.tellBuyer(tx, o, 'order.cancel_refund_review');
      } else {
        await tx.order.update({
          where: { id: o.id },
          data: {
            buyerCancelState: 'DECLINED',
            buyerCancelDecidedAt: now,
            buyerCancelDecisionReason: body.reason ?? null,
            version: { increment: 1 },
          },
        });
        await this.event(tx, o.id, 'order.buyer_cancel_declined', 'SELLER', user.id, body.reason);
        await this.audit(tx, ctx, user, 'order.buyer_cancel_declined', o.id, meta);
        await this.tellBuyer(tx, o, 'order.cancel_declined');
      }
    });
  }

  // ---------------------------------------------------------------- buyer

  /**
   * FD-09: the buyer asks to cancel a paid order before dispatch. Ready-stock orders go straight to
   * refund review (a full refund that finance approves). Custom or made-to-order goods (quote
   * orders) go to the supplier first and are never refunded
   * automatically. One request per order.
   */
  async requestCancel(
    user: User,
    ws: string,
    id: string,
    body: z.infer<typeof buyerCancelRequest>,
    meta: RequestMeta,
  ) {
    const ctx = await this.buyer(user, ws);
    await this.prisma.$transaction(async (tx) => {
      const o = await lockScopedOrder(tx, id, { buyerWorkspaceId: ctx.workspace.id });
      if (o.state === 'AWAITING_PAYMENT') throw new ApiError('CONFLICT', 'order.not_paid');
      if (o.state !== 'CONFIRMED' && o.state !== 'PROCESSING')
        throw new ApiError('CONFLICT', 'order.cancel_after_dispatch');
      if (cancellationPending(o)) throw new ApiError('CONFLICT', 'order.cancellation_pending');
      if (o.buyerCancelState) throw new ApiError('CONFLICT', 'order.cancel_already_requested');
      await assertNothingShipped(tx, o.id);
      const custom = await isCustomOrder(tx, o);
      const now = new Date();
      const base = {
        buyerCancelRequestedAt: now,
        buyerCancelRequestedById: user.id,
        buyerCancelReason: body.reason,
        buyerCancelCustom: custom,
        version: { increment: 1 },
      };
      if (custom) {
        await tx.order.update({
          where: { id: o.id },
          data: { ...base, buyerCancelState: 'SUPPLIER_REVIEW' },
        });
        await this.event(tx, o.id, 'order.buyer_cancel_requested', 'BUYER', user.id, body.reason);
        await this.audit(tx, ctx, user, 'order.buyer_cancel_requested', o.id, meta, {
          custom: true,
        });
      } else {
        const { refund, amount } = await this.requestFullRefund(
          tx,
          o,
          user.id,
          `Buyer cancellation: ${body.reason}`,
          'buyer',
        );
        await tx.order.update({
          where: { id: o.id },
          data: { ...base, buyerCancelState: 'REFUND_REVIEW' },
        });
        await recomputeSettlement(tx, o.id);
        await this.event(tx, o.id, 'order.buyer_cancel_requested', 'BUYER', user.id, body.reason);
        await this.audit(tx, ctx, user, 'order.buyer_cancel_requested', o.id, meta, {
          custom: false,
          refund_id: refund.id,
          amount_fils: amount.toString(),
        });
      }
      await notify(
        tx,
        await workspaceUsers(tx, o.sellerWorkspaceId, SELLER_NOTIFY),
        custom ? 'order.buyer_cancel_review' : 'order.buyer_cancel_requested',
        { order_id: o.id, order_number: o.number },
        {
          path: `/app/seller/${o.sellerWorkspaceId}/orders/${o.id}`,
          webOrigin: this.env.WEB_ORIGIN,
        },
      );
    });
  }

  /** Buyer receipt (T25/T26): only a buyer member can complete; the seller never can. */
  async confirmReceipt(user: User, ws: string, id: string, meta: RequestMeta) {
    const ctx = await this.buyer(user, ws);
    await this.prisma.$transaction(async (tx) => {
      const o = await lockScopedOrder(tx, id, { buyerWorkspaceId: ctx.workspace.id });
      if (o.state !== 'DISPATCHED' && o.state !== 'DELIVERED')
        throw new ApiError('CONFLICT', 'order.invalid_transition');
      const now = new Date();
      await tx.order.update({
        where: { id: o.id },
        data: { state: 'COMPLETED', completedAt: now, version: { increment: 1 } },
      });
      // Receipt verifies delivery if proof did not already; it never shortens the window (C-02).
      await verifyDelivery(tx, o, now, 'BUYER_CONFIRMED', this.env.DISPUTE_WINDOW_DAYS);
      await this.event(tx, o.id, 'order.completed', 'BUYER', user.id);
      // Payout eligibility waits for the end of the dispute window (C-01); a provider payout
      // event marks it paid (T25).
      await recomputeSettlement(tx, o.id, now);
      await this.audit(tx, ctx, user, 'order.receipt_confirmed', o.id, meta);
      await notify(
        tx,
        await workspaceUsers(tx, o.sellerWorkspaceId, SELLER_NOTIFY),
        'order.completed',
        { order_id: o.id, order_number: o.number },
        {
          path: `/app/seller/${o.sellerWorkspaceId}/orders/${o.id}`,
          webOrigin: this.env.WEB_ORIGIN,
        },
      );
    });
  }

  /** One review per completed order (T39), by a buyer member; ratings are never edited. */
  async review(
    user: User,
    ws: string,
    id: string,
    body: z.infer<typeof reviewCreateRequest>,
    meta: RequestMeta,
  ) {
    const ctx = await this.buyer(user, ws);
    try {
      await this.prisma.$transaction(async (tx) => {
        const o = await lockScopedOrder(tx, id, { buyerWorkspaceId: ctx.workspace.id });
        if (o.state !== 'COMPLETED') throw new ApiError('CONFLICT', 'review.not_completed');
        if (await tx.review.count({ where: { orderId: o.id } }))
          throw new ApiError('CONFLICT', 'review.exists');
        await tx.review.create({
          data: {
            orderId: o.id,
            buyerWorkspaceId: o.buyerWorkspaceId,
            sellerWorkspaceId: o.sellerWorkspaceId,
            authorId: user.id,
            rating: body.rating,
            comment: body.comment ?? null,
          },
        });
        await this.audit(tx, ctx, user, 'review.created', o.id, meta, { rating: body.rating });
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new ApiError('CONFLICT', 'review.exists');
      throw e;
    }
  }

  // ---------------------------------------------------------------- reviews (public and admin)

  /** Published reviews of a public storefront (caller has already checked it is public). */
  /** Public storefront reviews. Buyer identities are not disclosed publicly (P5-6). */
  async storefrontReviews(sellerWorkspaceId: string) {
    const where = { sellerWorkspaceId, state: 'PUBLISHED' as const };
    const [agg, rows] = await Promise.all([
      this.prisma.review.aggregate({ where, _avg: { rating: true }, _count: { _all: true } }),
      this.prisma.review.findMany({ where, orderBy: { createdAt: 'desc' }, take: 10 }),
    ]);
    return {
      average: agg._avg.rating === null ? null : Math.round(agg._avg.rating * 10) / 10,
      count: agg._count._all,
      items: rows.map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        buyer_company_name: null,
        created_at: r.createdAt.toISOString(),
      })),
    };
  }

  async adminReviews(q: z.infer<typeof reviewListQuery>) {
    const offset = decodeOffset(q.cursor);
    const rows = await this.prisma.review.findMany({
      where: q.state ? { state: q.state } : {},
      include: { order: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: offset,
      take: PAGE + 1,
    });
    const names = await companyNames(
      this.prisma,
      rows.flatMap((r) => [r.order.buyerCompanyId, r.order.sellerCompanyId]),
    );
    return {
      items: rows.slice(0, PAGE).map((r) => ({
        id: r.id,
        rating: r.rating,
        comment: r.comment,
        buyer_company_name: names.get(r.order.buyerCompanyId) ?? '',
        seller_company_name: names.get(r.order.sellerCompanyId) ?? '',
        order_id: r.orderId,
        order_number: r.order.number,
        state: r.state,
        hidden_reason: r.hiddenReason,
        created_at: r.createdAt.toISOString(),
      })),
      next: rows.length > PAGE ? encodeOffset(offset + PAGE) : null,
    };
  }

  /** Moderation hides or restores a review; it can never change the rating or text. */
  async moderateReview(
    admin: User,
    id: string,
    hide: boolean,
    body: z.infer<typeof reviewHideRequest>,
    meta: RequestMeta,
  ) {
    assertUuid(id);
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.review.findUnique({ where: { id } });
      if (!r) throw new ApiError('NOT_FOUND', 'common.not_found');
      if ((r.state === 'HIDDEN') === hide) throw new ApiError('CONFLICT', 'review.no_change');
      await tx.review.update({
        where: { id },
        data: hide
          ? { state: 'HIDDEN', hiddenReason: body.reason, hiddenById: admin.id }
          : { state: 'PUBLISHED', hiddenReason: null, hiddenById: null },
      });
      await writeAudit(tx, {
        actorId: admin.id,
        actorType: 'admin',
        action: hide ? 'review.hidden' : 'review.restored',
        resourceType: 'review',
        resourceId: id,
        reason: body.reason,
        requestId: meta.requestId,
        ip: meta.ip,
      });
    });
  }
}
