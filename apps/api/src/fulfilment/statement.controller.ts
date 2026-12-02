import { Controller, Get, Param, Req, Res, StreamableFile, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  AdminAuthGuard,
  Auth,
  CompanyAuthGuard,
  RequireAdmin,
  type AuthContext,
} from '../auth/guards';
import { requestMeta } from '../common/request-context';
import { StatementService } from './statement.service';

const ok = <T>(data: T) => ({ data, meta: { next_cursor: null } });

function sendCsv(res: Response, f: { name: string; content: Buffer }) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
  );
  res.setHeader('Cache-Control', 'private, no-store');
  return new StreamableFile(f.content);
}

/** Phase 9C (P1-07): a supplier's own monthly statements (OWNER and FINANCE). */
@Controller('seller/workspaces/:ws/finance/statements')
@UseGuards(CompanyAuthGuard)
export class SellerStatementController {
  constructor(private readonly statements: StatementService) {}

  @Get()
  async months(@Auth() a: AuthContext, @Param('ws') ws: string) {
    return ok(await this.statements.sellerMonths(a.user, ws));
  }

  @Get(':month')
  async statement(@Auth() a: AuthContext, @Param('ws') ws: string, @Param('month') month: string) {
    return ok(await this.statements.sellerStatement(a.user, ws, month));
  }

  @Get(':month/csv')
  async csv(
    @Auth() a: AuthContext,
    @Param('ws') ws: string,
    @Param('month') month: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return sendCsv(res, await this.statements.sellerCsv(a.user, ws, month, requestMeta(req)));
  }
}

/** Phase 9C (P1-07): any supplier's monthly statement for platform finance. */
@Controller('admin/suppliers/:ws/statements')
@UseGuards(AdminAuthGuard)
export class AdminStatementController {
  constructor(private readonly statements: StatementService) {}

  @Get()
  @RequireAdmin('admin.finance.read')
  async months(@Param('ws') ws: string) {
    return ok(await this.statements.adminMonths(ws));
  }

  @Get(':month')
  @RequireAdmin('admin.finance.read')
  async statement(@Param('ws') ws: string, @Param('month') month: string) {
    return ok(await this.statements.adminStatement(ws, month));
  }

  @Get(':month/csv')
  @RequireAdmin('admin.finance.read')
  async csv(
    @Auth() a: AuthContext,
    @Param('ws') ws: string,
    @Param('month') month: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return sendCsv(res, await this.statements.adminCsv(a.user, ws, month, requestMeta(req)));
  }
}
