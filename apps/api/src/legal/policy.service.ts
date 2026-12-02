import { Inject, Injectable } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import {
  POLICY_KINDS,
  REQUIRED_POLICIES,
  USER_POLICY_KINDS,
  type AdminPolicyItem,
  type MyPolicies,
  type PolicyAcceptanceItem,
  type PolicyContext,
  type PolicyKind,
  type PolicySummary,
  type PolicyView,
  type adminAcceptanceQuery,
  type policyAcceptRequest,
  type policyApproveRequest,
  type policyDraftCreateRequest,
  type policyDraftUpdateRequest,
  type policyRetireRequest,
} from '@app/contracts';
import { Prisma, writeAudit, type PolicyVersion, type PrismaClient, type User } from '@app/db';
import type { z } from 'zod';
import { StaffService } from '../admin/staff.service';
import { assertUuid, decodeOffset, encodeOffset } from '../catalog/access';
import { ApiError } from '../common/api-error';
import type { RequestMeta } from '../common/request-context';
import { APP_ENV, PRISMA } from '../infra/tokens';

type Tx = Prisma.TransactionClient | PrismaClient;
const PAGE = 50;

/**
 * Phase 9F (P0-07): legal policy versions and acceptance records.
 *
 * - The version **in force** for a kind is the latest approved version whose effective date has
 *   passed. Only such a version is binding.
 * - Outside production, when no approved version exists, the latest draft is shown with a clear
 *   "draft pending legal review" label and acceptances record that it was a draft.
 * - In production (APP_ENV=production) registration, company submission and checkout are refused
 *   (503 `policy.not_approved`) until every required policy has an approved version in force.
 * - Re-acceptance is needed only when a newer approved version marked material comes into force.
 */
@Injectable()
export class PolicyService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly staff: StaffService,
  ) {}

  private get strict() {
    return this.env.appEnv === 'production';
  }

  /** The version shown for each kind: in force, or (outside production) the latest draft. */
  async current(db: Tx = this.prisma, now = new Date()): Promise<Map<PolicyKind, PolicyVersion>> {
    const rows = await db.policyVersion.findMany({
      where: { state: { in: ['APPROVED', 'DRAFT'] } },
    });
    const out = new Map<PolicyKind, PolicyVersion>();
    const approved = rows
      .filter((r) => r.state === 'APPROVED' && !!r.effectiveAt && r.effectiveAt <= now)
      .sort((a, b) => b.effectiveAt!.getTime() - a.effectiveAt!.getTime());
    for (const r of approved) if (!out.has(r.kind)) out.set(r.kind, r);
    if (!this.strict) {
      const drafts = rows
        .filter((r) => r.state === 'DRAFT')
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      for (const r of drafts) if (!out.has(r.kind)) out.set(r.kind, r);
    }
    return out;
  }

  private binding(v: PolicyVersion, now = new Date()) {
    return v.state === 'APPROVED' && !!v.effectiveAt && v.effectiveAt <= now;
  }

  private summary(v: PolicyVersion): PolicySummary {
    return {
      id: v.id,
      kind: v.kind,
      version: v.version,
      state: v.state,
      title_en: v.titleEn,
      title_ar: v.titleAr,
      effective_at: v.effectiveAt?.toISOString() ?? null,
      binding: this.binding(v),
    };
  }

  private view(v: PolicyVersion): PolicyView {
    return {
      ...this.summary(v),
      body_en: v.bodyEn,
      body_ar: v.bodyAr,
      change_summary: v.changeSummary,
      material: v.material,
    };
  }

  // ---------------------------------------------------------------- public

  async publicList(): Promise<PolicySummary[]> {
    const cur = await this.current();
    return POLICY_KINDS.flatMap((k) => (cur.has(k) ? [this.summary(cur.get(k)!)] : []));
  }

  /** A policy's text: the current version, or a named approved/retired version (drafts only outside production). */
  async publicGet(kind: PolicyKind, version?: string): Promise<PolicyView> {
    if (version) {
      const v = await this.prisma.policyVersion.findUnique({
        where: { kind_version: { kind, version } },
      });
      if (!v || (v.state === 'DRAFT' && this.strict))
        throw new ApiError('NOT_FOUND', 'common.not_found');
      return this.view(v);
    }
    const v = (await this.current()).get(kind);
    if (!v) throw new ApiError('NOT_FOUND', 'common.not_found');
    return this.view(v);
  }

  // ---------------------------------------------------------------- acceptance

  /**
   * Record acceptance of the versions shown for `kinds` (inside the caller's transaction). Refuses
   * in production when any of them has no approved version in force.
   */
  async accept(
    tx: Prisma.TransactionClient,
    userId: string,
    companyId: string | null,
    context: PolicyContext,
    kinds: readonly PolicyKind[],
    meta: RequestMeta,
  ): Promise<string[]> {
    const cur = await this.current(tx);
    const missing = kinds.filter((k) => !cur.get(k) || (this.strict && !this.binding(cur.get(k)!)));
    if (this.strict && missing.length)
      throw new ApiError('SERVICE_UNAVAILABLE', 'policy.not_approved', {
        policies: missing.join(','),
      });
    const versions = kinds.flatMap((k) => (cur.get(k) ? [cur.get(k)!] : []));
    if (!versions.length) return [];
    await tx.policyAcceptance.createMany({
      data: versions.map((v) => ({
        policyVersionId: v.id,
        userId,
        companyId,
        context,
        versionState: v.state,
        ip: meta.ip ?? null,
      })),
    });
    return versions.map((v) => `${v.kind}@${v.version}`);
  }

  /** Company policies for a company's workspaces (buyer, supplier or both). */
  async companyKinds(db: Tx, companyId: string): Promise<PolicyKind[]> {
    const ws = await db.workspace.findMany({ where: { companyId }, select: { kind: true } });
    const kinds = new Set<PolicyKind>();
    if (ws.some((w) => w.kind === 'BUYER'))
      REQUIRED_POLICIES.COMPANY_BUYER.forEach((k) => kinds.add(k));
    if (ws.some((w) => w.kind === 'SELLER'))
      REQUIRED_POLICIES.COMPANY_SELLER.forEach((k) => kinds.add(k));
    return [...kinds];
  }

  /**
   * Approved, material versions in force that this user (or a company they own) has not accepted
   * although an earlier version of the same policy was accepted, or never accepted at all once the
   * company or account already exists. Drafts never create a pending re-acceptance.
   */
  async pendingFor(userId: string): Promise<MyPolicies['pending']> {
    const cur = await this.current();
    const owned = await this.prisma.membership.findMany({
      where: { userId, role: 'OWNER', status: 'ACTIVE' },
      select: {
        workspace: { select: { companyId: true, company: { select: { legalName: true } } } },
      },
    });
    const companies = new Map(
      owned.map((m) => [m.workspace.companyId, m.workspace.company.legalName]),
    );
    const accepted = await this.prisma.policyAcceptance.findMany({
      where: { userId },
      select: { policyVersionId: true, companyId: true },
    });
    const has = (versionId: string, companyId: string | null) =>
      accepted.some((a) => a.policyVersionId === versionId && a.companyId === companyId);
    const out: MyPolicies['pending'] = [];
    for (const k of USER_POLICY_KINDS) {
      const v = cur.get(k);
      if (v && this.binding(v) && v.material && !accepted.some((a) => a.policyVersionId === v.id))
        out.push({ ...this.summary(v), company_id: null, company_name: null });
    }
    for (const [companyId, name] of companies) {
      for (const k of await this.companyKinds(this.prisma, companyId)) {
        const v = cur.get(k);
        if (v && this.binding(v) && v.material && !has(v.id, companyId))
          out.push({ ...this.summary(v), company_id: companyId, company_name: name });
      }
    }
    return out;
  }

  /** Refuse a commercial step while a material re-acceptance is outstanding (approved versions only). */
  async assertNoPending(userId: string) {
    if ((await this.pendingFor(userId)).length)
      throw new ApiError('CONFLICT', 'policy.reacceptance_required');
  }

  async mine(user: User): Promise<MyPolicies> {
    const rows = await this.prisma.policyAcceptance.findMany({
      where: { userId: user.id },
      include: { policyVersion: true, company: { select: { legalName: true } } },
      orderBy: { acceptedAt: 'desc' },
      take: 200,
    });
    return {
      pending: await this.pendingFor(user.id),
      history: rows.map((r) => this.acceptanceItem(r, null)),
    };
  }

  async acceptPending(user: User, b: z.infer<typeof policyAcceptRequest>, meta: RequestMeta) {
    const pending = await this.pendingFor(user.id);
    await this.prisma.$transaction(async (tx) => {
      for (const i of b.items) {
        const p = pending.find(
          (x) => x.id === i.policy_version_id && x.company_id === (i.company_id ?? null),
        );
        if (!p) throw new ApiError('CONFLICT', 'policy.not_pending');
        await tx.policyAcceptance.create({
          data: {
            policyVersionId: p.id,
            userId: user.id,
            companyId: p.company_id,
            context: 'REACCEPTANCE',
            versionState: 'APPROVED',
            ip: meta.ip ?? null,
          },
        });
        await writeAudit(tx, {
          actorId: user.id,
          actorType: 'user',
          action: 'policy.accepted',
          resourceType: 'policy_version',
          resourceId: p.id,
          companyId: p.company_id ?? undefined,
          details: { kind: p.kind, version: p.version, context: 'REACCEPTANCE' },
          requestId: meta.requestId,
          ip: meta.ip,
        });
      }
    });
    return this.mine(user);
  }

  private acceptanceItem(
    r: Prisma.PolicyAcceptanceGetPayload<{
      include: { policyVersion: true; company: { select: { legalName: true } } };
    }> & { user?: { email: string } | null },
    email: string | null,
  ): PolicyAcceptanceItem {
    return {
      id: r.id,
      kind: r.policyVersion.kind,
      version: r.policyVersion.version,
      version_state: r.versionState,
      context: r.context as PolicyAcceptanceItem['context'],
      company_id: r.companyId,
      company_name: r.company?.legalName ?? null,
      user_email: email ?? r.user?.email ?? null,
      accepted_at: r.acceptedAt.toISOString(),
    };
  }

  // ---------------------------------------------------------------- admin

  async adminList(): Promise<AdminPolicyItem[]> {
    const [rows, counts, cur] = await Promise.all([
      this.prisma.policyVersion.findMany({
        include: { approvedBy: { select: { email: true } } },
        orderBy: [{ kind: 'asc' }, { createdAt: 'desc' }],
      }),
      this.prisma.policyAcceptance.groupBy({ by: ['policyVersionId'], _count: true }),
      this.current(),
    ]);
    const n = new Map(counts.map((c) => [c.policyVersionId, c._count]));
    return rows.map((r) => ({
      ...this.view(r),
      approval_reference: r.approvalReference,
      approved_at: r.approvedAt?.toISOString() ?? null,
      approved_by: r.approvedBy?.email ?? null,
      retired_at: r.retiredAt?.toISOString() ?? null,
      created_at: r.createdAt.toISOString(),
      updated_at: r.updatedAt.toISOString(),
      acceptances: n.get(r.id) ?? 0,
      current: cur.get(r.kind)?.id === r.id,
    }));
  }

  private async adminItem(id: string) {
    const all = await this.adminList();
    return all.find((x) => x.id === id)!;
  }

  private audit(
    db: Tx,
    admin: User,
    action: string,
    v: { id: string; kind: string; version: string },
    meta: RequestMeta,
    details: Record<string, unknown> = {},
  ) {
    return writeAudit(db, {
      actorId: admin.id,
      actorType: 'admin',
      action,
      resourceType: 'policy_version',
      resourceId: v.id,
      details: { kind: v.kind, version: v.version, ...details },
      requestId: meta.requestId,
      ip: meta.ip,
    });
  }

  async createDraft(admin: User, b: z.infer<typeof policyDraftCreateRequest>, meta: RequestMeta) {
    try {
      const v = await this.prisma.$transaction(async (tx) => {
        const v = await tx.policyVersion.create({
          data: {
            kind: b.kind,
            version: b.version,
            titleEn: b.title_en,
            titleAr: b.title_ar,
            bodyEn: b.body_en,
            bodyAr: b.body_ar,
            changeSummary: b.change_summary ?? null,
            material: b.material,
            createdById: admin.id,
          },
        });
        await this.audit(tx, admin, 'policy.draft_created', v, meta);
        return v;
      });
      return this.adminItem(v.id);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
        throw new ApiError('CONFLICT', 'policy.version_exists', { version: 'exists' });
      throw e;
    }
  }

  async updateDraft(
    admin: User,
    id: string,
    b: z.infer<typeof policyDraftUpdateRequest>,
    meta: RequestMeta,
  ) {
    assertUuid(id);
    await this.prisma.$transaction(async (tx) => {
      const v = await tx.policyVersion.findUnique({ where: { id } });
      if (!v) throw new ApiError('NOT_FOUND', 'common.not_found');
      if (v.state !== 'DRAFT') throw new ApiError('CONFLICT', 'policy.not_draft');
      await tx.policyVersion.update({
        where: { id },
        data: {
          ...(b.title_en !== undefined && { titleEn: b.title_en }),
          ...(b.title_ar !== undefined && { titleAr: b.title_ar }),
          ...(b.body_en !== undefined && { bodyEn: b.body_en }),
          ...(b.body_ar !== undefined && { bodyAr: b.body_ar }),
          ...(b.change_summary !== undefined && { changeSummary: b.change_summary }),
          ...(b.material !== undefined && { material: b.material }),
        },
      });
      await this.audit(tx, admin, 'policy.draft_updated', v, meta, {
        fields: Object.keys(b),
      });
    });
    return this.adminItem(id);
  }

  /**
   * Approve a draft: super-admin with a fresh TOTP code, recording the legal adviser's sign-off
   * reference and the effective date (not in the past). The text is frozen from then on.
   */
  async approve(
    admin: User,
    id: string,
    b: z.infer<typeof policyApproveRequest>,
    meta: RequestMeta,
  ) {
    assertUuid(id);
    const effective = new Date(b.effective_at);
    if (effective.getTime() < Date.now() - 60_000)
      throw new ApiError('VALIDATION_FAILED', 'common.validation', { effective_at: 'past' });
    await this.staff.stepUp(admin, b.totp_code, 'policy.approve', meta);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM policy_versions WHERE id = ${id}::uuid FOR UPDATE`;
      const v = await tx.policyVersion.findUnique({ where: { id } });
      if (!v) throw new ApiError('NOT_FOUND', 'common.not_found');
      if (v.state !== 'DRAFT') throw new ApiError('CONFLICT', 'policy.not_draft');
      await tx.policyVersion.update({
        where: { id },
        data: {
          state: 'APPROVED',
          approvedById: admin.id,
          approvedAt: new Date(),
          approvalReference: b.approval_reference,
          effectiveAt: effective,
        },
      });
      await this.audit(tx, admin, 'policy.approved', v, meta, {
        approval_reference: b.approval_reference,
        effective_at: effective.toISOString(),
        material: v.material,
      });
    });
    return this.adminItem(id);
  }

  async retire(admin: User, id: string, b: z.infer<typeof policyRetireRequest>, meta: RequestMeta) {
    assertUuid(id);
    await this.staff.stepUp(admin, b.totp_code, 'policy.retire', meta);
    await this.prisma.$transaction(async (tx) => {
      const v = await tx.policyVersion.findUnique({ where: { id } });
      if (!v) throw new ApiError('NOT_FOUND', 'common.not_found');
      if (v.state !== 'APPROVED') throw new ApiError('CONFLICT', 'policy.not_approved_state');
      await tx.policyVersion.update({
        where: { id },
        data: { state: 'RETIRED', retiredAt: new Date() },
      });
      await this.audit(tx, admin, 'policy.retired', v, meta, { reason: b.reason });
    });
    return this.adminItem(id);
  }

  async acceptances(q: z.infer<typeof adminAcceptanceQuery>, all = false) {
    const offset = all ? 0 : decodeOffset(q.cursor);
    const rows = await this.prisma.policyAcceptance.findMany({
      where: {
        ...(q.user_id && { userId: q.user_id }),
        ...(q.company_id && { companyId: q.company_id }),
      },
      include: {
        policyVersion: true,
        company: { select: { legalName: true } },
        user: { select: { email: true } },
      },
      orderBy: [{ acceptedAt: 'desc' }, { id: 'asc' }],
      skip: offset,
      take: all ? 10_000 : PAGE + 1,
    });
    const items = (all ? rows : rows.slice(0, PAGE)).map((r) => this.acceptanceItem(r, null));
    return { items, next: !all && rows.length > PAGE ? encodeOffset(offset + PAGE) : null };
  }

  /** Every acceptance for a user or company (CSV download), audited. */
  async exportAcceptances(
    admin: User,
    q: z.infer<typeof adminAcceptanceQuery>,
    meta: RequestMeta,
  ): Promise<PolicyAcceptanceItem[]> {
    const { items } = await this.acceptances(q, true);
    await writeAudit(this.prisma, {
      actorId: admin.id,
      actorType: 'admin',
      action: 'policy.acceptances_exported',
      resourceType: q.company_id ? 'company' : 'user',
      resourceId: (q.company_id ?? q.user_id)!,
      details: { rows: items.length },
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return items;
  }
}
