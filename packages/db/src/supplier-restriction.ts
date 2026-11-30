import type { Prisma } from '@prisma/client';
import { writeAudit } from './audit';
import { openCase } from './commerce-shared';
import { recomputeSettlement } from './settlement';

/**
 * Phase 9A (P0-01): a suspended or restricted supplier receives no payout.
 *
 * When a supplier company is suspended (compliance suspension by an admin, licence expiry, or an
 * approved closure), in the same transaction as the status change and after the company row is
 * locked:
 * - every unsettled order of the supplier gets an automatic SUPPLIER_SUSPENDED settlement hold;
 * - payouts not yet sent to the provider (PROPOSED, REQUESTED, APPROVED) are cancelled (state
 *   REJECTED with a recorded system reason) and their orders return to eligibility checks, where
 *   the hold keeps them HELD;
 * - a payout already submitted to the provider (PENDING) cannot be recalled by the platform. It is
 *   never described as cancelled: a PAYOUT_SUPPLIER_RESTRICTED reconciliation case is opened so
 *   finance can follow it up with the provider, and its orders are held if the payout fails.
 *
 * Suspension never releases, transfers or refunds funds. Refunds to buyers stay manageable.
 * Reactivation leaves the holds in place; only a finance approver can release them afterwards.
 */

type TxClient = Prisma.TransactionClient;

export type SupplierRestrictionTrigger = 'compliance_suspension' | 'licence_expired' | 'closure';

export type SupplierRestrictionResult = {
  holds_placed: number;
  orders_checked: number;
  payouts_cancelled: string[];
  payouts_with_provider: string[];
};

/** Unsettled, confirmed, not-cancelled orders of a supplier company, locked in id order. */
async function lockUnsettledOrders(tx: TxClient, companyId: string): Promise<string[]> {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM orders
     WHERE seller_company_id = ${companyId}::uuid
       AND confirmed_at IS NOT NULL
       AND settlement_state <> 'PAID_OUT'
       AND state <> 'CANCELLED'
     ORDER BY id FOR UPDATE`;
  return rows.map((r) => r.id);
}

/**
 * Apply P0-01 settlement restrictions. The caller must already hold the company row lock
 * (SELECT ... FOR UPDATE) and change the company status in the same transaction.
 */
export async function restrictSupplierSettlement(
  tx: TxClient,
  input: {
    companyId: string;
    actorId: string | null;
    trigger: SupplierRestrictionTrigger;
    reason: string;
    requestId?: string | null;
    ip?: string | null;
    now?: Date;
  },
): Promise<SupplierRestrictionResult> {
  const now = input.now ?? new Date();
  const holdReason = `Supplier ${input.trigger.replace('_', ' ')}: ${input.reason}`.slice(0, 1000);
  const orderIds = await lockUnsettledOrders(tx, input.companyId);
  let holdsPlaced = 0;
  for (const orderId of orderIds) {
    const existing = await tx.orderHold.count({
      where: { orderId, kind: 'SUPPLIER_SUSPENDED', releasedAt: null },
    });
    if (existing) continue;
    await tx.orderHold.create({
      data: {
        orderId,
        kind: 'SUPPLIER_SUSPENDED',
        reason: holdReason,
        placedById: input.actorId,
        placedAt: now,
      },
    });
    holdsPlaced++;
  }

  const payouts = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM payouts
     WHERE seller_company_id = ${input.companyId}::uuid
       AND state IN ('PROPOSED', 'REQUESTED', 'APPROVED', 'PENDING')
     ORDER BY id FOR UPDATE`;
  const cancelled: string[] = [];
  const withProvider: string[] = [];
  for (const { id } of payouts) {
    const p = await tx.payout.findUniqueOrThrow({ where: { id }, include: { allocations: true } });
    const allocated = p.allocations.map((a) => a.orderId);
    if (p.state === 'PENDING') {
      withProvider.push(p.id);
      const open = await tx.reconciliationCase.count({
        where: {
          kind: 'PAYOUT_SUPPLIER_RESTRICTED',
          state: 'OPEN',
          details: { path: ['payout_id'], equals: p.id },
        },
      });
      if (!open)
        await openCase(
          tx,
          'PAYOUT_SUPPLIER_RESTRICTED',
          {},
          {
            payout_id: p.id,
            payout_number: p.number,
            amount_fils: p.amountFils.toString(),
            provider_ref: p.providerRef,
            seller_company_id: input.companyId,
            trigger: input.trigger,
            submitted_at: p.submittedAt?.toISOString() ?? null,
          },
        );
      await writeAudit(tx, {
        actorId: input.actorId,
        actorType: input.actorId ? 'admin' : 'system',
        action: 'payout.supplier_restricted_after_submission',
        resourceType: 'payout',
        resourceId: p.id,
        companyId: input.companyId,
        reason: input.reason,
        details: { trigger: input.trigger, orders: allocated.length },
        requestId: input.requestId ?? null,
        ip: input.ip ?? null,
      });
      continue;
    }
    await tx.payout.update({
      where: { id: p.id },
      data: {
        state: 'REJECTED',
        approvedById: input.actorId,
        decisionReason: `supplier_restricted:${input.trigger}`,
      },
    });
    await tx.order.updateMany({
      where: { id: { in: allocated }, settlementState: 'IN_PAYOUT' },
      data: { settlementState: 'NOT_ELIGIBLE' },
    });
    cancelled.push(p.id);
    await writeAudit(tx, {
      actorId: input.actorId,
      actorType: input.actorId ? 'admin' : 'system',
      action: 'payout.cancelled_supplier_restricted',
      resourceType: 'payout',
      resourceId: p.id,
      companyId: input.companyId,
      reason: input.reason,
      details: {
        trigger: input.trigger,
        previous_state: p.state,
        amount_fils: p.amountFils.toString(),
        orders: allocated.length,
      },
      requestId: input.requestId ?? null,
      ip: input.ip ?? null,
    });
  }
  for (const orderId of orderIds) await recomputeSettlement(tx, orderId, now);

  await writeAudit(tx, {
    actorId: input.actorId,
    actorType: input.actorId ? 'admin' : 'system',
    action: 'company.settlement_restricted',
    resourceType: 'company',
    resourceId: input.companyId,
    companyId: input.companyId,
    reason: input.reason,
    details: {
      trigger: input.trigger,
      orders_checked: orderIds.length,
      holds_placed: holdsPlaced,
      payouts_cancelled: cancelled.length,
      payouts_with_provider: withProvider.length,
    },
    requestId: input.requestId ?? null,
    ip: input.ip ?? null,
  });
  return {
    holds_placed: holdsPlaced,
    orders_checked: orderIds.length,
    payouts_cancelled: cancelled,
    payouts_with_provider: withProvider,
  };
}

/**
 * Reactivation (P0-01): recompute the supplier's unsettled orders. SUPPLIER_SUSPENDED holds stay
 * active, so those orders remain HELD until a finance approver releases each hold. Returns the
 * number of holds still active, for the audit record.
 */
export async function recheckSupplierAfterReactivation(
  tx: TxClient,
  companyId: string,
  now: Date = new Date(),
): Promise<{ active_supplier_holds: number }> {
  const orderIds = await lockUnsettledOrders(tx, companyId);
  for (const orderId of orderIds) await recomputeSettlement(tx, orderId, now);
  const active = await tx.orderHold.count({
    where: {
      kind: 'SUPPLIER_SUSPENDED',
      releasedAt: null,
      order: { sellerCompanyId: companyId },
    },
  });
  return { active_supplier_holds: active };
}
