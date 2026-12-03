import { Inject, Injectable } from '@nestjs/common';
import {
  DATA_RIGHTS_LIMITS,
  type AdminClosureQueueItem,
  type AdminDataRights,
  type ClosureBlocker,
  type CompanyDataRights,
} from '@app/contracts';
import {
  restrictSupplierSettlement,
  writeAudit,
  type CompanyClosureRequest,
  type CompanyDataExport,
  type Prisma,
  type PrismaClient,
  type User,
} from '@app/db';
import { createHash } from 'node:crypto';
import { ApiError } from '../common/api-error';
import type { RequestMeta } from '../common/request-context';
import { loadCompanyAccess } from '../companies/access';
import { PRISMA } from '../infra/tokens';

type Tx = Prisma.TransactionClient;
const HOUR = 3_600_000;
const UNFINISHED = [
  'AWAITING_PAYMENT',
  'CONFIRMED',
  'PROCESSING',
  'DISPATCHED',
  'DELIVERED',
] as const;

function closureView(c: CompanyClosureRequest) {
  return {
    id: c.id,
    state: c.state as 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN',
    reason: c.reason,
    created_at: c.createdAt.toISOString(),
    decided_at: c.decidedAt?.toISOString() ?? null,
    decision_reason: c.decisionReason,
  };
}

/**
 * C-19 / P8-24 (docs/10-security.md data rights): company owners download their company's data
 * and ask to close the company; compliance decides closures and places legal holds. Closure keeps
 * all records (financial, tax and audit retention) and never deletes anything; deleting personal
 * data after the retention period needs legal advice first and is not automated.
 */
@Injectable()
export class DataRightsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  /** Owners of any of the company's workspaces; other members get 403, outsiders 404. */
  private async owner(user: User, companyId: string) {
    const access = await loadCompanyAccess(this.prisma, user.id, companyId);
    const company = access[0]!.workspace.company;
    const isOwner = access.some((m) => m.role === 'OWNER');
    return { company, isOwner, workspaceIds: access.map((m) => m.workspaceId) };
  }

  async companyView(user: User, companyId: string): Promise<CompanyDataRights> {
    const { company, isOwner } = await this.owner(user, companyId);
    const [closure, exports] = await Promise.all([
      this.prisma.companyClosureRequest.findFirst({
        where: { companyId },
        orderBy: { createdAt: 'desc' },
      }),
      isOwner
        ? this.prisma.companyDataExport.findMany({
            where: { companyId },
            orderBy: { createdAt: 'desc' },
            take: 10,
            omit: { content: true },
          })
        : Promise.resolve([] as Omit<CompanyDataExport, 'content'>[]),
    ]);
    const now = Date.now();
    return {
      closed_at: company.closedAt?.toISOString() ?? null,
      can_manage: isOwner,
      closure: closure ? closureView(closure) : null,
      exports: exports.map((e) => ({
        id: e.id,
        bytes: e.bytes,
        sha256: e.sha256,
        expires_at: e.expiresAt.toISOString(),
        downloaded_at: e.downloadedAt?.toISOString() ?? null,
        created_at: e.createdAt.toISOString(),
        available: e.requestedById === user.id && e.expiresAt.getTime() > now,
        mine: e.requestedById === user.id,
      })),
    };
  }

  // ---------------------------------------------------------------- data access (export)

  async createExport(user: User, companyId: string, meta: RequestMeta) {
    const { isOwner } = await this.owner(user, companyId);
    if (!isOwner) throw new ApiError('FORBIDDEN', 'common.forbidden');
    const recent = await this.prisma.companyDataExport.count({
      where: { companyId, createdAt: { gt: new Date(Date.now() - 24 * HOUR) } },
    });
    if (recent >= DATA_RIGHTS_LIMITS.exportsPerDay)
      throw new ApiError('CONFLICT', 'data_rights.export_limit');
    const data = await this.collect(companyId);
    const content = Buffer.from(JSON.stringify(data, null, 2), 'utf8');
    const sha256 = createHash('sha256').update(content).digest('hex');
    await this.prisma.$transaction(async (tx) => {
      const e = await tx.companyDataExport.create({
        data: {
          companyId,
          requestedById: user.id,
          content: new Uint8Array(content),
          sha256,
          bytes: content.length,
          expiresAt: new Date(Date.now() + DATA_RIGHTS_LIMITS.exportTtlHours * HOUR),
        },
      });
      await writeAudit(tx, {
        actorId: user.id,
        actorType: 'user',
        action: 'company.data_exported',
        resourceType: 'company_data_export',
        resourceId: e.id,
        companyId,
        details: { bytes: content.length, sha256 },
        requestId: meta.requestId,
        ip: meta.ip,
      });
    });
    return this.companyView(user, companyId);
  }

  /** Only the owner who requested it, within 24 hours; the content is then deleted by the cleanup. */
  async downloadExport(user: User, companyId: string, exportId: string, meta: RequestMeta) {
    await this.owner(user, companyId);
    if (!/^[0-9a-f-]{36}$/i.test(exportId)) throw new ApiError('NOT_FOUND', 'common.not_found');
    return this.prisma.$transaction(async (tx) => {
      const e = await tx.companyDataExport.findFirst({
        where: { id: exportId, companyId, requestedById: user.id },
      });
      if (!e) throw new ApiError('NOT_FOUND', 'common.not_found');
      if (!e.content || e.expiresAt.getTime() <= Date.now())
        throw new ApiError('CONFLICT', 'data_rights.export_expired');
      await tx.companyDataExport.update({
        where: { id: e.id },
        data: { downloadedAt: new Date() },
      });
      await writeAudit(tx, {
        actorId: user.id,
        actorType: 'user',
        action: 'company.data_export_downloaded',
        resourceType: 'company_data_export',
        resourceId: e.id,
        companyId,
        requestId: meta.requestId,
        ip: meta.ip,
      });
      return {
        content: Buffer.from(e.content),
        name: `company-data-${e.createdAt.toISOString().slice(0, 10)}.json`,
      };
    });
  }

  /**
   * The company's own records. Counterparties appear by company name only; no other company's
   * people, files or internal notes are included. Money is integer fils (AED).
   */
  private async collect(companyId: string) {
    const p = this.prisma;
    const company = await p.company.findUniqueOrThrow({ where: { id: companyId } });
    const workspaces = await p.workspace.findMany({ where: { companyId } });
    const wsIds = workspaces.map((w) => w.id);
    const [members, addresses, orders, rfqs, quotes, tickets, disputes, policies] =
      await Promise.all([
        p.membership.findMany({ where: { workspaceId: { in: wsIds } }, include: { user: true } }),
        p.address.findMany({ where: { buyerWorkspaceId: { in: wsIds } } }),
        p.order.findMany({
          where: { OR: [{ buyerCompanyId: companyId }, { sellerCompanyId: companyId }] },
          orderBy: { createdAt: 'asc' },
        }),
        p.rfq.findMany({ where: { buyerCompanyId: companyId }, orderBy: { createdAt: 'asc' } }),
        p.quote.findMany({
          where: { sellerCompanyId: companyId },
          include: { rfq: { select: { number: true } } },
          orderBy: { createdAt: 'asc' },
        }),
        p.supportTicket.findMany({ where: { companyId }, orderBy: { createdAt: 'asc' } }),
        p.dispute.findMany({
          where: {
            order: { OR: [{ buyerCompanyId: companyId }, { sellerCompanyId: companyId }] },
          },
          include: { order: { select: { number: true } } },
        }),
        // Phase 9F: the company's policy acceptance history (which version, when, in what context).
        p.policyAcceptance.findMany({
          where: { companyId },
          include: { policyVersion: { select: { kind: true, version: true } } },
          orderBy: { acceptedAt: 'asc' },
        }),
      ]);
    const names = new Map(
      (
        await p.company.findMany({
          where: {
            id: { in: [...new Set(orders.flatMap((o) => [o.buyerCompanyId, o.sellerCompanyId]))] },
          },
          select: { id: true, displayName: true },
        })
      ).map((c) => [c.id, c.displayName]),
    );
    return {
      format: 'marketplace-company-data/1',
      generated_at: new Date().toISOString(),
      currency: 'AED',
      company: {
        legal_name: company.legalName,
        display_name: company.displayName,
        licence_number: company.licenceNumber,
        licence_issuer: company.licenceIssuer,
        licence_expiry: company.licenceExpiry.toISOString().slice(0, 10),
        activity: company.activity,
        emirate: company.emirate,
        trn: company.trn,
        vat_status: company.vatStatus,
        status: company.status,
        contact_email: company.contactEmail,
        contact_phone: company.contactPhone,
        terms_version: company.termsVersion,
        terms_accepted_at: company.termsAcceptedAt?.toISOString() ?? null,
        created_at: company.createdAt.toISOString(),
        closed_at: company.closedAt?.toISOString() ?? null,
      },
      workspaces: workspaces.map((w) => ({ id: w.id, kind: w.kind, status: w.status })),
      members: members.map((m) => ({
        workspace_id: m.workspaceId,
        name: m.user.fullName,
        email: m.user.email,
        role: m.role,
        status: m.status,
      })),
      addresses: addresses.map((a) => ({
        label: a.label,
        recipient: a.recipient,
        phone: a.phone,
        line1: a.line1,
        line2: a.line2,
        city: a.city,
        emirate: a.emirate,
        archived: !!a.archivedAt,
      })),
      orders: orders.map((o) => ({
        number: o.number,
        side: o.buyerCompanyId === companyId ? 'BUYER' : 'SELLER',
        counterparty:
          names.get(o.buyerCompanyId === companyId ? o.sellerCompanyId : o.buyerCompanyId) ?? null,
        state: o.state,
        total_fils: o.totalFils.toString(),
        refunded_fils: o.refundedFils.toString(),
        delivery_method: o.deliveryMethod,
        created_at: o.createdAt.toISOString(),
        completed_at: o.completedAt?.toISOString() ?? null,
      })),
      rfqs: rfqs.map((r) => ({
        number: r.number,
        title: r.title,
        kind: r.kind,
        state: r.state,
        created_at: r.createdAt.toISOString(),
      })),
      quotes: quotes.map((q) => ({
        rfq_number: q.rfq.number,
        state: q.state,
        created_at: q.createdAt.toISOString(),
      })),
      support_tickets: tickets.map((t) => ({
        number: t.number,
        category: t.category,
        subject: t.subject,
        state: t.state,
        created_at: t.createdAt.toISOString(),
      })),
      disputes: disputes.map((d) => ({
        number: d.number,
        order_number: d.order.number,
        type: d.type,
        state: d.state,
        created_at: d.createdAt.toISOString(),
      })),
      policy_acceptances: policies.map((a) => ({
        policy: a.policyVersion.kind,
        version: a.policyVersion.version,
        version_state: a.versionState,
        context: a.context,
        accepted_at: a.acceptedAt.toISOString(),
      })),
    };
  }

  // ---------------------------------------------------------------- closure (owner)

  async requestClosure(user: User, companyId: string, reason: string, meta: RequestMeta) {
    const { company, isOwner } = await this.owner(user, companyId);
    if (!isOwner) throw new ApiError('FORBIDDEN', 'common.forbidden');
    if (company.closedAt) throw new ApiError('CONFLICT', 'data_rights.closed');
    try {
      await this.prisma.$transaction(async (tx) => {
        const r = await tx.companyClosureRequest.create({
          data: { companyId, requestedById: user.id, reason },
        });
        await this.audit(
          tx,
          user,
          'user',
          'company.closure_requested',
          r.id,
          companyId,
          meta,
          reason,
        );
      });
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002')
        throw new ApiError('CONFLICT', 'data_rights.closure_open');
      throw e;
    }
    return this.companyView(user, companyId);
  }

  async withdrawClosure(user: User, companyId: string, meta: RequestMeta) {
    const { isOwner } = await this.owner(user, companyId);
    if (!isOwner) throw new ApiError('FORBIDDEN', 'common.forbidden');
    await this.prisma.$transaction(async (tx) => {
      const r = await tx.companyClosureRequest.findFirst({
        where: { companyId, state: 'REQUESTED' },
      });
      if (!r) throw new ApiError('CONFLICT', 'data_rights.no_open_closure');
      await tx.companyClosureRequest.update({
        where: { id: r.id },
        data: { state: 'WITHDRAWN', decidedAt: new Date(), decidedById: user.id },
      });
      await this.audit(tx, user, 'user', 'company.closure_withdrawn', r.id, companyId, meta);
    });
    return this.companyView(user, companyId);
  }

  // ---------------------------------------------------------------- compliance (admin)

  /** What would stop a closure now. Everything is re-checked inside the decision transaction. */
  private async blockers(tx: Tx | PrismaClient, companyId: string): Promise<ClosureBlocker[]> {
    const now = new Date();
    const either = { OR: [{ buyerCompanyId: companyId }, { sellerCompanyId: companyId }] };
    const [hold, unfinished, windowOpen, disputes, unsettled, rfqs, refunds, payouts] =
      await Promise.all([
        tx.companyLegalHold.count({ where: { companyId, releasedAt: null } }),
        tx.order.count({ where: { ...either, state: { in: [...UNFINISHED] } } }),
        tx.order.count({
          where: { ...either, state: 'COMPLETED', disputeWindowEndsAt: { gt: now } },
        }),
        tx.dispute.count({ where: { state: { not: 'CLOSED' }, order: either } }),
        tx.order.count({
          where: {
            sellerCompanyId: companyId,
            state: 'COMPLETED',
            settlementState: { in: ['NOT_ELIGIBLE', 'ELIGIBLE', 'HELD', 'IN_PAYOUT'] },
          },
        }),
        tx.rfq.count({ where: { buyerCompanyId: companyId, state: 'OPEN' } }),
        // Pending financial obligations: refunds not yet finished and payouts not yet paid.
        tx.refund.count({
          where: { state: { in: ['REQUESTED', 'APPROVED', 'SUBMITTED'] }, order: either },
        }),
        tx.payout.count({
          where: {
            sellerCompanyId: companyId,
            state: { in: ['PROPOSED', 'REQUESTED', 'APPROVED', 'PENDING'] },
          },
        }),
      ]);
    const out: ClosureBlocker[] = [];
    if (hold) out.push('legal_hold');
    if (unfinished || windowOpen) out.push('orders_in_progress');
    if (disputes) out.push('open_disputes');
    if (unsettled) out.push('unsettled_funds');
    if (rfqs) out.push('open_rfqs');
    if (refunds || payouts) out.push('pending_financial');
    return out;
  }

  async adminView(companyId: string): Promise<AdminDataRights> {
    if (!/^[0-9a-f-]{36}$/i.test(companyId)) throw new ApiError('NOT_FOUND', 'common.not_found');
    const c = await this.prisma.company.findUnique({
      where: { id: companyId },
      include: {
        legalHolds: { orderBy: { placedAt: 'desc' } },
        closureRequests: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!c) throw new ApiError('NOT_FOUND', 'common.not_found');
    return {
      company_id: c.id,
      company_name: c.displayName,
      closed_at: c.closedAt?.toISOString() ?? null,
      legal_holds: c.legalHolds.map((h) => ({
        id: h.id,
        reason: h.reason,
        placed_at: h.placedAt.toISOString(),
        released_at: h.releasedAt?.toISOString() ?? null,
        release_reason: h.releaseReason,
      })),
      closure_requests: c.closureRequests.map(closureView),
      blockers: c.closedAt ? [] : await this.blockers(this.prisma, c.id),
    };
  }

  async closureQueue(): Promise<AdminClosureQueueItem[]> {
    const rows = await this.prisma.companyClosureRequest.findMany({
      where: { state: 'REQUESTED' },
      include: {
        company: {
          select: {
            displayName: true,
            legalHolds: { where: { releasedAt: null }, select: { id: true } },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    return rows.map((r) => ({
      id: r.id,
      company_id: r.companyId,
      company_name: r.company.displayName,
      reason: r.reason,
      created_at: r.createdAt.toISOString(),
      legal_hold: r.company.legalHolds.length > 0,
    }));
  }

  async placeHold(admin: User, companyId: string, reason: string, meta: RequestMeta) {
    await this.adminView(companyId);
    await this.prisma.$transaction(async (tx) => {
      const h = await tx.companyLegalHold.create({
        data: { companyId, reason, placedById: admin.id },
      });
      await this.audit(
        tx,
        admin,
        'admin',
        'company.legal_hold_placed',
        h.id,
        companyId,
        meta,
        reason,
      );
    });
    return this.adminView(companyId);
  }

  async releaseHold(admin: User, holdId: string, reason: string, meta: RequestMeta) {
    if (!/^[0-9a-f-]{36}$/i.test(holdId)) throw new ApiError('NOT_FOUND', 'common.not_found');
    const companyId = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM company_legal_holds WHERE id = ${holdId}::uuid FOR UPDATE`;
      const h = await tx.companyLegalHold.findUnique({ where: { id: holdId } });
      if (!h) throw new ApiError('NOT_FOUND', 'common.not_found');
      if (h.releasedAt) throw new ApiError('CONFLICT', 'data_rights.hold_released');
      await tx.companyLegalHold.update({
        where: { id: h.id },
        data: { releasedAt: new Date(), releasedById: admin.id, releaseReason: reason },
      });
      await this.audit(
        tx,
        admin,
        'admin',
        'company.legal_hold_released',
        h.id,
        h.companyId,
        meta,
        reason,
      );
      return h.companyId;
    });
    return this.adminView(companyId);
  }

  /**
   * Approve or reject an open closure request. Approval is refused (409 with the blockers) while a
   * legal hold, unfinished order, open dispute window, open dispute, unsettled supplier funds or an
   * open RFQ exists. An approved company is suspended as CLOSED for good: it cannot trade, its
   * storefront and listings disappear with the suspension, and members keep read access.
   */
  async decideClosure(
    admin: User,
    requestId: string,
    b: { approve: boolean; reason: string },
    meta: RequestMeta,
  ) {
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) throw new ApiError('NOT_FOUND', 'common.not_found');
    const companyId = await this.prisma.$transaction(async (tx) => {
      const r = await tx.companyClosureRequest.findUnique({ where: { id: requestId } });
      if (!r) throw new ApiError('NOT_FOUND', 'common.not_found');
      await tx.$queryRaw`SELECT id FROM companies WHERE id = ${r.companyId}::uuid FOR UPDATE`;
      const cur = await tx.companyClosureRequest.findUniqueOrThrow({ where: { id: r.id } });
      if (cur.state !== 'REQUESTED') throw new ApiError('CONFLICT', 'data_rights.no_open_closure');
      const now = new Date();
      if (b.approve) {
        const blockers = await this.blockers(tx, r.companyId);
        if (blockers.length)
          throw new ApiError('CONFLICT', 'data_rights.closure_blocked', {
            blockers: blockers.join(','),
          });
        await tx.company.update({
          where: { id: r.companyId },
          data: {
            status: 'SUSPENDED',
            suspensionKind: 'CLOSED',
            closedAt: now,
            version: { increment: 1 },
          },
        });
        await tx.workspace.updateMany({
          where: { companyId: r.companyId },
          data: { status: 'RESTRICTED' },
        });
        // P0-01: closure never releases funds; any unsettled order stays held.
        await restrictSupplierSettlement(tx, {
          companyId: r.companyId,
          actorId: admin.id,
          trigger: 'closure',
          reason: b.reason,
          requestId: meta.requestId,
          ip: meta.ip,
        });
      }
      await tx.companyClosureRequest.update({
        where: { id: r.id },
        data: {
          state: b.approve ? 'APPROVED' : 'REJECTED',
          decidedAt: now,
          decidedById: admin.id,
          decisionReason: b.reason,
        },
      });
      await this.audit(
        tx,
        admin,
        'admin',
        b.approve ? 'company.closure_approved' : 'company.closure_rejected',
        r.id,
        r.companyId,
        meta,
        b.reason,
      );
      return r.companyId;
    });
    return this.adminView(companyId);
  }

  private audit(
    tx: Tx,
    actor: User,
    actorType: 'user' | 'admin',
    action: string,
    resourceId: string,
    companyId: string,
    meta: RequestMeta,
    reason?: string,
  ) {
    return writeAudit(tx, {
      actorId: actor.id,
      actorType,
      action,
      resourceType: action.includes('legal_hold') ? 'company_legal_hold' : 'company_closure',
      resourceId,
      companyId,
      reason,
      requestId: meta.requestId,
      ip: meta.ip,
    });
  }
}
