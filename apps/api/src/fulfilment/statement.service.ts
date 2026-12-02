import { Inject, Injectable } from '@nestjs/common';
import type { SupplierStatementResponse } from '@app/contracts';
import {
  buildSupplierStatement,
  dubaiMonthOf,
  STATEMENT_MONTH,
  supplierStatementMonths,
  writeAudit,
  type PrismaClient,
  type SupplierStatement,
  type User,
} from '@app/db';
import { assertUuid } from '../catalog/access';
import { ApiError } from '../common/api-error';
import type { RequestMeta } from '../common/request-context';
import { CommerceConfig } from '../commerce/commerce-common';
import { PRISMA } from '../infra/tokens';
import { aed, toCsv } from '../operations/export.service';
import { loadWorkspaceContext } from '../rfq/access';
import { requireRole } from './fulfilment-common';

/** First month a statement can be requested for; earlier months hold no platform activity. */
const FIRST_MONTH = '2024-01';

/**
 * Phase 9C (P1-07): monthly supplier statements, computed from the ledger on request (nothing is
 * stored, so a statement always matches the ledger). The supplier's OWNER and FINANCE members see
 * their own; platform finance can see any supplier's.
 */
@Injectable()
export class StatementService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly config: CommerceConfig,
  ) {}

  private checkMonth(month: string) {
    if (!STATEMENT_MONTH.test(month))
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', { month: 'format' });
    if (month < FIRST_MONTH || month > dubaiMonthOf(new Date()))
      throw new ApiError('NOT_FOUND', 'common.not_found');
  }

  private async sellerCtx(user: User, ws: string) {
    const ctx = await loadWorkspaceContext(this.prisma, user.id, ws, 'SELLER');
    requireRole(ctx, 'seller.finance');
    return ctx;
  }

  private async adminWorkspace(ws: string) {
    assertUuid(ws);
    const w = await this.prisma.workspace.findFirst({
      where: { id: ws, kind: 'SELLER' },
      include: { company: true },
    });
    if (!w) throw new ApiError('NOT_FOUND', 'common.not_found');
    return w;
  }

  async sellerMonths(user: User, ws: string) {
    const ctx = await this.sellerCtx(user, ws);
    return { months: await supplierStatementMonths(this.prisma, ctx.workspace.id) };
  }

  async sellerStatement(user: User, ws: string, month: string) {
    this.checkMonth(month);
    const ctx = await this.sellerCtx(user, ws);
    const s = await buildSupplierStatement(this.prisma, ctx.workspace.id, month);
    return this.map(s, ctx.company.legalName);
  }

  async sellerCsv(user: User, ws: string, month: string, meta: RequestMeta) {
    this.checkMonth(month);
    const ctx = await this.sellerCtx(user, ws);
    const s = await buildSupplierStatement(this.prisma, ctx.workspace.id, month);
    await writeAudit(this.prisma, {
      actorId: user.id,
      actorType: 'user',
      action: 'supplier_statement.downloaded',
      resourceType: 'supplier_statement',
      resourceId: ctx.workspace.id,
      companyId: ctx.company.id,
      details: { month },
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return this.csv(s, ctx.company.legalName);
  }

  async adminMonths(ws: string) {
    const w = await this.adminWorkspace(ws);
    return { months: await supplierStatementMonths(this.prisma, w.id) };
  }

  async adminStatement(ws: string, month: string) {
    this.checkMonth(month);
    const w = await this.adminWorkspace(ws);
    return this.map(await buildSupplierStatement(this.prisma, w.id, month), w.company.legalName);
  }

  async adminCsv(admin: User, ws: string, month: string, meta: RequestMeta) {
    this.checkMonth(month);
    const w = await this.adminWorkspace(ws);
    const s = await buildSupplierStatement(this.prisma, w.id, month);
    await writeAudit(this.prisma, {
      actorId: admin.id,
      actorType: 'admin',
      action: 'supplier_statement.downloaded',
      resourceType: 'supplier_statement',
      resourceId: w.id,
      companyId: w.companyId,
      details: { month },
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return this.csv(s, w.company.legalName);
  }

  private map(s: SupplierStatement, companyName: string): SupplierStatementResponse {
    return {
      month: s.month,
      period_start: s.start.toISOString(),
      period_end: s.end.toISOString(),
      complete: s.complete,
      sandbox: this.config.psp?.sandbox ?? false,
      company_name: companyName,
      opening_payable_fils: s.openingPayableFils.toString(),
      gross_sales_fils: s.grossSalesFils.toString(),
      commission_fils: s.commissionFils.toString(),
      commission_reversed_fils: s.commissionReversedFils.toString(),
      commission_vat_fils: null,
      net_sales_fils: s.netSalesFils.toString(),
      refunds_fils: s.refundsFils.toString(),
      chargebacks_fils: s.chargebacksFils.toString(),
      payouts_fils: s.payoutsFils.toString(),
      other_fils: s.otherPayableFils.toString(),
      closing_payable_fils: s.closingPayableFils.toString(),
      opening_recovery_fils: s.openingRecoveryFils.toString(),
      recoveries_raised_fils: s.recoveriesRaisedFils.toString(),
      recovery_deducted_fils: s.recoveryDeductedFils.toString(),
      recoveries_settled_outside_fils: s.recoveriesSettledOutsideFils.toString(),
      recoveries_written_off_fils: s.recoveriesWrittenOffFils.toString(),
      closing_recovery_fils: s.closingRecoveryFils.toString(),
      reconciles: s.reconciles,
      lines: s.lines.map((l) => ({
        at: l.at.toISOString(),
        category: l.category,
        reference: l.reference,
        order_number: l.orderNumber,
        gross_fils: l.grossFils.toString(),
        commission_fils: l.commissionFils.toString(),
        payable_fils: l.payableFils.toString(),
        recovery_fils: l.recoveryFils.toString(),
      })),
    };
  }

  /** CSV in AED with two decimals: summary rows first, then one row per ledger movement. */
  private csv(s: SupplierStatement, companyName: string) {
    const sandbox = this.config.psp?.sandbox ?? false;
    const summary: [string, string][] = [
      ['Opening balance owed to supplier', aed(s.openingPayableFils)],
      ['Gross sales', aed(s.grossSalesFils)],
      ['Commission charged', aed(s.commissionFils)],
      ['Commission reversed', aed(s.commissionReversedFils)],
      ['VAT on commission', 'pending professional tax advice'],
      ['Net sales owed to supplier', aed(s.netSalesFils)],
      ['Refunds (supplier share)', aed(s.refundsFils)],
      ['Chargebacks lost (supplier share)', aed(s.chargebacksFils)],
      ['Payouts', aed(s.payoutsFils)],
      ['Other ledger movements', aed(s.otherPayableFils)],
      ['Closing balance owed to supplier', aed(s.closingPayableFils)],
      ['Opening amount owed by supplier', aed(s.openingRecoveryFils)],
      ['Recoveries raised', aed(s.recoveriesRaisedFils)],
      ['Recovered from payouts', aed(s.recoveryDeductedFils)],
      ['Repaid outside the platform', aed(s.recoveriesSettledOutsideFils)],
      ['Written off', aed(s.recoveriesWrittenOffFils)],
      ['Closing amount owed by supplier', aed(s.closingRecoveryFils)],
      ['Reconciles to ledger', s.reconciles ? 'yes' : 'NO'],
    ];
    const rows: (string | null)[][] = [
      ['Supplier', companyName, null, null, null, null, null, null],
      [
        'Month (Asia/Dubai)',
        s.month,
        s.complete ? 'final' : 'in progress',
        null,
        null,
        null,
        null,
        null,
      ],
      ['Status', sandbox ? 'SANDBOX - not real money' : 'live', null, null, null, null, null, null],
      ['Document', 'Statement of account - not a tax invoice', null, null, null, null, null, null],
      ...summary.map(([k, v]) => [k, v, null, null, null, null, null, null]),
      [null, null, null, null, null, null, null, null],
      [
        'Date (UTC)',
        'Type',
        'Reference',
        'Order',
        'Gross AED',
        'Commission AED',
        'Owed to supplier AED',
        'Owed by supplier AED',
      ],
      ...s.lines.map((l) => [
        l.at.toISOString(),
        l.category,
        l.reference,
        l.orderNumber,
        aed(l.grossFils),
        aed(l.commissionFils),
        aed(l.payableFils),
        aed(l.recoveryFils),
      ]),
    ];
    return {
      name: `statement-${s.month}.csv`,
      content: toCsv(['Field', 'Value', '', '', '', '', '', ''], rows),
    };
  }
}
