import { Body, Controller, Get, HttpCode, Param, Post, Req, UseGuards } from '@nestjs/common';
import { operationalSettingChangeRequest, platformSwitchChangeRequest } from '@app/contracts';
import type { Request } from 'express';
import { AdminAuthGuard, Auth, RequireAdmin, type AuthContext } from '../auth/guards';
import { parse } from '../common/validation';
import { requestMeta } from '../common/request-context';
import { PlatformService } from './platform.service';
import { OperationalSettingsService } from './settings.service';

const ok = <T>(data: T) => ({ data, meta: { next_cursor: null } });

/** Public: which functions are paused, so screens can explain a refusal before it happens. */
@Controller('platform')
export class PlatformStatusController {
  constructor(private readonly platform: PlatformService) {}

  @Get('status')
  async status() {
    return ok(await this.platform.status());
  }
}

/** Phase 9B emergency controls for super-admins (reason and fresh TOTP code). */
@Controller('admin/platform')
@UseGuards(AdminAuthGuard)
export class AdminPlatformController {
  constructor(
    private readonly platform: PlatformService,
    private readonly settings: OperationalSettingsService,
  ) {}

  @Get('settings')
  @RequireAdmin('admin.platform.control')
  async listSettings() {
    return ok(await this.settings.list());
  }

  @Post('settings/:key')
  @HttpCode(200)
  @RequireAdmin('admin.platform.control')
  async changeSetting(
    @Auth() a: AuthContext,
    @Param('key') key: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    return ok(
      await this.settings.change(
        a.user,
        key,
        parse(operationalSettingChangeRequest, b),
        requestMeta(req),
      ),
    );
  }

  @Get('switches')
  @RequireAdmin('admin.platform.control')
  async list() {
    return ok(await this.platform.list());
  }

  @Post('switches/:key')
  @HttpCode(200)
  @RequireAdmin('admin.platform.control')
  async change(
    @Auth() a: AuthContext,
    @Param('key') key: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    return ok(
      await this.platform.change(
        a.user,
        key,
        parse(platformSwitchChangeRequest, b),
        requestMeta(req),
      ),
    );
  }
}
