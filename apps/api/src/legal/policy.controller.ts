import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import {
  adminAcceptanceQuery,
  policyAcceptRequest,
  policyApproveRequest,
  policyDraftCreateRequest,
  policyDraftUpdateRequest,
  policyKindParam,
  policyRetireRequest,
} from '@app/contracts';
import type { Request, Response } from 'express';
import {
  AdminAuthGuard,
  Auth,
  CompanyAuthGuard,
  RequireAdmin,
  type AuthContext,
} from '../auth/guards';
import { requestMeta } from '../common/request-context';
import { parse } from '../common/validation';
import { toCsv } from '../operations/export.service';
import { PolicyService } from './policy.service';

const ok = <T>(data: T, next: string | null = null) => ({ data, meta: { next_cursor: next } });

/** Public legal pages: the version in force, or a clearly labelled draft outside production. */
@Controller('legal/policies')
export class PublicPolicyController {
  constructor(private readonly policies: PolicyService) {}

  @Get()
  async list() {
    return ok(await this.policies.publicList());
  }

  @Get(':kind')
  async get(@Param('kind') kind: string, @Query('version') version?: string) {
    return ok(await this.policies.publicGet(parse(policyKindParam, kind), version || undefined));
  }
}

/** The signed-in company user's pending re-acceptances and acceptance history. */
@Controller('me/policies')
@UseGuards(CompanyAuthGuard)
export class MyPolicyController {
  constructor(private readonly policies: PolicyService) {}

  @Get()
  async mine(@Auth() a: AuthContext) {
    return ok(await this.policies.mine(a.user));
  }

  @Post('accept')
  @HttpCode(200)
  async accept(@Auth() a: AuthContext, @Body() b: unknown, @Req() req: Request) {
    return ok(
      await this.policies.acceptPending(a.user, parse(policyAcceptRequest, b), requestMeta(req)),
    );
  }
}

/** Policy management: compliance and super-admins draft; only super-admins approve or retire. */
@Controller('admin/policies')
@UseGuards(AdminAuthGuard)
export class AdminPolicyController {
  constructor(private readonly policies: PolicyService) {}

  @Get()
  @RequireAdmin('admin.policies.manage')
  async list() {
    return ok(await this.policies.adminList());
  }

  @Post()
  @RequireAdmin('admin.policies.manage')
  async create(@Auth() a: AuthContext, @Body() b: unknown, @Req() req: Request) {
    return ok(
      await this.policies.createDraft(a.user, parse(policyDraftCreateRequest, b), requestMeta(req)),
    );
  }

  @Get('acceptances')
  @RequireAdmin('admin.policies.manage')
  async acceptances(@Query() q: unknown) {
    const r = await this.policies.acceptances(parse(adminAcceptanceQuery, q));
    return ok(r.items, r.next);
  }

  /** Acceptance history as CSV (audited), for a user or a company. */
  @Get('acceptances.csv')
  @RequireAdmin('admin.policies.manage')
  async acceptancesCsv(
    @Auth() a: AuthContext,
    @Query() q: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const items = await this.policies.exportAcceptances(
      a.user,
      parse(adminAcceptanceQuery, q),
      requestMeta(req),
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="policy-acceptances.csv"');
    res.setHeader('Cache-Control', 'private, no-store');
    const csv = toCsv(
      ['accepted_at', 'policy', 'version', 'version_state', 'context', 'user', 'company'],
      items.map((i) => [
        i.accepted_at,
        i.kind,
        i.version,
        i.version_state,
        i.context,
        i.user_email ?? '',
        i.company_name ?? '',
      ]),
    );
    return new StreamableFile(csv);
  }

  @Patch(':id')
  @RequireAdmin('admin.policies.manage')
  async update(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    return ok(
      await this.policies.updateDraft(
        a.user,
        id,
        parse(policyDraftUpdateRequest, b),
        requestMeta(req),
      ),
    );
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RequireAdmin('admin.policies.approve')
  async approve(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    return ok(
      await this.policies.approve(a.user, id, parse(policyApproveRequest, b), requestMeta(req)),
    );
  }

  @Post(':id/retire')
  @HttpCode(200)
  @RequireAdmin('admin.policies.approve')
  async retire(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    return ok(
      await this.policies.retire(a.user, id, parse(policyRetireRequest, b), requestMeta(req)),
    );
  }
}
