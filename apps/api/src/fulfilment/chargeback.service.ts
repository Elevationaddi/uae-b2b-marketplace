import { Inject, Injectable } from '@nestjs/common';
import type {
  chargebackEvidenceRequest,
  chargebackListQuery,
  ChargebackItem,
  ChargebackSummary,
  sandboxChargebackOpenRequest,
  SellerChargebacksResponse,
  supplierRecoveryListQuery,
  supplierRecoveryResolveRequest,
  SupplierRecoveryItem,
} from '@app/contracts';
import type { AppEnv } from '@app/config';
import {
  decideSandboxChargeback,
  openSandboxChargeback,
  resolveRecovery,
  writeAudit,
  type Prisma,
  type PrismaClient,
  type User,
} from '@app/db';
import type { z } from 'zod';
import { MfaService } from '../admin/mfa.service';
import { assertUuid, decodeOffset, encodeOffset } from '../catalog/access';
import { ApiError } from '../common/api-error';
import type { RequestMeta } from '../common/request-context';
import { CommerceConfig, companyNames } from '../commerce/commerce-common';
import { APP_ENV, PRISMA } from '../infra/tokens';
import { loadWorkspaceContext } from '../rfq/access';
import { requireRole } from './fulfilment-common';

const PAGE = 20;

type RecoveryRow = Prisma.SupplierRecoveryGetPayload<{
  include: { chargeback: { select: { number: true } }; order: { select: { number: true } } };
}>;

/**
 * Phase 9C (P0-06): chargebacks and supplier recoveries for finance, and the supplier's own view.
 * Chargebacks change state only through verified provider webhooks (processChargebackEvent); here
 * finance can read them, record evidence notes, and settle recoveries outside payouts with a
 * stated reason and a fresh TOTP code. The sandbox endpoints only queue simulated provider
 * webhooks and exist only in PAYMENT_MODE=mock.
 */
@Injectable()
export class ChargebackService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly config: CommerceConfig,
    private readonly mfa: MfaService,
  ) {}

  private get sandbox() {
    return this.config.psp?.sandbox ?? false;
  }

  // ---------------------------------------------------------------- chargebacks (admin)

  async summary(): Promise<ChargebackSummary> {
    const [open, lost, recoveries] = await Promise.all([
      this.prisma.chargeback.aggregate({
        where: { state: 'OPEN' },
        _count: true,
        _sum: { amountFils: true },
      }),
      this.prisma.chargeback.aggregate({ where: { state: 'LOST' }, _sum: { amountFils: true } }),
      this.prisma.supplierRecovery.findMany({
        where: { state: 'OPEN' },
        include: { chargeback: { select: { number: true } }, order: { select: { number: true } } },
      }),
    ]);
    const mapped = await this.mapRecoveries(recoveries);
    return {
      sandbox: this.sandbox,
      sandbox_tools: this.env.PAYMENT_MODE === 'mock',
      open_count: open._count,
      open_fils: (open._sum.amountFils ?? 0n).toString(),
      lost_fils: (lost._sum.amountFils ?? 0n).toString(),
      recoveries_open: mapped.length,
      recoveries_outstanding_fils: mapped
        .reduce((s, r) => s + BigInt(r.outstanding_fils), 0n)
        .toString(),
    };
  }

  async list(q: z.infer<typeof chargebackListQuery>) {
    const offset = decodeOffset(q.cursor);
    const rows = await this.prisma.chargeback.findMany({
      where: q.state ? { state: q.state } : {},
      orderBy: [{ openedAt: 'desc' }, { id: 'desc' }],
      skip: offset,
      take: PAGE + 1,
    });
    return {
      items: await this.mapChargebacks(rows.slice(0, PAGE)),
      next: rows.length > PAGE ? encodeOffset(offset + PAGE) : null,
    };
  }

  async detail(id: string): Promise<ChargebackItem> {
    assertUuid(id);
    const cb = await this.prisma.chargeback.findUnique({ where: { id } });
    if (!cb) throw new ApiError('NOT_FOUND', 'common.not_found');
    return (await this.mapChargebacks([cb]))[0]!;
  }

  private async mapChargebacks(
    rows: Prisma.ChargebackGetPayload<object>[],
  ): Promise<ChargebackItem[]> {
    const allocs = await this.prisma.chargebackAllocation.findMany({
      where: { chargebackId: { in: rows.map((r) => r.id) } },
      include: { order: { select: { number: true, sellerCompanyId: true } } },
      orderBy: { orderId: 'asc' },
    });
    const names = await companyNames(
      this.prisma,
      allocs.map((a) => a.order.sellerCompanyId),
    );
    const users = await this.prisma.user.findMany({
      where: { id: { in: rows.map((r) => r.evidenceById).filter((x): x is string => !!x) } },
      select: { id: true, fullName: true },
    });
    const userName = new Map(users.map((u) => [u.id, u.fullName]));
    return rows.map((cb) => ({
      id: cb.id,
      number: cb.number,
      payment_id: cb.paymentId,
      checkout_id: cb.checkoutId,
      amount_fils: cb.amountFils.toString(),
      currency: cb.currency,
      reason_code: cb.reasonCode,
      state: cb.state,
      opened_at: cb.openedAt.toISOString(),
      decided_at: cb.decidedAt?.toISOString() ?? null,
      evidence_note: cb.evidenceNote,
      evidence_by: cb.evidenceById ? (userName.get(cb.evidenceById) ?? '') : null,
      evidence_at: cb.evidenceAt?.toISOString() ?? null,
      sandbox: this.sandbox,
      allocations: allocs
        .filter((a) => a.chargebackId === cb.id)
        .map((a) => ({
          order_id: a.orderId,
          order_number: a.order.number,
          seller_workspace_id: a.sellerWorkspaceId,
          seller_company_name: names.get(a.order.sellerCompanyId) ?? '',
          amount_fils: a.amountFils.toString(),
          seller_fils: a.sellerFils.toString(),
          commission_fils: a.commissionFils.toString(),
        })),
    }));
  }

  /**
   * Record what finance has gathered or sent to the provider as evidence. A note only: evidence
   * is submitted to the provider outside the platform until a live provider is connected.
   */
  async evidence(
    admin: User,
    id: string,
    b: z.infer<typeof chargebackEvidenceRequest>,
    meta: RequestMeta,
  ) {
    assertUuid(id);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM chargebacks WHERE id = ${id}::uuid FOR UPDATE`;
      const cb = await tx.chargeback.findUnique({ where: { id } });
      if (!cb) throw new ApiError('NOT_FOUND', 'common.not_found');
      if (cb.state !== 'OPEN') throw new ApiError('CONFLICT', 'chargeback.decided');
      await tx.chargeback.update({
        where: { id },
        data: { evidenceNote: b.note, evidenceById: admin.id, evidenceAt: new Date() },
      });
      await writeAudit(tx, {
        actorId: admin.id,
        actorType: 'admin',
        action: 'chargeback.evidence_noted',
        resourceType: 'chargeback',
        resourceId: id,
        details: { number: cb.number, length: b.note.length },
        requestId: meta.requestId,
        ip: meta.ip,
      });
    });
    return this.detail(id);
  }

  // ---------------------------------------------------------------- supplier recoveries (admin)

  async listRecoveries(q: z.infer<typeof supplierRecoveryListQuery>) {
    const offset = decodeOffset(q.cursor);
    const rows = await this.prisma.supplierRecovery.findMany({
      where: q.state ? { state: q.state } : {},
      include: { chargeback: { select: { number: true } }, order: { select: { number: true } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: offset,
      take: PAGE + 1,
    });
    return {
      items: await this.mapRecoveries(rows.slice(0, PAGE)),
      next: rows.length > PAGE ? encodeOffset(offset + PAGE) : null,
    };
  }

  private async mapRecoveries(rows: RecoveryRow[]): Promise<SupplierRecoveryItem[]> {
    const names = await companyNames(
      this.prisma,
      rows.map((r) => r.sellerCompanyId),
    );
    const apps = await this.prisma.payoutRecovery.findMany({
      where: { recoveryId: { in: rows.map((r) => r.id) } },
      select: { recoveryId: true, amountFils: true, payout: { select: { state: true } } },
    });
    return rows.map((r) => {
      let paid = 0n;
      let pending = 0n;
      for (const a of apps.filter((x) => x.recoveryId === r.id)) {
        if (a.payout.state === 'PAID') paid += a.amountFils;
        else if (a.payout.state !== 'REJECTED' && a.payout.state !== 'FAILED')
          pending += a.amountFils;
      }
      const outstanding = r.state === 'OPEN' ? r.amountFils - paid : 0n;
      return {
        id: r.id,
        number: r.number,
        seller_workspace_id: r.sellerWorkspaceId,
        seller_company_name: names.get(r.sellerCompanyId) ?? '',
        chargeback_number: r.chargeback.number,
        order_id: r.orderId,
        order_number: r.order.number,
        amount_fils: r.amountFils.toString(),
        recovered_fils: paid.toString(),
        pending_fils: pending.toString(),
        outstanding_fils: (outstanding > 0n ? outstanding : 0n).toString(),
        state: r.state,
        resolution: r.resolution,
        created_at: r.createdAt.toISOString(),
        resolved_at: r.resolvedAt?.toISOString() ?? null,
      };
    });
  }

  /**
   * Settle what is left of a recovery outside payouts: repaid by the supplier outside the
   * platform, or written off. Needs a stated reason and a fresh TOTP code.
   */
  async resolve(
    admin: User,
    id: string,
    b: z.infer<typeof supplierRecoveryResolveRequest>,
    meta: RequestMeta,
  ) {
    assertUuid(id);
    if (!(await this.mfa.verifyTotp(admin.id, admin.mfaSecretEnc, b.totp_code))) {
      await writeAudit(this.prisma, {
        actorId: admin.id,
        actorType: 'admin',
        action: 'recovery.resolve_denied',
        resourceType: 'supplier_recovery',
        resourceId: id,
        reason: b.reason,
        details: { cause: 'step_up' },
        requestId: meta.requestId,
        ip: meta.ip,
      });
      throw new ApiError('VALIDATION_FAILED', 'admin.mfa_code_invalid', { totp_code: 'invalid' });
    }
    await this.prisma.$transaction(async (tx) => {
      const r = await resolveRecovery(tx, {
        recoveryId: id,
        outcome: b.outcome,
        reason: b.reason,
        actorId: admin.id,
      });
      if (r === 'not_found') throw new ApiError('NOT_FOUND', 'common.not_found');
      if (r === 'not_open') throw new ApiError('CONFLICT', 'recovery.not_open');
      if (r === 'payout_in_progress') throw new ApiError('CONFLICT', 'recovery.payout_in_progress');
      await writeAudit(tx, {
        actorId: admin.id,
        actorType: 'admin',
        action:
          b.outcome === 'WRITTEN_OFF' ? 'recovery.written_off' : 'recovery.recovered_externally',
        resourceType: 'supplier_recovery',
        resourceId: id,
        reason: b.reason,
        requestId: meta.requestId,
        ip: meta.ip,
      });
    });
    const row = await this.prisma.supplierRecovery.findUniqueOrThrow({
      where: { id },
      include: { chargeback: { select: { number: true } }, order: { select: { number: true } } },
    });
    return (await this.mapRecoveries([row]))[0]!;
  }

  // ---------------------------------------------------------------- sandbox simulation

  private assertMock() {
    if (this.env.PAYMENT_MODE !== 'mock') throw new ApiError('NOT_FOUND', 'common.not_found');
  }

  /** Sandbox only: queue a simulated `chargeback.opened` webhook for an order's payment. */
  async sandboxOpen(
    admin: User,
    b: z.infer<typeof sandboxChargebackOpenRequest>,
    meta: RequestMeta,
  ) {
    this.assertMock();
    const order = await this.prisma.order.findUnique({ where: { id: b.order_id } });
    if (!order) throw new ApiError('NOT_FOUND', 'common.not_found');
    const payment = await this.prisma.payment.findFirst({
      where: { checkoutId: order.checkoutId, state: { in: ['CAPTURED', 'PARTIALLY_REFUNDED'] } },
    });
    if (!payment) throw new ApiError('CONFLICT', 'chargeback.no_capture');
    const amount = BigInt(b.amount_fils);
    if (amount <= 0n || amount > payment.amountFils)
      throw new ApiError('VALIDATION_FAILED', 'chargeback.amount_invalid', {
        amount_fils: 'max',
      });
    const ref = await openSandboxChargeback(this.prisma, payment.id, amount, b.reason_code);
    if (!ref) throw new ApiError('CONFLICT', 'payment.session_closed');
    await writeAudit(this.prisma, {
      actorId: admin.id,
      actorType: 'admin',
      action: 'sandbox.chargeback_opened',
      resourceType: 'sandbox_operation',
      resourceId: ref,
      details: { order_id: order.id, amount_fils: amount.toString(), reason_code: b.reason_code },
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return { provider_ref: ref };
  }

  /** Sandbox only: queue a simulated decision webhook for an open chargeback. */
  async sandboxDecide(admin: User, id: string, outcome: 'won' | 'lost', meta: RequestMeta) {
    this.assertMock();
    assertUuid(id);
    if (!(await decideSandboxChargeback(this.prisma, id, outcome)))
      throw new ApiError('CONFLICT', 'chargeback.decided');
    await writeAudit(this.prisma, {
      actorId: admin.id,
      actorType: 'admin',
      action: 'sandbox.chargeback_decided',
      resourceType: 'chargeback',
      resourceId: id,
      details: { outcome },
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return { provider_ref: id };
  }

  // ---------------------------------------------------------------- supplier view

  async sellerView(user: User, ws: string): Promise<SellerChargebacksResponse> {
    const ctx = await loadWorkspaceContext(this.prisma, user.id, ws, 'SELLER');
    requireRole(ctx, 'seller.finance');
    const allocs = await this.prisma.chargebackAllocation.findMany({
      where: { sellerWorkspaceId: ctx.workspace.id },
      include: { chargeback: true, order: { select: { number: true } } },
      orderBy: { chargeback: { openedAt: 'desc' } },
      take: 100,
    });
    const recoveries = await this.prisma.supplierRecovery.findMany({
      where: { sellerWorkspaceId: ctx.workspace.id },
      include: { chargeback: { select: { number: true } }, order: { select: { number: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return {
      sandbox: this.sandbox,
      chargebacks: allocs.map((a) => ({
        number: a.chargeback.number,
        order_id: a.orderId,
        order_number: a.order.number,
        amount_fils: a.amountFils.toString(),
        seller_fils: a.sellerFils.toString(),
        state: a.chargeback.state,
        reason_code: a.chargeback.reasonCode,
        opened_at: a.chargeback.openedAt.toISOString(),
        decided_at: a.chargeback.decidedAt?.toISOString() ?? null,
      })),
      recoveries: (await this.mapRecoveries(recoveries)).map(
        ({ seller_workspace_id: _w, seller_company_name: _n, ...rest }) => rest,
      ),
    };
  }
}
