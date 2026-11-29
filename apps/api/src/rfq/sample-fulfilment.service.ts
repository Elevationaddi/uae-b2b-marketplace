import { Inject, Injectable } from '@nestjs/common';
import {
  hasCapability,
  type Capability,
  type MembershipRole,
  type SampleFulfilmentView,
  type WorkspaceKind,
  sampleCancelRequest,
  sampleDispatchRequest,
} from '@app/contracts';
import type { AppEnv } from '@app/config';
import { writeAudit, type PrismaClient, type SampleFulfilment, type Tx, type User } from '@app/db';
import type { z } from 'zod';
import { assertUuid } from '../catalog/access';
import { ApiError } from '../common/api-error';
import type { RequestMeta } from '../common/request-context';
import { APP_ENV, PRISMA } from '../infra/tokens';
import {
  BUYER_ACTING_ROLES,
  SELLER_ACTING_ROLES,
  loadWorkspaceContext,
  type WorkspaceContext,
} from './access';
import { notify, workspaceRecipients } from './notify';
import { rfqEvent } from './rfq-common';

/**
 * Free sample awards (founder review 2026-11-29). A free sample with no delivery charge has
 * nothing to pay, so no order or checkout exists (P8-21), but its fulfilment is still recorded
 * and audited: the supplier dispatches it (carrier, optional tracking) or makes it ready for
 * collection (instructions shown to the buyer), the buyer confirms receipt, or the supplier
 * cancels with a reason. Like orders, these actions check the role only, not current trading
 * eligibility, so an awarded sample can still be completed.
 */
const roleCan = (ctx: WorkspaceContext, cap: Capability) =>
  hasCapability(
    ctx.workspace.kind as WorkspaceKind,
    ctx.membership.role as MembershipRole,
    true,
    cap,
  );

export function sampleView(
  f: SampleFulfilment,
  side: 'buyer' | 'seller',
  ctx: WorkspaceContext,
): SampleFulfilmentView {
  const ship = side === 'seller' && roleCan(ctx, 'seller.inventory.ship');
  const act = side === 'buyer' && roleCan(ctx, 'buyer.orders.act');
  return {
    state: f.state as SampleFulfilmentView['state'],
    method: f.method as SampleFulfilmentView['method'],
    carrier: f.carrier,
    tracking_code: f.trackingCode,
    collection_instructions: f.collectionInstructions,
    cancel_reason: f.cancelReason,
    dispatched_at: f.dispatchedAt?.toISOString() ?? null,
    received_at: f.receivedAt?.toISOString() ?? null,
    cancelled_at: f.cancelledAt?.toISOString() ?? null,
    can_dispatch: ship && f.state === 'AWAITING_DISPATCH',
    can_confirm_received: act && (f.state === 'DISPATCHED' || f.state === 'READY_FOR_COLLECTION'),
    can_cancel: ship && f.state === 'AWAITING_DISPATCH',
  };
}

@Injectable()
export class SampleFulfilmentService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  /** The fulfilment of this RFQ as seen by one workspace; 404 for anyone else. */
  private async locate(tx: Tx, rfqId: string, ctx: WorkspaceContext, side: 'buyer' | 'seller') {
    assertUuid(rfqId);
    // Row lock: concurrent actions on the same sample are serialised.
    const rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM sample_fulfilments WHERE rfq_id = ${rfqId}::uuid FOR UPDATE`;
    const f = rows[0]
      ? await tx.sampleFulfilment.findUnique({
          where: { id: rows[0].id },
          include: { rfq: { select: { number: true } } },
        })
      : null;
    const mine =
      f &&
      (side === 'buyer'
        ? f.buyerWorkspaceId === ctx.workspace.id
        : f.sellerWorkspaceId === ctx.workspace.id);
    if (!f || !mine) throw new ApiError('NOT_FOUND', 'common.not_found');
    return f;
  }

  private async record(
    tx: Tx,
    f: SampleFulfilment & { rfq: { number: string } },
    user: User,
    side: 'BUYER' | 'SELLER',
    kind: string,
    reason: string | null,
    meta: RequestMeta,
  ) {
    await rfqEvent(tx, {
      rfqId: f.rfqId,
      quoteId: f.quoteId,
      kind,
      actorSide: side,
      actorId: user.id,
      reason,
    });
    await writeAudit(tx, {
      actorId: user.id,
      actorType: 'user',
      action: kind,
      resourceType: 'sample_fulfilment',
      resourceId: f.id,
      reason,
      details: { rfq_id: f.rfqId, rfq_number: f.rfq.number },
      requestId: meta.requestId,
      ip: meta.ip,
    });
  }

  async dispatch(
    user: User,
    ws: string,
    rfqId: string,
    b: z.infer<typeof sampleDispatchRequest>,
    meta: RequestMeta,
  ): Promise<SampleFulfilmentView> {
    const ctx = await loadWorkspaceContext(this.prisma, user.id, ws, 'SELLER');
    if (!roleCan(ctx, 'seller.inventory.ship')) throw new ApiError('FORBIDDEN', 'common.forbidden');
    const f = await this.prisma.$transaction(async (tx) => {
      const cur = await this.locate(tx, rfqId, ctx, 'seller');
      if (cur.state !== 'AWAITING_DISPATCH') throw new ApiError('CONFLICT', 'sample.not_awaiting');
      const collection = b.method === 'COLLECTION';
      const next = await tx.sampleFulfilment.update({
        where: { id: cur.id },
        data: {
          state: collection ? 'READY_FOR_COLLECTION' : 'DISPATCHED',
          method: b.method,
          carrier: collection ? null : (b.carrier ?? null),
          trackingCode: collection ? null : (b.tracking_code ?? null),
          collectionInstructions: collection ? (b.collection_instructions ?? null) : null,
          dispatchedAt: new Date(),
        },
      });
      const kind = collection ? 'sample.ready_for_collection' : 'sample.dispatched';
      await this.record(tx, cur, user, 'SELLER', kind, null, meta);
      await notify(
        tx,
        await workspaceRecipients(tx, cur.buyerWorkspaceId, BUYER_ACTING_ROLES),
        collection ? 'quote.sample_ready' : 'quote.sample_dispatched',
        { rfq_id: cur.rfqId, rfq_number: cur.rfq.number },
        {
          path: `/app/buyer/${cur.buyerWorkspaceId}/rfqs/${cur.rfqId}`,
          webOrigin: this.env.WEB_ORIGIN,
        },
      );
      return next;
    });
    return sampleView(f, 'seller', ctx);
  }

  async cancel(
    user: User,
    ws: string,
    rfqId: string,
    b: z.infer<typeof sampleCancelRequest>,
    meta: RequestMeta,
  ): Promise<SampleFulfilmentView> {
    const ctx = await loadWorkspaceContext(this.prisma, user.id, ws, 'SELLER');
    if (!roleCan(ctx, 'seller.inventory.ship')) throw new ApiError('FORBIDDEN', 'common.forbidden');
    const f = await this.prisma.$transaction(async (tx) => {
      const cur = await this.locate(tx, rfqId, ctx, 'seller');
      if (cur.state !== 'AWAITING_DISPATCH') throw new ApiError('CONFLICT', 'sample.not_awaiting');
      const next = await tx.sampleFulfilment.update({
        where: { id: cur.id },
        data: { state: 'CANCELLED', cancelReason: b.reason, cancelledAt: new Date() },
      });
      await this.record(tx, cur, user, 'SELLER', 'sample.cancelled', b.reason, meta);
      await notify(
        tx,
        await workspaceRecipients(tx, cur.buyerWorkspaceId, BUYER_ACTING_ROLES),
        'quote.sample_cancelled',
        { rfq_id: cur.rfqId, rfq_number: cur.rfq.number },
        {
          path: `/app/buyer/${cur.buyerWorkspaceId}/rfqs/${cur.rfqId}`,
          webOrigin: this.env.WEB_ORIGIN,
        },
      );
      return next;
    });
    return sampleView(f, 'seller', ctx);
  }

  async received(
    user: User,
    ws: string,
    rfqId: string,
    meta: RequestMeta,
  ): Promise<SampleFulfilmentView> {
    const ctx = await loadWorkspaceContext(this.prisma, user.id, ws, 'BUYER');
    if (!roleCan(ctx, 'buyer.orders.act')) throw new ApiError('FORBIDDEN', 'common.forbidden');
    const f = await this.prisma.$transaction(async (tx) => {
      const cur = await this.locate(tx, rfqId, ctx, 'buyer');
      if (cur.state !== 'DISPATCHED' && cur.state !== 'READY_FOR_COLLECTION')
        throw new ApiError('CONFLICT', 'sample.not_sent');
      const next = await tx.sampleFulfilment.update({
        where: { id: cur.id },
        data: { state: 'RECEIVED', receivedAt: new Date() },
      });
      await this.record(tx, cur, user, 'BUYER', 'sample.received', null, meta);
      await notify(
        tx,
        await workspaceRecipients(tx, cur.sellerWorkspaceId, SELLER_ACTING_ROLES),
        'quote.sample_received',
        { rfq_id: cur.rfqId, rfq_number: cur.rfq.number },
        {
          path: `/app/seller/${cur.sellerWorkspaceId}/rfqs/${cur.rfqId}`,
          webOrigin: this.env.WEB_ORIGIN,
        },
      );
      return next;
    });
    return sampleView(f, 'buyer', ctx);
  }
}
