import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { alertListQuery, alertResolveRequest } from '@app/contracts';
import type { Request } from 'express';
import { AdminAuthGuard, Auth, RequireAdmin, type AuthContext } from '../auth/guards';
import { requestMeta } from '../common/request-context';
import { parse } from '../common/validation';
import { AlertsService } from './alerts.service';

const ok = <T>(data: T, next: string | null = null) => ({ data, meta: { next_cursor: next } });

/** Phase 9G operational alerts: every staff role reads; support, finance approvers and super-admins act. */
@Controller('admin/alerts')
@UseGuards(AdminAuthGuard)
export class AlertsController {
  constructor(private readonly alerts: AlertsService) {}

  @Get()
  @RequireAdmin('admin.alerts.read')
  async list(@Query() q: unknown) {
    const r = await this.alerts.list(parse(alertListQuery, q));
    return ok(r.items, r.next);
  }

  @Get('summary')
  @RequireAdmin('admin.alerts.read')
  async summary() {
    return ok(await this.alerts.summary());
  }

  @Post('run')
  @HttpCode(200)
  @RequireAdmin('admin.alerts.manage')
  async run(@Auth() a: AuthContext, @Req() req: Request) {
    return ok(await this.alerts.runNow(a.user, requestMeta(req)));
  }

  @Post(':id/acknowledge')
  @HttpCode(200)
  @RequireAdmin('admin.alerts.manage')
  async acknowledge(@Auth() a: AuthContext, @Param('id') id: string, @Req() req: Request) {
    return ok(await this.alerts.acknowledge(a.user, id, requestMeta(req)));
  }

  @Post(':id/resolve')
  @HttpCode(200)
  @RequireAdmin('admin.alerts.manage')
  async resolve(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    return ok(
      await this.alerts.resolve(a.user, id, parse(alertResolveRequest, b), requestMeta(req)),
    );
  }
}
