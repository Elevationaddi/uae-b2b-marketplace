import { randomUUID } from 'node:crypto';
import type { PaymentEvent, Prisma, PrismaClient } from '@prisma/client';
import { writeAudit } from './audit';
import type { PspEvent } from './commerce';
import { notifyWorkspace, openCase } from './commerce-shared';
import { recomputeSettlement } from './settlement';

/**
 * Phase 9C (P0-06): card chargebacks reported by the payment provider.
 *
 * - `chargeback.opened`: the provider has taken the disputed amount back. It is split across the
 *   checkout's orders in proportion to what is left of each (after refunds), and within an order
 *   between the supplier's share and the platform commission in the order's own proportion. Every
 *   affected order is held (`chargeback_open`), payouts not yet sent to the provider that contain
 *   such an order are cancelled, and the funds move from provider clearing to "chargebacks
 *   pending" in the ledger.
 * - `chargeback.won`: the funds come back; the hold ends.
 * - `chargeback.lost`: the loss is final. For an order not yet paid out, the supplier's share is
 *   no longer payable. For an order already paid out (or with its payout already at the
 *   provider), the supplier's share becomes a supplier recovery, deducted from later payouts or
 *   settled by finance. The platform bears its commission share in both cases.
 *
 * Provisional liability rule (decision P9-6, needs the founder and the supplier agreement): the
 * supplier bears its share and the platform its commission. Sandbox events only: no real provider
 * is connected.
 */

type TxClient = Prisma.TransactionClient;
type Result = { status: 'PROCESSED' | 'IGNORED' | 'QUARANTINED'; error: string | null };
const done = (status: Result['status'], error: string | null = null): Result => ({ status, error });

const SELLER_FINANCE_ROLES = ['OWNER', 'FINANCE'] as const;
const PRE_PROVIDER = ['PROPOSED', 'REQUESTED', 'APPROVED'] as const;

type ChargebackData = {
  session_id?: string;
  chargeback_id?: string;
  reason_code?: string;
};

async function nextNumber(tx: TxClient, seq: 'chargeback' | 'supplier_recovery') {
  const r =
    seq === 'chargeback'
      ? await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('chargeback_number_seq') AS n`
      : await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('supplier_recovery_number_seq') AS n`;
  return `${seq === 'chargeback' ? 'CBK' : 'REC'}-${String(r[0]!.n).padStart(6, '0')}`;
}

/** Largest-remainder split of `total` in proportion to `weights` (integers, sum > 0). */
export function splitProRata(total: bigint, weights: bigint[]): bigint[] {
  const sum = weights.reduce((a, b) => a + b, 0n);
  if (sum <= 0n) return weights.map(() => 0n);
  const base = weights.map((w) => (total * w) / sum);
  let left = total - base.reduce((a, b) => a + b, 0n);
  const order = weights
    .map((w, i) => ({ i, rem: (total * w) % sum }))
    .sort((a, b) => (b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : a.i - b.i));
  for (const { i } of order) {
    if (left === 0n) break;
    base[i]! += 1n;
    left -= 1n;
  }
  return base;
}

/** Called by processPaymentEvent (event row locked, inside its transaction). */
export async function processChargebackEvent(tx: TxClient, ev: PaymentEvent): Promise<Result> {
  const data = ((ev.payload as { data?: ChargebackData }).data ?? {}) as ChargebackData;
  const ref = data.chargeback_id;
  if (!ev.providerRef || !ref) return done('QUARANTINED', 'missing_reference');
  if (ev.type === 'chargeback.opened') return opened(tx, ev, ref, data.reason_code ?? 'unknown');
  if (ev.type === 'chargeback.won' || ev.type === 'chargeback.lost')
    return decided(tx, ev, ref, ev.type === 'chargeback.won' ? 'WON' : 'LOST');
  return done('IGNORED', 'unsupported_type');
}

async function opened(
  tx: TxClient,
  ev: PaymentEvent,
  ref: string,
  reasonCode: string,
): Promise<Result> {
  await tx.$queryRaw`SELECT id FROM payments WHERE provider = ${ev.provider} AND provider_ref = ${ev.providerRef} FOR UPDATE`;
  const payment = await tx.payment.findFirst({
    where: { provider: ev.provider, providerRef: ev.providerRef! },
  });
  if (!payment) {
    await openCase(
      tx,
      'UNKNOWN_REFERENCE',
      { paymentEventId: ev.id },
      { provider_ref: ev.providerRef, event_id: ev.eventId, event_type: ev.type },
    );
    return done('QUARANTINED', 'unknown_reference');
  }
  const existing = await tx.chargeback.findUnique({
    where: { provider_providerRef: { provider: ev.provider, providerRef: ref } },
  });
  if (existing) return done('IGNORED', 'chargeback_exists');

  const refunded = await tx.refund.aggregate({
    where: { paymentId: payment.id, state: 'SUCCEEDED' },
    _sum: { amountFils: true },
  });
  const disputed = await tx.chargeback.aggregate({
    where: { paymentId: payment.id, state: { in: ['OPEN', 'LOST'] } },
    _sum: { amountFils: true },
  });
  const available =
    payment.amountFils - (refunded._sum.amountFils ?? 0n) - (disputed._sum.amountFils ?? 0n);
  const captured = ['CAPTURED', 'PARTIALLY_REFUNDED'].includes(payment.state);
  if (
    !captured ||
    ev.currency !== payment.currency ||
    !ev.amountFils ||
    ev.amountFils <= 0n ||
    ev.amountFils > available
  ) {
    await openCase(
      tx,
      'AMOUNT_MISMATCH',
      { checkoutId: payment.checkoutId, paymentId: payment.id, paymentEventId: ev.id },
      {
        event_type: ev.type,
        chargeback_id: ref,
        payment_state: payment.state,
        available_fils: available.toString(),
        received_fils: ev.amountFils?.toString() ?? null,
        received_currency: ev.currency,
      },
    );
    return done('QUARANTINED', 'chargeback_amount_invalid');
  }
  const amount = ev.amountFils;

  // Lock the checkout's orders in id order and split by what is left of each.
  const orderIds = (
    await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM orders WHERE checkout_id = ${payment.checkoutId}::uuid ORDER BY id FOR UPDATE`
  ).map((r) => r.id);
  const orders = await tx.order.findMany({
    where: { id: { in: orderIds } },
    orderBy: { id: 'asc' },
  });
  const left: bigint[] = [];
  const commissionLeft: bigint[] = [];
  for (const o of orders) {
    const r = await tx.refund.aggregate({
      where: { orderId: o.id, state: 'SUCCEEDED' },
      _sum: { amountFils: true, commissionFils: true },
    });
    const prior = await tx.chargebackAllocation.aggregate({
      where: { orderId: o.id, chargeback: { state: { in: ['OPEN', 'LOST'] } } },
      _sum: { amountFils: true, commissionFils: true },
    });
    left.push(maxZero(o.totalFils - (r._sum.amountFils ?? 0n) - (prior._sum.amountFils ?? 0n)));
    commissionLeft.push(
      maxZero(o.commissionFils - (r._sum.commissionFils ?? 0n) - (prior._sum.commissionFils ?? 0n)),
    );
  }
  const shares = splitProRata(amount, left);
  const now = new Date();
  const cb = await tx.chargeback.create({
    data: {
      number: await nextNumber(tx, 'chargeback'),
      paymentId: payment.id,
      checkoutId: payment.checkoutId,
      provider: ev.provider,
      providerRef: ref,
      amountFils: amount,
      currency: payment.currency,
      reasonCode: reasonCode.slice(0, 60),
      openedAt: now,
    },
  });
  const affected: typeof orders = [];
  for (let i = 0; i < orders.length; i++) {
    const share = shares[i]!;
    if (share <= 0n) continue;
    const o = orders[i]!;
    const commission = left[i]! > 0n ? minBig((share * commissionLeft[i]!) / left[i]!, share) : 0n;
    await tx.chargebackAllocation.create({
      data: {
        chargebackId: cb.id,
        orderId: o.id,
        sellerWorkspaceId: o.sellerWorkspaceId,
        amountFils: share,
        sellerFils: share - commission,
        commissionFils: commission,
      },
    });
    affected.push(o);
  }

  // Payouts not yet sent to the provider that contain an affected order are cancelled; their
  // orders return to eligibility checks, where the chargeback holds them.
  const payoutIds = (
    await tx.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM payouts p
       WHERE p.id IN (SELECT a.payout_id FROM payout_allocations a
                       WHERE a.order_id = ANY(${affected.map((o) => o.id)}::uuid[]))
         AND p.state IN ('PROPOSED', 'REQUESTED', 'APPROVED')
       ORDER BY p.id FOR UPDATE`
  ).map((r) => r.id);
  for (const id of payoutIds) {
    const p = await tx.payout.findUniqueOrThrow({ where: { id }, include: { allocations: true } });
    if (!(PRE_PROVIDER as readonly string[]).includes(p.state)) continue;
    await tx.payout.update({
      where: { id },
      data: { state: 'REJECTED', decisionReason: `chargeback_opened:${cb.number}` },
    });
    await tx.order.updateMany({
      where: { id: { in: p.allocations.map((a) => a.orderId) }, settlementState: 'IN_PAYOUT' },
      data: { settlementState: 'NOT_ELIGIBLE' },
    });
    await writeAudit(tx, {
      actorType: 'system',
      action: 'payout.cancelled_chargeback',
      resourceType: 'payout',
      resourceId: p.id,
      companyId: p.sellerCompanyId,
      details: { chargeback: cb.number, previous_state: p.state },
    });
    for (const a of p.allocations) await recomputeSettlement(tx, a.orderId, now);
  }

  await tx.ledgerJournal.create({
    data: {
      kind: 'chargeback_opened',
      checkoutId: payment.checkoutId,
      paymentId: payment.id,
      dedupeKey: `chargeback:${cb.id}:opened`,
      memo: `Chargeback ${cb.number} opened (${cb.reasonCode})`,
      entries: {
        create: [
          { account: 'chargebacks_pending', debitFils: amount },
          { account: 'psp_clearing', creditFils: amount },
        ],
      },
    },
  });
  for (const o of affected) {
    await tx.orderEvent.create({
      data: {
        orderId: o.id,
        kind: 'order.chargeback_opened',
        actorSide: 'SYSTEM',
        reason: cb.number,
      },
    });
    await recomputeSettlement(tx, o.id, now);
    await notifyWorkspace(
      tx,
      o.sellerWorkspaceId,
      SELLER_FINANCE_ROLES,
      'order.chargeback_opened',
      {
        order_id: o.id,
        order_number: o.number,
        path: `/app/seller/${o.sellerWorkspaceId}/orders/${o.id}`,
      },
    );
  }
  await writeAudit(tx, {
    actorType: 'system',
    action: 'chargeback.opened',
    resourceType: 'chargeback',
    resourceId: cb.id,
    details: {
      number: cb.number,
      amount_fils: amount.toString(),
      reason_code: cb.reasonCode,
      orders: affected.length,
      payouts_cancelled: payoutIds.length,
    },
  });
  return done('PROCESSED');
}

async function decided(
  tx: TxClient,
  ev: PaymentEvent,
  ref: string,
  outcome: 'WON' | 'LOST',
): Promise<Result> {
  const found = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM chargebacks WHERE provider = ${ev.provider} AND provider_ref = ${ref} FOR UPDATE`;
  if (found.length === 0) {
    await openCase(
      tx,
      'UNKNOWN_REFERENCE',
      { paymentEventId: ev.id },
      { provider_ref: ref, event_id: ev.eventId, event_type: ev.type },
    );
    return done('QUARANTINED', 'unknown_reference');
  }
  const cb = await tx.chargeback.findUniqueOrThrow({
    where: { id: found[0]!.id },
    include: { allocations: true },
  });
  if (cb.state !== 'OPEN') return done('IGNORED', `chargeback_${cb.state.toLowerCase()}`);
  if (ev.amountFils !== cb.amountFils || ev.currency !== cb.currency) {
    await openCase(
      tx,
      'AMOUNT_MISMATCH',
      { checkoutId: cb.checkoutId, paymentId: cb.paymentId, paymentEventId: ev.id },
      {
        event_type: ev.type,
        chargeback_number: cb.number,
        expected_fils: cb.amountFils.toString(),
        received_fils: ev.amountFils?.toString() ?? null,
      },
    );
    return done('QUARANTINED', 'amount_mismatch');
  }
  const now = new Date();
  const orderIds = cb.allocations.map((a) => a.orderId).sort();
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ANY(${orderIds}::uuid[]) ORDER BY id FOR UPDATE`;
  await tx.chargeback.update({ where: { id: cb.id }, data: { state: outcome, decidedAt: now } });

  const entries: Prisma.LedgerEntryCreateWithoutJournalInput[] = [];
  const recoveries: string[] = [];
  if (outcome === 'WON') {
    entries.push(
      { account: 'psp_clearing', debitFils: cb.amountFils },
      { account: 'chargebacks_pending', creditFils: cb.amountFils },
    );
  } else {
    entries.push({ account: 'chargebacks_pending', creditFils: cb.amountFils });
    for (const a of cb.allocations) {
      const o = await tx.order.findUniqueOrThrow({ where: { id: a.orderId } });
      if (a.commissionFils > 0n)
        entries.push({
          account: 'platform_fee_revenue',
          debitFils: a.commissionFils,
          orderId: o.id,
        });
      if (a.sellerFils <= 0n) continue;
      // Paid out, or its payout already with the provider: the supplier owes the share back.
      const withProvider =
        o.settlementState === 'PAID_OUT' ||
        (o.settlementState === 'IN_PAYOUT' &&
          (await tx.payoutAllocation.count({
            where: { orderId: o.id, payout: { state: { in: ['PENDING', 'PAID'] } } },
          })) > 0);
      if (withProvider) {
        const r = await tx.supplierRecovery.create({
          data: {
            number: await nextNumber(tx, 'supplier_recovery'),
            sellerWorkspaceId: o.sellerWorkspaceId,
            sellerCompanyId: o.sellerCompanyId,
            chargebackId: cb.id,
            orderId: o.id,
            amountFils: a.sellerFils,
          },
        });
        recoveries.push(r.number);
        entries.push({
          account: 'supplier_recovery_receivable',
          debitFils: a.sellerFils,
          orderId: o.id,
          sellerWorkspaceId: o.sellerWorkspaceId,
        });
      } else {
        entries.push({
          account: 'seller_payable',
          debitFils: a.sellerFils,
          orderId: o.id,
          sellerWorkspaceId: o.sellerWorkspaceId,
        });
      }
    }
  }
  await tx.ledgerJournal.create({
    data: {
      kind: outcome === 'WON' ? 'chargeback_won' : 'chargeback_lost',
      checkoutId: cb.checkoutId,
      paymentId: cb.paymentId,
      dedupeKey: `chargeback:${cb.id}:${outcome.toLowerCase()}`,
      memo: `Chargeback ${cb.number} ${outcome === 'WON' ? 'won' : 'lost'}`,
      entries: { create: entries },
    },
  });
  const kind = outcome === 'WON' ? 'order.chargeback_won' : 'order.chargeback_lost';
  for (const a of cb.allocations) {
    const o = await tx.order.findUniqueOrThrow({ where: { id: a.orderId } });
    await tx.orderEvent.create({
      data: { orderId: o.id, kind, actorSide: 'SYSTEM', reason: cb.number },
    });
    await recomputeSettlement(tx, o.id, now);
    await notifyWorkspace(tx, o.sellerWorkspaceId, SELLER_FINANCE_ROLES, kind, {
      order_id: o.id,
      order_number: o.number,
      path: `/app/seller/${o.sellerWorkspaceId}/orders/${o.id}`,
    });
  }
  await writeAudit(tx, {
    actorType: 'system',
    action: outcome === 'WON' ? 'chargeback.won' : 'chargeback.lost',
    resourceType: 'chargeback',
    resourceId: cb.id,
    details: { number: cb.number, amount_fils: cb.amountFils.toString(), recoveries },
  });
  return done('PROCESSED');
}

/** Supplier share of lost chargebacks on an order that was not yet paid out (no longer payable). */
export async function lostChargebackSellerFils(tx: TxClient, orderId: string): Promise<bigint> {
  const rows = await tx.chargebackAllocation.findMany({
    where: { orderId, chargeback: { state: 'LOST' } },
    select: { chargebackId: true, sellerFils: true },
  });
  let total = 0n;
  for (const r of rows) {
    const recovery = await tx.supplierRecovery.count({
      where: { chargebackId: r.chargebackId, orderId },
    });
    if (!recovery) total += r.sellerFils;
  }
  return total;
}

export async function orderHasOpenChargeback(tx: TxClient, orderId: string): Promise<boolean> {
  return (
    (await tx.chargebackAllocation.count({ where: { orderId, chargeback: { state: 'OPEN' } } })) > 0
  );
}

/** Amount of a recovery already deducted by payouts in the given states. */
async function appliedFils(
  tx: TxClient,
  recoveryId: string,
  states: ('PROPOSED' | 'REQUESTED' | 'APPROVED' | 'PENDING' | 'PAID')[],
): Promise<bigint> {
  const agg = await tx.payoutRecovery.aggregate({
    where: { recoveryId, payout: { state: { in: states } } },
    _sum: { amountFils: true },
  });
  return agg._sum.amountFils ?? 0n;
}

const LIVE_OR_PAID = ['PROPOSED', 'REQUESTED', 'APPROVED', 'PENDING', 'PAID'] as const;

/**
 * Open recoveries of a supplier workspace and what is still to deduct from each (locked). Used by
 * payout creation to net them against the gross amount.
 */
export async function recoverableForPayout(
  tx: TxClient,
  sellerWorkspaceId: string,
): Promise<{ id: string; left: bigint }[]> {
  const rows = await tx.$queryRaw<{ id: string; amount_fils: bigint }[]>`
    SELECT id, amount_fils FROM supplier_recoveries
     WHERE seller_workspace_id = ${sellerWorkspaceId}::uuid AND state = 'OPEN'
     ORDER BY created_at, id FOR UPDATE`;
  const out: { id: string; left: bigint }[] = [];
  for (const r of rows) {
    const left = r.amount_fils - (await appliedFils(tx, r.id, [...LIVE_OR_PAID]));
    if (left > 0n) out.push({ id: r.id, left });
  }
  return out;
}

/** After a payout is paid: recoveries fully covered by paid payouts are marked recovered. */
export async function settleRecoveriesForPayout(tx: TxClient, payoutId: string, now: Date) {
  const apps = await tx.payoutRecovery.findMany({ where: { payoutId } });
  for (const a of apps) {
    const r = await tx.supplierRecovery.findUniqueOrThrow({ where: { id: a.recoveryId } });
    if (r.state !== 'OPEN') continue;
    if ((await appliedFils(tx, r.id, ['PAID'])) >= r.amountFils)
      await tx.supplierRecovery.update({
        where: { id: r.id },
        data: { state: 'RECOVERED', resolvedAt: now, resolution: 'deducted_from_payouts' },
      });
  }
  return apps.reduce((s, a) => s + a.amountFils, 0n);
}

/**
 * Finance settles what is left of a recovery outside payouts: repaid by the supplier outside the
 * platform, or written off. Refused while a payout that deducts from it is still in progress.
 */
export async function resolveRecovery(
  tx: TxClient,
  input: {
    recoveryId: string;
    outcome: 'RECOVERED_EXTERNALLY' | 'WRITTEN_OFF';
    reason: string;
    actorId: string;
    now?: Date;
  },
): Promise<'ok' | 'not_found' | 'not_open' | 'payout_in_progress'> {
  const now = input.now ?? new Date();
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM supplier_recoveries WHERE id = ${input.recoveryId}::uuid FOR UPDATE`;
  if (!rows.length) return 'not_found';
  const r = await tx.supplierRecovery.findUniqueOrThrow({ where: { id: input.recoveryId } });
  if (r.state !== 'OPEN') return 'not_open';
  if ((await appliedFils(tx, r.id, ['PROPOSED', 'REQUESTED', 'APPROVED', 'PENDING'])) > 0n)
    return 'payout_in_progress';
  const left = r.amountFils - (await appliedFils(tx, r.id, ['PAID']));
  await tx.supplierRecovery.update({
    where: { id: r.id },
    data: {
      state: input.outcome,
      resolution: input.reason,
      resolvedById: input.actorId,
      resolvedAt: now,
    },
  });
  if (left > 0n)
    await tx.ledgerJournal.create({
      data: {
        kind: input.outcome === 'WRITTEN_OFF' ? 'recovery_written_off' : 'recovery_external',
        dedupeKey: `recovery:${r.id}:resolved`,
        memo: `Supplier recovery ${r.number} ${input.outcome === 'WRITTEN_OFF' ? 'written off' : 'repaid outside the platform'}`,
        entries: {
          create: [
            {
              account: input.outcome === 'WRITTEN_OFF' ? 'chargeback_losses' : 'external_receipts',
              debitFils: left,
            },
            {
              account: 'supplier_recovery_receivable',
              creditFils: left,
              orderId: r.orderId,
              sellerWorkspaceId: r.sellerWorkspaceId,
            },
          ],
        },
      },
    });
  return 'ok';
}

// ------------------------------------------------------------------ sandbox provider simulation

/**
 * Sandbox only: the simulated card network opens a chargeback against a captured payment. Queues
 * a signed `chargeback.opened` webhook on the payment's sandbox session; nothing changes until the
 * webhook goes through the normal intake and worker.
 */
export async function openSandboxChargeback(
  prisma: PrismaClient,
  paymentId: string,
  amountFils: bigint,
  reasonCode: string,
): Promise<string | null> {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment || !payment.sandbox) return null;
  const ref = `cb_${randomUUID().replace(/-/g, '')}`;
  await queueSessionEvent(prisma, payment.providerRef, {
    id: `evt_${randomUUID().replace(/-/g, '')}`,
    type: 'chargeback.opened',
    created: new Date().toISOString(),
    data: {
      session_id: payment.providerRef,
      reference: ref,
      amount_fils: amountFils.toString(),
      currency: payment.currency,
      chargeback_id: ref,
      reason_code: reasonCode,
    },
  });
  return ref;
}

/** Sandbox only: the simulated card network decides an open chargeback. */
export async function decideSandboxChargeback(
  prisma: PrismaClient,
  chargebackId: string,
  outcome: 'won' | 'lost',
): Promise<boolean> {
  const cb = await prisma.chargeback.findUnique({
    where: { id: chargebackId },
    include: { payment: true },
  });
  if (!cb || cb.state !== 'OPEN' || !cb.payment.sandbox) return false;
  await queueSessionEvent(prisma, cb.payment.providerRef, {
    id: `evt_${randomUUID().replace(/-/g, '')}`,
    type: outcome === 'won' ? 'chargeback.won' : 'chargeback.lost',
    created: new Date().toISOString(),
    data: {
      session_id: cb.payment.providerRef,
      reference: cb.providerRef,
      amount_fils: cb.amountFils.toString(),
      currency: cb.currency,
      chargeback_id: cb.providerRef,
      reason_code: cb.reasonCode,
    },
  });
  return true;
}

async function queueSessionEvent(prisma: PrismaClient, sessionId: string, event: PspEvent) {
  // Appended in SQL so a concurrent delivery run cannot overwrite it.
  await prisma.$executeRaw`
    UPDATE mock_psp_sessions SET outbox = outbox || ${JSON.stringify([event])}::jsonb, updated_at = now()
     WHERE id = ${sessionId}`;
}

function maxZero(v: bigint) {
  return v > 0n ? v : 0n;
}
function minBig(a: bigint, b: bigint) {
  return a < b ? a : b;
}
