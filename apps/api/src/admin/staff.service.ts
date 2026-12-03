import { Inject, Injectable } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import { type AdminRole, weakPasswordReason } from '@app/contracts';
import {
  enqueueEmail,
  writeAudit,
  type AdminMfaReset,
  type PrismaClient,
  type Tx,
  type User,
} from '@app/db';
import { PasswordService } from '../auth/password.service';
import { UserTokenService } from '../auth/tokens.service';
import { ApiError } from '../common/api-error';
import { RateLimitService } from '../common/rate-limit.service';
import type { RequestMeta } from '../common/request-context';
import { APP_ENV, PRISMA } from '../infra/tokens';
import { MfaService } from './mfa.service';

/** A pending authenticator reset expires if no second super-admin approves it in time. */
export const MFA_RESET_TTL_MS = 24 * 3_600_000;

const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function assertId(id: string) {
  if (!uuidRe.test(id)) throw new ApiError('NOT_FOUND', 'common.not_found');
}

/**
 * Phase 9B staff lifecycle (audit SEC-11, roadmap P1-10): invitations, suspension and
 * reactivation, dual-controlled authenticator reset and recovery-code regeneration, so no one needs
 * terminal or database access to onboard or offboard staff. The CLI (`admin:create`) stays as the
 * audited break-glass path for the very first super-admin.
 *
 * Rules: every change is audited with a reason; sensitive changes need a fresh TOTP code from the
 * acting super-admin; nobody can suspend themselves or remove the last active super-admin; an
 * authenticator reset needs two different super-admins, neither of them the target, and never
 * bypasses the password: the target signs in with their password and must enrol a new
 * authenticator before reaching anything else.
 */
@Injectable()
export class StaffService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(APP_ENV) private readonly env: AppEnv,
    private readonly mfa: MfaService,
    private readonly tokens: UserTokenService,
    private readonly passwords: PasswordService,
    private readonly limits: RateLimitService,
  ) {}

  async stepUp(admin: User, code: string, action: string, meta: RequestMeta) {
    await this.limits.consume('mfa_user', admin.id);
    if (!(await this.mfa.verifyTotp(admin.id, admin.mfaSecretEnc, code))) {
      await writeAudit(this.prisma, {
        actorId: admin.id,
        actorType: 'admin',
        action: 'admin.step_up_failed',
        resourceType: 'admin_session',
        details: { for: action },
        requestId: meta.requestId,
        ip: meta.ip,
      });
      throw new ApiError('VALIDATION_FAILED', 'admin.mfa_code_invalid', { totp_code: 'invalid' });
    }
  }

  private audit(
    tx: Tx | PrismaClient,
    admin: User,
    action: string,
    targetId: string,
    meta: RequestMeta,
    reason?: string,
    details?: Record<string, unknown>,
  ) {
    return writeAudit(tx, {
      actorId: admin.id,
      actorType: 'admin',
      action,
      resourceType: 'user',
      resourceId: targetId,
      reason,
      details,
      requestId: meta.requestId,
      ip: meta.ip,
    });
  }

  // ---------------------------------------------------------------- list

  async staff(onlyId?: string) {
    const admins = await this.prisma.user.findMany({
      where: { accountType: 'PLATFORM_ADMIN', ...(onlyId ? { id: onlyId } : {}) },
      include: {
        adminMemberships: { where: { active: true } },
        mfaResetsTarget: { where: { state: 'PENDING', expiresAt: { gt: new Date() } } },
      },
      // Newest first: recent invitations and changes are what staff managers look for.
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    const last = await this.prisma.session.groupBy({
      by: ['userId'],
      where: { userId: { in: admins.map((a) => a.id) }, scope: 'ADMIN' },
      _max: { createdAt: true },
    });
    const lastBy = new Map(last.map((l) => [l.userId, l._max?.createdAt ?? null]));
    return admins.map((u) => ({
      id: u.id,
      email: u.email,
      full_name: u.fullName,
      roles: u.adminMemberships.map((m) => m.role as AdminRole).sort(),
      mfa_enabled: u.mfaEnabled,
      status: u.status,
      invitation_pending: u.passwordHash === null,
      last_sign_in_at: lastBy.get(u.id)?.toISOString() ?? null,
      pending_mfa_reset_id: u.mfaResetsTarget[0]?.id ?? null,
    }));
  }

  async staffMember(id: string) {
    const [item] = await this.staff(id);
    if (!item) throw new ApiError('NOT_FOUND', 'common.not_found');
    return item;
  }

  // ---------------------------------------------------------------- invitations

  async invite(
    admin: User,
    b: {
      email: string;
      full_name: string;
      roles: AdminRole[];
      locale: 'en' | 'ar';
      reason: string;
      totp_code: string;
    },
    meta: RequestMeta,
  ) {
    await this.stepUp(admin, b.totp_code, 'staff.invite', meta);
    const id = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { email: b.email } });
      if (existing && (existing.accountType !== 'PLATFORM_ADMIN' || existing.passwordHash !== null))
        throw new ApiError('CONFLICT', 'staff.email_in_use');
      const user =
        existing ??
        (await tx.user.create({
          data: {
            email: b.email,
            fullName: b.full_name,
            accountType: 'PLATFORM_ADMIN',
            locale: b.locale,
            passwordHash: null,
          },
        }));
      for (const role of b.roles)
        await tx.adminMembership.upsert({
          where: { userId_role: { userId: user.id, role } },
          create: { userId: user.id, role },
          update: { active: true },
        });
      await tx.adminMembership.updateMany({
        where: { userId: user.id, role: { notIn: b.roles } },
        data: { active: false },
      });
      const token = await this.tokens.issue(tx, user.id, 'ADMIN_INVITE');
      await enqueueEmail(tx, {
        template: 'admin_invitation',
        to: user.email,
        locale: b.locale,
        vars: {
          name: b.full_name,
          inviter: admin.fullName ?? admin.email,
          roles: b.roles.join(', '),
          accept_url: `${this.env.ADMIN_ORIGIN}/${b.locale}/admin/accept-invitation#token=${token}`,
        },
      });
      await this.audit(
        tx,
        admin,
        existing ? 'staff.reinvited' : 'staff.invited',
        user.id,
        meta,
        b.reason,
        {
          roles: [...b.roles].sort(),
        },
      );
      return user.id;
    });
    return this.staffMember(id);
  }

  /** The invitee sets a password (public, admin origin). TOTP enrolment follows at first sign-in. */
  async acceptInvitation(token: string, password: string, meta: RequestMeta) {
    await this.limits.consume('token_ip', meta.ip ?? 'unknown');
    const hash = await this.passwords.hash(password);
    await this.prisma.$transaction(async (tx) => {
      const userId = await this.tokens.consume(tx, token, 'ADMIN_INVITE');
      if (!userId)
        throw new ApiError('VALIDATION_FAILED', 'auth.token_invalid', { token: 'invalid' });
      const user = await tx.user.findUniqueOrThrow({ where: { id: userId } });
      if (user.accountType !== 'PLATFORM_ADMIN' || user.passwordHash !== null)
        throw new ApiError('VALIDATION_FAILED', 'auth.token_invalid', { token: 'invalid' });
      const weak = weakPasswordReason(password, { email: user.email, names: [user.fullName] });
      if (weak)
        throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', { password: weak });
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash: hash, emailVerifiedAt: new Date(), mfaEnabled: false },
      });
      await writeAudit(tx, {
        actorId: userId,
        actorType: 'admin',
        action: 'staff.invitation_accepted',
        resourceType: 'user',
        resourceId: userId,
        requestId: meta.requestId,
        ip: meta.ip,
      });
    });
    return { ok: true as const };
  }

  // ---------------------------------------------------------------- suspension

  private async assertNotLastSuperAdmin(tx: Tx, userId: string) {
    await tx.$queryRaw`SELECT id FROM admin_memberships WHERE role = 'SUPER_ADMIN' FOR UPDATE`;
    const isSuper = await tx.adminMembership.count({
      where: { userId, role: 'SUPER_ADMIN', active: true },
    });
    if (!isSuper) return;
    const others = await tx.adminMembership.count({
      where: {
        role: 'SUPER_ADMIN',
        active: true,
        userId: { not: userId },
        user: { status: 'ACTIVE' },
      },
    });
    if (others === 0) throw new ApiError('CONFLICT', 'admin.last_super_admin');
  }

  async suspend(
    admin: User,
    id: string,
    b: { reason: string; totp_code: string },
    meta: RequestMeta,
  ) {
    assertId(id);
    if (id === admin.id) throw new ApiError('CONFLICT', 'staff.not_self');
    await this.stepUp(admin, b.totp_code, 'staff.suspend', meta);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`;
      const target = await tx.user.findUnique({ where: { id } });
      if (!target || target.accountType !== 'PLATFORM_ADMIN')
        throw new ApiError('NOT_FOUND', 'common.not_found');
      if (target.status !== 'ACTIVE') throw new ApiError('CONFLICT', 'common.stale_state');
      await this.assertNotLastSuperAdmin(tx, id);
      await tx.user.update({ where: { id }, data: { status: 'DISABLED' } });
      const revoked = await tx.session.updateMany({
        where: { userId: id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      // A pending invitation or authenticator reset no longer applies.
      await tx.userToken.updateMany({
        where: { userId: id, usedAt: null },
        data: { usedAt: new Date() },
      });
      await tx.adminMfaReset.updateMany({
        where: { targetUserId: id, state: 'PENDING' },
        data: { state: 'REJECTED', decisionReason: 'staff_suspended', decidedAt: new Date() },
      });
      await this.audit(tx, admin, 'staff.suspended', id, meta, b.reason, {
        sessions_revoked: revoked.count,
      });
    });
    return this.staffMember(id);
  }

  async reactivate(
    admin: User,
    id: string,
    b: { reason: string; totp_code: string },
    meta: RequestMeta,
  ) {
    assertId(id);
    if (id === admin.id) throw new ApiError('CONFLICT', 'staff.not_self');
    await this.stepUp(admin, b.totp_code, 'staff.reactivate', meta);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${id}::uuid FOR UPDATE`;
      const target = await tx.user.findUnique({ where: { id } });
      if (!target || target.accountType !== 'PLATFORM_ADMIN')
        throw new ApiError('NOT_FOUND', 'common.not_found');
      if (target.status !== 'DISABLED') throw new ApiError('CONFLICT', 'common.stale_state');
      await tx.user.update({ where: { id }, data: { status: 'ACTIVE' } });
      await this.audit(tx, admin, 'staff.reactivated', id, meta, b.reason);
    });
    return this.staffMember(id);
  }

  // ---------------------------------------------------------------- authenticator reset

  private async mapResets(rows: AdminMfaReset[], viewer: User) {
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

  async listResets(viewer: User, state?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED') {
    const now = new Date();
    const rows = await this.prisma.adminMfaReset.findMany({
      where: {
        kind: 'STAFF',
        ...(state === 'PENDING'
          ? { state: 'PENDING', expiresAt: { gt: now } }
          : state === 'EXPIRED'
            ? { state: 'PENDING', expiresAt: { lte: now } }
            : state
              ? { state }
              : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
    return this.mapResets(rows, viewer);
  }

  private async reset(viewer: User, id: string) {
    const row = await this.prisma.adminMfaReset.findFirst({ where: { id, kind: 'STAFF' } });
    if (!row) throw new ApiError('NOT_FOUND', 'common.not_found');
    return (await this.mapResets([row], viewer))[0]!;
  }

  /** First super-admin: request a reset for a staff member who lost their authenticator. */
  async requestReset(admin: User, targetId: string, reason: string, meta: RequestMeta) {
    assertId(targetId);
    if (targetId === admin.id) throw new ApiError('CONFLICT', 'staff.not_self');
    const id = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM users WHERE id = ${targetId}::uuid FOR UPDATE`;
      const target = await tx.user.findUnique({ where: { id: targetId } });
      if (!target || target.accountType !== 'PLATFORM_ADMIN')
        throw new ApiError('NOT_FOUND', 'common.not_found');
      if (target.status !== 'ACTIVE' || !target.mfaEnabled)
        throw new ApiError('CONFLICT', 'staff.mfa_reset_not_applicable');
      // An expired pending request is closed before a new one is opened.
      await tx.adminMfaReset.updateMany({
        where: { targetUserId: targetId, state: 'PENDING', expiresAt: { lte: new Date() } },
        data: { state: 'REJECTED', decisionReason: 'expired', decidedAt: new Date() },
      });
      if (await tx.adminMfaReset.count({ where: { targetUserId: targetId, state: 'PENDING' } }))
        throw new ApiError('CONFLICT', 'staff.mfa_reset_pending');
      const r = await tx.adminMfaReset.create({
        data: {
          targetUserId: targetId,
          requestedById: admin.id,
          reason,
          expiresAt: new Date(Date.now() + MFA_RESET_TTL_MS),
        },
      });
      await this.audit(tx, admin, 'staff.mfa_reset_requested', targetId, meta, reason, {
        reset_id: r.id,
      });
      return r.id;
    });
    return this.reset(admin, id);
  }

  /** Second super-admin (not the requester, not the target) approves with a fresh TOTP code. */
  async decideReset(
    admin: User,
    id: string,
    approve: boolean,
    b: { reason: string; totp_code?: string },
    meta: RequestMeta,
  ) {
    assertId(id);
    const head = await this.prisma.adminMfaReset.findFirst({ where: { id, kind: 'STAFF' } });
    if (!head) throw new ApiError('NOT_FOUND', 'common.not_found');
    if (approve && (head.requestedById === admin.id || head.targetUserId === admin.id))
      throw new ApiError('FORBIDDEN', 'staff.mfa_reset_second_admin');
    if (approve) await this.stepUp(admin, b.totp_code ?? '', 'staff.mfa_reset_approve', meta);
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM admin_mfa_resets WHERE id = ${id}::uuid FOR UPDATE`;
      const r = await tx.adminMfaReset.findUniqueOrThrow({ where: { id } });
      if (r.state !== 'PENDING') throw new ApiError('CONFLICT', 'common.stale_state');
      if (r.expiresAt.getTime() <= Date.now())
        throw new ApiError('CONFLICT', 'staff.mfa_reset_expired');
      const now = new Date();
      await tx.adminMfaReset.update({
        where: { id },
        data: {
          state: approve ? 'APPROVED' : 'REJECTED',
          decidedById: admin.id,
          decidedAt: now,
          decisionReason: b.reason,
        },
      });
      if (approve) {
        const target = await tx.user.update({
          where: { id: r.targetUserId },
          data: { mfaEnabled: false, mfaSecretEnc: null },
        });
        await tx.mfaRecoveryCode.deleteMany({ where: { userId: r.targetUserId } });
        await tx.session.updateMany({
          where: { userId: r.targetUserId, revokedAt: null },
          data: { revokedAt: now },
        });
        await enqueueEmail(tx, {
          template: 'admin_mfa_reset',
          to: target.email,
          locale: target.locale,
          vars: {
            name: target.fullName ?? '',
            login_url: `${this.env.ADMIN_ORIGIN}/${target.locale}/admin/login`,
          },
        });
      }
      await this.audit(
        tx,
        admin,
        approve ? 'staff.mfa_reset_approved' : 'staff.mfa_reset_rejected',
        r.targetUserId,
        meta,
        b.reason,
        { reset_id: id, requested_by: r.requestedById },
      );
    });
    return this.reset(admin, id);
  }

  // ---------------------------------------------------------------- recovery codes

  /** Any admin: replace their own recovery codes after confirming a current TOTP code. */
  async regenerateRecoveryCodes(admin: User, code: string, meta: RequestMeta) {
    if (!admin.mfaEnabled) throw new ApiError('CONFLICT', 'admin.mfa_not_enrolled');
    await this.stepUp(admin, code, 'mfa.recovery_codes', meta);
    const codes = await this.prisma.$transaction(async (tx) => {
      const c = await this.mfa.issueRecoveryCodes(tx, admin.id);
      await this.audit(tx, admin, 'admin.mfa_recovery_codes_regenerated', admin.id, meta);
      return c;
    });
    return { recovery_codes: codes };
  }
}
