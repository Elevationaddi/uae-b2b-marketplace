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
import {
  chargebackEvidenceRequest,
  chargebackListQuery,
  sandboxChargebackDecideRequest,
  sandboxChargebackOpenRequest,
  supplierRecoveryListQuery,
  supplierRecoveryResolveRequest,
} from '@app/contracts';
import type { Request } from 'express';
import {
  AdminAuthGuard,
  Auth,
  CompanyAuthGuard,
  RequireAdmin,
  type AuthContext,
} from '../auth/guards';
import { requestMeta } from '../common/request-context';
import { parse } from '../common/validation';
import { ChargebackService } from './chargeback.service';

const ok = <T>(data: T, next: string | null = null) => ({ data, meta: { next_cursor: next } });

/** Phase 9C: chargebacks and supplier recoveries for finance (docs/08-finance.md). */
@Controller('admin')
@UseGuards(AdminAuthGuard)
export class AdminChargebackController {
  constructor(private readonly chargebacks: ChargebackService) {}

  @Get('chargebacks')
  @RequireAdmin('admin.finance.read')
  async list(@Query() q: unknown) {
    const r = await this.chargebacks.list(parse(chargebackListQuery, q));
    return ok(r.items, r.next);
  }

  @Get('chargebacks/summary')
  @RequireAdmin('admin.finance.read')
  async summary() {
    return ok(await this.chargebacks.summary());
  }

  @Get('chargebacks/:id')
  @RequireAdmin('admin.finance.read')
  async detail(@Param('id') id: string) {
    return ok(await this.chargebacks.detail(id));
  }

  @Post('chargebacks/:id/evidence')
  @HttpCode(200)
  @RequireAdmin('admin.payouts.request')
  async evidence(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    return ok(
      await this.chargebacks.evidence(
        a.user,
        id,
        parse(chargebackEvidenceRequest, b),
        requestMeta(req),
      ),
    );
  }

  @Get('recoveries')
  @RequireAdmin('admin.finance.read')
  async recoveries(@Query() q: unknown) {
    const r = await this.chargebacks.listRecoveries(parse(supplierRecoveryListQuery, q));
    return ok(r.items, r.next);
  }

  @Post('recoveries/:id/resolve')
  @HttpCode(200)
  @RequireAdmin('admin.payouts.approve')
  async resolve(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    return ok(
      await this.chargebacks.resolve(
        a.user,
        id,
        parse(supplierRecoveryResolveRequest, b),
        requestMeta(req),
      ),
    );
  }

  /** Sandbox only: the simulated card network opens a chargeback (labelled in the UI). */
  @Post('sandbox/chargebacks')
  @HttpCode(200)
  @RequireAdmin('admin.finance.read')
  async sandboxOpen(@Auth() a: AuthContext, @Body() b: unknown, @Req() req: Request) {
    return ok(
      await this.chargebacks.sandboxOpen(
        a.user,
        parse(sandboxChargebackOpenRequest, b),
        requestMeta(req),
      ),
    );
  }

  /** Sandbox only: the simulated card network decides an open chargeback. */
  @Post('sandbox/chargebacks/:id/decide')
  @HttpCode(200)
  @RequireAdmin('admin.finance.read')
  async sandboxDecide(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    const { outcome } = parse(sandboxChargebackDecideRequest, b);
    return ok(await this.chargebacks.sandboxDecide(a.user, id, outcome, requestMeta(req)));
  }
}

/** Phase 9C: a supplier's chargebacks (its share) and what it owes back. */
@Controller('seller/workspaces/:ws')
@UseGuards(CompanyAuthGuard)
export class SellerChargebackController {
  constructor(private readonly chargebacks: ChargebackService) {}

  @Get('finance/chargebacks')
  async list(@Auth() a: AuthContext, @Param('ws') ws: string) {
    return ok(await this.chargebacks.sellerView(a.user, ws));
  }
}
