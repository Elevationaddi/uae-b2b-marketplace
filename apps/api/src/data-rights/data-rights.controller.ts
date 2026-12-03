import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  closureCreateRequest,
  closureDecisionRequest,
  legalHoldCreateRequest,
  legalHoldReleaseRequest,
} from '@app/contracts';
import type { Request, Response } from 'express';
import {
  AdminAuthGuard,
  Auth,
  CompanyAuthGuard,
  RequireAdmin,
  type AuthContext,
  SensitiveAction,
} from '../auth/guards';
import { RateLimitService } from '../common/rate-limit.service';
import { requestMeta } from '../common/request-context';
import { parse } from '../common/validation';
import { DataRightsService } from './data-rights.service';

const ok = <T>(data: T) => ({ data, meta: { next_cursor: null } });

/** C-19: a company's data access and closure, for its members (owners act). */
@Controller('companies/:id/data-rights')
@UseGuards(CompanyAuthGuard)
export class CompanyDataRightsController {
  constructor(
    private readonly rights: DataRightsService,
    private readonly limits: RateLimitService,
  ) {}

  @Get()
  async view(@Auth() a: AuthContext, @Param('id') id: string) {
    return ok(await this.rights.companyView(a.user, id));
  }

  @Post('exports')
  @SensitiveAction()
  async createExport(@Auth() a: AuthContext, @Param('id') id: string, @Req() req: Request) {
    await this.limits.consume('export_user', a.user.id);
    return ok(await this.rights.createExport(a.user, id, requestMeta(req)));
  }

  @Get('exports/:exportId/download')
  async download(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Param('exportId') exportId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const f = await this.rights.downloadExport(a.user, id, exportId, requestMeta(req));
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    return new StreamableFile(f.content);
  }

  @Post('closure')
  @SensitiveAction()
  async requestClosure(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    const body = parse(closureCreateRequest, b);
    return ok(await this.rights.requestClosure(a.user, id, body.reason, requestMeta(req)));
  }

  @Post('closure/withdraw')
  @SensitiveAction()
  @HttpCode(200)
  async withdraw(@Auth() a: AuthContext, @Param('id') id: string, @Req() req: Request) {
    return ok(await this.rights.withdrawClosure(a.user, id, requestMeta(req)));
  }
}

/** C-19: compliance decides closures and manages legal holds. */
@Controller('admin')
@UseGuards(AdminAuthGuard)
export class AdminDataRightsController {
  constructor(private readonly rights: DataRightsService) {}

  @Get('closure-requests')
  @RequireAdmin('admin.data_rights.manage')
  async queue() {
    return ok(await this.rights.closureQueue());
  }

  @Get('companies/:id/data-rights')
  @RequireAdmin('admin.data_rights.manage')
  async view(@Param('id') id: string) {
    return ok(await this.rights.adminView(id));
  }

  @Post('companies/:id/legal-holds')
  @RequireAdmin('admin.data_rights.manage')
  async placeHold(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    const body = parse(legalHoldCreateRequest, b);
    return ok(await this.rights.placeHold(a.user, id, body.reason, requestMeta(req)));
  }

  @Post('legal-holds/:id/release')
  @HttpCode(200)
  @RequireAdmin('admin.data_rights.manage')
  async releaseHold(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    const body = parse(legalHoldReleaseRequest, b);
    return ok(await this.rights.releaseHold(a.user, id, body.reason, requestMeta(req)));
  }

  @Post('closure-requests/:id/decide')
  @HttpCode(200)
  @RequireAdmin('admin.data_rights.manage')
  async decide(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    return ok(
      await this.rights.decideClosure(
        a.user,
        id,
        parse(closureDecisionRequest, b),
        requestMeta(req),
      ),
    );
  }
}
