import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  sandboxSettlementRunRequest,
  settlementReportListQuery,
  settlementReportUploadFields,
} from '@app/contracts';
import type { Request } from 'express';
import { AdminAuthGuard, Auth, RequireAdmin, type AuthContext } from '../auth/guards';
import { requestMeta } from '../common/request-context';
import { parse } from '../common/validation';
import { SettlementReportService } from './settlement-report.service';

const ok = <T>(data: T, next: string | null = null) => ({ data, meta: { next_cursor: next } });

/** Phase 9C: provider settlement reports and reconciliation (docs/08-finance.md). */
@Controller('admin/settlement-reports')
@UseGuards(AdminAuthGuard)
export class AdminSettlementReportController {
  constructor(private readonly reports: SettlementReportService) {}

  @Get()
  @RequireAdmin('admin.finance.read')
  async list(@Query() q: unknown) {
    const r = await this.reports.list(parse(settlementReportListQuery, q));
    return ok(r.items, r.next);
  }

  @Get(':id')
  @RequireAdmin('admin.finance.read')
  async detail(@Param('id') id: string) {
    return ok(await this.reports.detail(id));
  }

  @Post()
  @HttpCode(200)
  @RequireAdmin('admin.payouts.request')
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024 + 1, files: 1, fields: 4 } }),
  )
  async upload(
    @Auth() a: AuthContext,
    @Body() b: unknown,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: Request,
  ) {
    return ok(
      await this.reports.upload(
        a.user,
        parse(settlementReportUploadFields, b),
        file,
        requestMeta(req),
      ),
    );
  }

  /** Sandbox only: build the sandbox provider's report for a past date (labelled in the UI). */
  @Post('sandbox')
  @HttpCode(200)
  @RequireAdmin('admin.payouts.request')
  async sandbox(@Auth() a: AuthContext, @Body() b: unknown) {
    return ok(await this.reports.sandboxRun(a.user, parse(sandboxSettlementRunRequest, b)));
  }
}
