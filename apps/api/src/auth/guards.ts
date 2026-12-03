import {
  CanActivate,
  ExecutionContext,
  Inject,
  Injectable,
  SetMetadata,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  adminCapabilities,
  COMPANY_REAUTH_WINDOW_MS,
  type AdminCapability,
  type AdminRole,
} from '@app/contracts';
import type { PrismaClient, Session, User } from '@app/db';
import type { Request } from 'express';
import { ApiError } from '../common/api-error';
import { PRISMA } from '../infra/tokens';
import { cookieName } from './cookies';
import { SessionService } from './session.service';

export interface AuthContext {
  session: Session;
  user: User;
  /** Admin scope only. */
  adminRoles?: AdminRole[];
  /** Company scope: two-step sign-in applies to this user (enabled, or mandatory by role). */
  mfaRequired?: boolean;
}

export type AuthedRequest = Request & { auth?: AuthContext };

const ALLOW_UNVERIFIED = 'auth:allowUnverifiedEmail';
const ALLOW_PENDING_MFA = 'auth:allowPendingMfa';
const ADMIN_CAPABILITY = 'auth:adminCapability';
const SENSITIVE = 'auth:sensitive';

/** Route may be used before the email address is verified (e.g. /me, resend, logout). */
export const AllowUnverifiedEmail = () => SetMetadata(ALLOW_UNVERIFIED, true);
/** Route usable before the second sign-in step completes (enrolment / verification only). */
export const AllowPendingMfa = () => SetMetadata(ALLOW_PENDING_MFA, true);
/**
 * Phase 9K: sensitive company action (team and account management, data rights, supplier
 * cancellation with refund). Needs two-step sign-in and a TOTP confirmation in the last
 * COMPANY_REAUTH_WINDOW_MS (sign-in or POST /me/mfa/reauth).
 */
export const SensitiveAction = () => SetMetadata(SENSITIVE, true);
/** Admin route requires this capability (docs/04-admin.md role matrix). */
export const RequireAdmin = (capability: AdminCapability) =>
  SetMetadata(ADMIN_CAPABILITY, capability);

export const Auth = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthContext => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.auth) throw new ApiError('UNAUTHENTICATED', 'auth.unauthenticated');
  return req.auth;
});

/**
 * Company users: valid COMPANY-scope session from the company cookie. Admin cookies are ignored.
 * Phase 9K: when two-step sign-in applies (enabled, or mandatory because the user holds an owner
 * or finance role anywhere), every route except the enrolment and verification ones refuses a
 * session that has not passed the second step. This is server-side and per request.
 */
@Injectable()
export class CompanyAuthGuard implements CanActivate {
  constructor(
    private readonly sessions: SessionService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const token = req.cookies?.[cookieName(this.sessions.appEnv, 'company')] as string | undefined;
    const resolved = await this.sessions.resolve(token, 'COMPANY');
    if (!resolved) throw new ApiError('UNAUTHENTICATED', 'auth.unauthenticated');
    const allowUnverified = this.reflector.getAllAndOverride<boolean>(ALLOW_UNVERIFIED, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!allowUnverified && !resolved.user.emailVerifiedAt) {
      throw new ApiError('FORBIDDEN', 'auth.email_not_verified');
    }
    const mfaRequired =
      resolved.user.mfaEnabled || (await this.sessions.mfaRequiredByRole(resolved.user.id));
    const allowPending = this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_MFA, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (mfaRequired && !allowPending) {
      if (!resolved.user.mfaEnabled) throw new ApiError('FORBIDDEN', 'auth.mfa_enrolment_required');
      if (!resolved.session.mfaVerifiedAt) throw new ApiError('FORBIDDEN', 'auth.mfa_required');
    }
    const sensitive = this.reflector.getAllAndOverride<boolean>(SENSITIVE, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (sensitive) {
      if (!resolved.user.mfaEnabled) throw new ApiError('FORBIDDEN', 'auth.mfa_enrolment_required');
      const at = resolved.session.mfaReauthAt?.getTime() ?? 0;
      if (Date.now() - at > COMPANY_REAUTH_WINDOW_MS)
        throw new ApiError('FORBIDDEN', 'auth.reauth_required');
    }
    req.auth = { ...resolved, mfaRequired };
    return true;
  }
}

/** Platform admins: ADMIN-scope session from the admin cookie, MFA verified, capability checked. */
@Injectable()
export class AdminAuthGuard implements CanActivate {
  constructor(
    private readonly sessions: SessionService,
    private readonly reflector: Reflector,
    @Inject(PRISMA) private readonly prisma: PrismaClient,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<AuthedRequest>();
    const token = req.cookies?.[cookieName(this.sessions.appEnv, 'admin')] as string | undefined;
    const resolved = await this.sessions.resolve(token, 'ADMIN');
    if (!resolved) throw new ApiError('UNAUTHENTICATED', 'auth.unauthenticated');
    const allowPending = this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_MFA, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (!allowPending && !resolved.session.mfaVerifiedAt) {
      throw new ApiError('UNAUTHENTICATED', 'admin.mfa_required');
    }
    const memberships = await this.prisma.adminMembership.findMany({
      where: { userId: resolved.user.id, active: true },
      select: { role: true },
    });
    const roles = memberships.map((m) => m.role as AdminRole);
    if (roles.length === 0) throw new ApiError('FORBIDDEN', 'admin.no_role');
    const required = this.reflector.getAllAndOverride<AdminCapability | undefined>(
      ADMIN_CAPABILITY,
      [ctx.getHandler(), ctx.getClass()],
    );
    if (required && !adminCapabilities(roles).includes(required)) {
      throw new ApiError('FORBIDDEN', 'admin.forbidden');
    }
    req.auth = { ...resolved, adminRoles: roles };
    return true;
  }
}
