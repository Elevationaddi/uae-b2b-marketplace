import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { AppEnv } from '@app/config';
import {
  companyMfaCodeRequest,
  companyMfaDisableRequest,
  companyMfaResetCreateRequest,
  companyMfaResetDecisionRequest,
  memberMfaResetRequest,
  mfaVerifyRequest,
} from '@app/contracts';
import type { Request, Response } from 'express';
import { randomToken } from '../common/crypto';
import { requestMeta } from '../common/request-context';
import { parse } from '../common/validation';
import { APP_ENV } from '../infra/tokens';
import { CompanyMfaService } from './company-mfa.service';
import { cookieName, cookieOptions } from './cookies';
import {
  AdminAuthGuard,
  AllowPendingMfa,
  AllowUnverifiedEmail,
  Auth,
  CompanyAuthGuard,
  RequireAdmin,
  SensitiveAction,
  type AuthContext,
} from './guards';
import { SessionService } from './session.service';

const ok = <T>(data: T) => ({ data, meta: { next_cursor: null } });

/** Phase 9K: company-user two-step sign-in (founder decision Q8). */
@Controller()
export class CompanyMfaController {
  constructor(
    private readonly mfa: CompanyMfaService,
    private readonly sessions: SessionService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  private setCookie(res: Response, token: string) {
    res.cookie(
      cookieName(this.env, 'company'),
      token,
      cookieOptions(this.env, 'company', this.sessions.cookieMaxAge('COMPANY')),
    );
    res.cookie(cookieName(this.env, 'csrf'), randomToken(), cookieOptions(this.env, 'csrf'));
  }

  @Get('me/mfa')
  @UseGuards(CompanyAuthGuard)
  @AllowPendingMfa()
  async status(@Auth() a: AuthContext) {
    return ok(await this.mfa.status(a.user, a.session));
  }

  @Post('me/mfa/enrolment')
  @HttpCode(200)
  @UseGuards(CompanyAuthGuard)
  @AllowPendingMfa()
  async start(@Auth() a: AuthContext) {
    return ok(await this.mfa.startEnrolment(a.user));
  }

  @Post('me/mfa/enrolment/confirm')
  @HttpCode(200)
  @UseGuards(CompanyAuthGuard)
  @AllowPendingMfa()
  async confirm(
    @Auth() a: AuthContext,
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { code } = parse(companyMfaCodeRequest, body);
    const r = await this.mfa.confirmEnrolment(a.user, a.session, code, requestMeta(req));
    this.setCookie(res, r.token);
    return ok({ recovery_codes: r.recovery_codes });
  }

  /** Second sign-in step: a TOTP code or one unused recovery code. */
  @Post('auth/mfa/verify')
  @HttpCode(200)
  @UseGuards(CompanyAuthGuard)
  @AllowPendingMfa()
  @AllowUnverifiedEmail()
  async verify(
    @Auth() a: AuthContext,
    @Body() body: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const input = parse(mfaVerifyRequest, body);
    this.setCookie(res, await this.mfa.verifySignIn(a.user, a.session, input, requestMeta(req)));
    return ok({ ok: true as const });
  }

  /** Step-up before a sensitive action. */
  @Post('me/mfa/reauth')
  @HttpCode(200)
  @UseGuards(CompanyAuthGuard)
  async reauth(@Auth() a: AuthContext, @Body() body: unknown, @Req() req: Request) {
    const { code } = parse(companyMfaCodeRequest, body);
    return ok(await this.mfa.reauth(a.user, a.session, code, requestMeta(req)));
  }

  @Post('me/mfa/recovery-codes')
  @HttpCode(200)
  @UseGuards(CompanyAuthGuard)
  async recoveryCodes(@Auth() a: AuthContext, @Body() body: unknown, @Req() req: Request) {
    const { code } = parse(companyMfaCodeRequest, body);
    return ok(await this.mfa.regenerateRecoveryCodes(a.user, code, requestMeta(req)));
  }

  @Post('me/mfa/disable')
  @HttpCode(200)
  @UseGuards(CompanyAuthGuard)
  async disable(@Auth() a: AuthContext, @Body() body: unknown, @Req() req: Request) {
    const { code } = parse(companyMfaDisableRequest, body);
    await this.mfa.disable(a.user, a.session, code, requestMeta(req));
    return ok({ ok: true as const });
  }

  /** Owner resets a non-owner member's lost authenticator (same workspace). */
  @Post('memberships/:id/mfa-reset')
  @HttpCode(200)
  @UseGuards(CompanyAuthGuard)
  @SensitiveAction()
  async ownerReset(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const { reason } = parse(memberMfaResetRequest, body);
    return ok(await this.mfa.ownerResetMember(a.user, id, reason, requestMeta(req)));
  }

  // ------------------------------------------------ platform staff, dual control

  @Get('admin/user-mfa-resets')
  @UseGuards(AdminAuthGuard)
  @RequireAdmin('admin.users.read')
  async list(@Auth() a: AuthContext) {
    return ok(await this.mfa.listPlatformResets(a.user));
  }

  @Post('admin/users/:id/mfa-reset')
  @HttpCode(200)
  @UseGuards(AdminAuthGuard)
  @RequireAdmin('admin.users.mfa_reset_request')
  async request(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const input = parse(companyMfaResetCreateRequest, body);
    return ok(await this.mfa.requestPlatformReset(a.user, id, input, requestMeta(req)));
  }

  @Post('admin/user-mfa-resets/:id/decide')
  @HttpCode(200)
  @UseGuards(AdminAuthGuard)
  @RequireAdmin('admin.users.mfa_reset_approve')
  async decide(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() req: Request,
  ) {
    const input = parse(companyMfaResetDecisionRequest, body);
    return ok(await this.mfa.decidePlatformReset(a.user, id, input, requestMeta(req)));
  }
}
