import { Inject, Injectable } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import { COMPANY_REAUTH_WINDOW_MS, type CompanyMfaStatus } from '@app/contracts';
import {
  enqueueEmail,
  writeAudit,
  type PrismaClient,
  type Session,
  type Tx,
  type User,
} from '@app/db';
import { MfaService } from '../admin/mfa.service';
import { StaffService } from '../admin/staff.service';
import { ApiError } from '../common/api-error';
import { RateLimitService } from '../common/rate-limit.service';
import type { RequestMeta } from '../common/request-context';
import { APP_ENV, PRISMA } from '../infra/tokens';
import { SessionService } from './session.service';

type Change =
  | 'enabled'
  | 'disabled'
  | 'recovery_codes'
  | 'recovery_code_used'
  | 'reset_by_owner'
  | 'reset_by_platform';

/** A pending platform reset of a company user's authenticator expires after this. */
const RESET_TTL_MS = 72 * 3600_000;

const assertId = (id: string) => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new ApiError('NOT_FOUND', 'common.not_found');
};

/**
 * Phase 9K (founder decision Q8): two-step sign-in for company users, on the same TOTP stack as
 * platform staff (otplib, AES-256-GCM secret at rest, hashed single-use recovery codes, replay
 * block per code). Mandatory for owners and finance roles; optional for everyone else.
 *
 * Recovery ladder (docs/security/company-mfa.md): recovery code at sign-in -> owner resets a
 * non-owner member -> two different platform staff reset after an identity check.
 */
@Injectable()
export class CompanyMfaService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly mfa: MfaService,
    private readonly sessions: SessionService,
    private readonly limits: RateLimitService,
    private readonly staff: StaffService,
  ) {}

  async status(user: User, session: Session): Promise<CompanyMfaStatus> {
    const required = await this.sessions.mfaRequiredByRole(user.id);
    const verified = user.mfaEnabled && session.mfaVerifiedAt !== null;
    const reauthAt = session.mfaReauthAt?.getTime();
    const until = reauthAt ? reauthAt + COMPANY_REAUTH_WINDOW_MS : null;
    return {
      enabled: user.mfaEnabled,
      required,
      verified,
      reauth_until: verified && until && until > Date.now() ? new Date(until).toISOString() : null,
      recovery_codes_remaining: user.mfaEnabled ? await this.mfa.remaining(user.id) : 0,
    };
  }

  private audit(
    tx: Tx | PrismaClient,
    actor: User,
    action: string,
    targetId: string,
    meta: RequestMeta,
    details?: Record<string, unknown>,
    actorType: 'user' | 'admin' = 'user',
  ) {
    return writeAudit(tx, {
      actorId: actor.id,
      actorType,
      action,
      resourceType: 'user',
      resourceId: targetId,
      ...(details ? { details } : {}),
      requestId: meta.requestId,
      ip: meta.ip,
    });
  }

  private notify(tx: Tx, user: User, change: Change) {
    return enqueueEmail(tx, {
      template: 'mfa_changed',
      to: user.email,
      locale: user.locale,
      vars: {
        name: user.fullName ?? '',
        change,
        login_url: `${this.env.WEB_ORIGIN}/${user.locale}/login`,
      },
    });
  }

  private async checkCode(user: User, code: string, meta: RequestMeta, purpose: string) {
    await this.limits.consume('mfa_user', user.id);
    const valid = await this.mfa.verifyTotp(user.id, user.mfaSecretEnc, code);
    if (!valid) {
      await this.audit(this.prisma, user, 'auth.mfa_failed', user.id, meta, { for: purpose });
      throw new ApiError('VALIDATION_FAILED', 'auth.mfa_code_invalid', { code: 'invalid' });
    }
  }

  // ---------------------------------------------------------------- enrolment

  async startEnrolment(user: User) {
    if (user.mfaEnabled) throw new ApiError('CONFLICT', 'auth.mfa_already_enabled');
    return this.mfa.startEnrolment(user.id, user.email, this.env.APP_NAME);
  }

  /**
   * Confirms the first code, turns two-step sign-in on, issues recovery codes, signs out every
   * other session and marks this one verified. Returns the codes (shown once) and a new token.
   */
  async confirmEnrolment(user: User, session: Session, code: string, meta: RequestMeta) {
    await this.limits.consume('mfa_user', user.id);
    const fresh = await this.prisma.user.findUniqueOrThrow({ where: { id: user.id } });
    if (fresh.mfaEnabled) throw new ApiError('CONFLICT', 'auth.mfa_already_enabled');
    if (!fresh.mfaSecretEnc) throw new ApiError('CONFLICT', 'auth.mfa_enrolment_not_started');
    if (!(await this.mfa.verifyTotp(user.id, fresh.mfaSecretEnc, code)))
      throw new ApiError('VALIDATION_FAILED', 'auth.mfa_code_invalid', { code: 'invalid' });
    const codes = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { mfaEnabled: true } });
      const c = await this.mfa.issueRecoveryCodes(tx, user.id);
      const revoked = await tx.session.updateMany({
        where: { userId: user.id, revokedAt: null, id: { not: session.id } },
        data: { revokedAt: new Date() },
      });
      await this.audit(tx, user, 'auth.mfa_enabled', user.id, meta, {
        other_sessions_revoked: revoked.count,
      });
      await this.notify(tx, fresh, 'enabled');
      return c;
    });
    const token = await this.sessions.rotateCompanyAfterMfa(session.id);
    return { recovery_codes: codes, token };
  }

  // ---------------------------------------------------------------- sign-in second step

  async verifySignIn(
    user: User,
    session: Session,
    input: { code?: string; recovery_code?: string },
    meta: RequestMeta,
  ): Promise<string> {
    await this.limits.consume('mfa_user', user.id);
    if (!user.mfaEnabled) throw new ApiError('CONFLICT', 'auth.mfa_not_enabled');
    const viaRecovery = input.recovery_code !== undefined;
    const valid = viaRecovery
      ? await this.mfa.useRecoveryCode(user.id, input.recovery_code!)
      : await this.mfa.verifyTotp(user.id, user.mfaSecretEnc, input.code!);
    await this.prisma.$transaction(async (tx) => {
      await writeAudit(tx, {
        actorId: user.id,
        actorType: 'user',
        action: valid
          ? viaRecovery
            ? 'auth.mfa_recovery_code_used'
            : 'auth.mfa_verified'
          : 'auth.mfa_failed',
        resourceType: 'session',
        resourceId: session.id,
        requestId: meta.requestId,
        ip: meta.ip,
      });
      if (valid && viaRecovery) await this.notify(tx, user, 'recovery_code_used');
    });
    if (!valid)
      throw new ApiError('VALIDATION_FAILED', 'auth.mfa_code_invalid', {
        [viaRecovery ? 'recovery_code' : 'code']: 'invalid',
      });
    return this.sessions.rotateCompanyAfterMfa(session.id);
  }

  /** Step-up: a fresh TOTP code opens a short window for sensitive actions. */
  async reauth(user: User, session: Session, code: string, meta: RequestMeta) {
    if (!user.mfaEnabled) throw new ApiError('FORBIDDEN', 'auth.mfa_enrolment_required');
    await this.checkCode(user, code, meta, 'reauth');
    const at = await this.sessions.markReauth(session.id);
    await writeAudit(this.prisma, {
      actorId: user.id,
      actorType: 'user',
      action: 'auth.mfa_reauthenticated',
      resourceType: 'session',
      resourceId: session.id,
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return { reauth_until: new Date(at.getTime() + COMPANY_REAUTH_WINDOW_MS).toISOString() };
  }

  // ---------------------------------------------------------------- self-service changes

  async regenerateRecoveryCodes(user: User, code: string, meta: RequestMeta) {
    if (!user.mfaEnabled) throw new ApiError('CONFLICT', 'auth.mfa_not_enabled');
    await this.checkCode(user, code, meta, 'recovery_codes');
    const codes = await this.prisma.$transaction(async (tx) => {
      const c = await this.mfa.issueRecoveryCodes(tx, user.id);
      await this.audit(tx, user, 'auth.mfa_recovery_codes_regenerated', user.id, meta);
      await this.notify(tx, user, 'recovery_codes');
      return c;
    });
    return { recovery_codes: codes };
  }

  /** Only when no role makes it mandatory. Other sessions are signed out. */
  async disable(user: User, session: Session, code: string, meta: RequestMeta) {
    if (!user.mfaEnabled) throw new ApiError('CONFLICT', 'auth.mfa_not_enabled');
    if (await this.sessions.mfaRequiredByRole(user.id))
      throw new ApiError('FORBIDDEN', 'auth.mfa_required_for_role');
    await this.checkCode(user, code, meta, 'disable');
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { mfaEnabled: false, mfaSecretEnc: null },
      });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId: user.id } });
      await tx.session.updateMany({
        where: { userId: user.id, revokedAt: null, id: { not: session.id } },
        data: { revokedAt: new Date() },
      });
      await tx.session.update({
        where: { id: session.id },
        data: { mfaVerifiedAt: null, mfaReauthAt: null },
      });
      await this.audit(tx, user, 'auth.mfa_disabled', user.id, meta);
      await this.notify(tx, user, 'disabled');
    });
  }

  // ---------------------------------------------------------------- owner resets a member

  /**
   * A company owner resets the authenticator of a member of the same workspace who lost it.
   * Owners themselves are reset only by platform staff (two people), never by another owner,
   * so one compromised owner account cannot take over another owner's.
   */
  async ownerResetMember(owner: User, membershipId: string, reason: string, meta: RequestMeta) {
    assertId(membershipId);
    const target = await this.prisma.membership.findUnique({
      where: { id: membershipId },
      include: { user: true },
    });
    if (!target || target.status !== 'ACTIVE') throw new ApiError('NOT_FOUND', 'common.not_found');
    const ownerMembership = await this.prisma.membership.findFirst({
      where: {
        userId: owner.id,
        workspaceId: target.workspaceId,
        status: 'ACTIVE',
        role: 'OWNER',
      },
    });
    if (!ownerMembership) throw new ApiError('NOT_FOUND', 'common.not_found');
    if (target.userId === owner.id) throw new ApiError('CONFLICT', 'auth.mfa_reset_not_self');
    const ownsAnywhere = await this.prisma.membership.count({
      where: { userId: target.userId, status: 'ACTIVE', role: 'OWNER' },
    });
    if (ownsAnywhere > 0) throw new ApiError('FORBIDDEN', 'auth.mfa_reset_owner_platform_only');
    if (!target.user.mfaEnabled) throw new ApiError('CONFLICT', 'auth.mfa_not_enabled');
    await this.prisma.$transaction(async (tx) => {
      await this.clearMfa(tx, target.userId);
      await this.audit(tx, owner, 'auth.mfa_reset_by_owner', target.userId, meta, {
        reason,
        membership_id: membershipId,
        workspace_id: target.workspaceId,
      });
      await this.notify(tx, target.user, 'reset_by_owner');
    });
    return { ok: true as const };
  }

  private async clearMfa(tx: Tx, userId: string) {
    await tx.user.update({
      where: { id: userId },
      data: { mfaEnabled: false, mfaSecretEnc: null },
    });
    await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
    await tx.session.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  // ---------------------------------------------------------------- platform dual-control reset

  private async mapResets(
    rows: {
      id: string;
      targetUserId: string;
      requestedById: string;
      decidedById: string | null;
      reason: string;
      verificationNote: string | null;
      state: string;
      decidedAt: Date | null;
      decisionReason: string | null;
      expiresAt: Date;
      createdAt: Date;
    }[],
    viewer: User,
  ) {
    const ids = [...new Set(rows.flatMap((r) => [r.targetUserId, r.requestedById, r.decidedById]))];
    const users = await this.prisma.user.findMany({
      where: { id: { in: ids.filter((x): x is string => !!x) } },
      select: { id: true, email: true, fullName: true },
    });
    const by = new Map(users.map((u) => [u.id, u]));
    const name = (id: string | null) =>
      id ? (by.get(id)?.fullName ?? by.get(id)?.email ?? '') : null;
    const now = Date.now();
    return rows.map((r) => ({
      id: r.id,
      target_user_id: r.targetUserId,
      target_email: by.get(r.targetUserId)?.email ?? '',
      requested_by: name(r.requestedById) ?? '',
      requested_by_me: r.requestedById === viewer.id,
      reason: r.reason,
      verification_note: r.verificationNote ?? '',
      state: (r.state === 'PENDING' && r.expiresAt.getTime() <= now ? 'EXPIRED' : r.state) as
        | 'PENDING'
        | 'APPROVED'
        | 'REJECTED'
        | 'EXPIRED',
      decided_by: name(r.decidedById),
      decided_at: r.decidedAt?.toISOString() ?? null,
      decision_reason: r.decisionReason,
      expires_at: r.expiresAt.toISOString(),
      created_at: r.createdAt.toISOString(),
    }));
  }

  async listPlatformResets(viewer: User) {
    const rows = await this.prisma.adminMfaReset.findMany({
      where: { kind: 'COMPANY' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
    return this.mapResets(rows, viewer);
  }

  private async platformReset(viewer: User, id: string) {
    const row = await this.prisma.adminMfaReset.findFirst({ where: { id, kind: 'COMPANY' } });
    if (!row) throw new ApiError('NOT_FOUND', 'common.not_found');
    return (await this.mapResets([row], viewer))[0]!;
  }

  /** First staff member: after checking identity and authority out of band, opens a request. */
  async requestPlatformReset(
    admin: User,
    targetId: string,
    b: { reason: string; verification_note: string },
    meta: RequestMeta,
  ) {
    assertId(targetId);
    const id = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${targetId}::uuid FOR UPDATE`;
      const target = await tx.user.findUnique({ where: { id: targetId } });
      if (!target || target.accountType !== 'COMPANY')
        throw new ApiError('NOT_FOUND', 'common.not_found');
      if (!target.mfaEnabled) throw new ApiError('CONFLICT', 'auth.mfa_not_enabled');
      await tx.adminMfaReset.updateMany({
        where: { targetUserId: targetId, state: 'PENDING', expiresAt: { lte: new Date() } },
        data: { state: 'REJECTED', decisionReason: 'expired', decidedAt: new Date() },
      });
      if (await tx.adminMfaReset.count({ where: { targetUserId: targetId, state: 'PENDING' } }))
        throw new ApiError('CONFLICT', 'staff.mfa_reset_pending');
      const r = await tx.adminMfaReset.create({
        data: {
          kind: 'COMPANY',
          targetUserId: targetId,
          requestedById: admin.id,
          reason: b.reason,
          verificationNote: b.verification_note,
          expiresAt: new Date(Date.now() + RESET_TTL_MS),
        },
      });
      await this.audit(
        tx,
        admin,
        'user.mfa_reset_requested',
        targetId,
        meta,
        { reset_id: r.id, reason: b.reason },
        'admin',
      );
      return r.id;
    });
    return this.platformReset(admin, id);
  }

  /** Second staff member (never the requester) decides; approval needs their own fresh code. */
  async decidePlatformReset(
    admin: User,
    id: string,
    b: { approve: boolean; reason: string; totp_code?: string },
    meta: RequestMeta,
  ) {
    assertId(id);
    const head = await this.prisma.adminMfaReset.findFirst({ where: { id, kind: 'COMPANY' } });
    if (!head) throw new ApiError('NOT_FOUND', 'common.not_found');
    if (b.approve && head.requestedById === admin.id)
      throw new ApiError('FORBIDDEN', 'staff.mfa_reset_second_admin');
    if (b.approve)
      await this.staff.stepUp(admin, b.totp_code ?? '', 'user.mfa_reset_approve', meta);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM admin_mfa_resets WHERE id = ${id}::uuid FOR UPDATE`;
      const r = await tx.adminMfaReset.findUniqueOrThrow({ where: { id } });
      if (r.state !== 'PENDING') throw new ApiError('CONFLICT', 'common.stale_state');
      if (r.expiresAt.getTime() <= Date.now())
        throw new ApiError('CONFLICT', 'staff.mfa_reset_expired');
      await tx.adminMfaReset.update({
        where: { id },
        data: {
          state: b.approve ? 'APPROVED' : 'REJECTED',
          decidedById: admin.id,
          decidedAt: new Date(),
          decisionReason: b.reason,
        },
      });
      if (b.approve) {
        const target = await tx.user.findUniqueOrThrow({ where: { id: r.targetUserId } });
        await this.clearMfa(tx, r.targetUserId);
        await this.notify(tx, target, 'reset_by_platform');
      }
      await this.audit(
        tx,
        admin,
        b.approve ? 'user.mfa_reset_approved' : 'user.mfa_reset_rejected',
        r.targetUserId,
        meta,
        { reset_id: id, requested_by: r.requestedById, reason: b.reason },
        'admin',
      );
    });
    return this.platformReset(admin, id);
  }
}
