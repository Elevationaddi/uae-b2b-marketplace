import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  adminCertificateListQuery,
  certificateDecisionRequest,
  certificateUploadFields,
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
import { CertificateService } from './certificate.service';

const ok = <T>(data: T, next: string | null = null) => ({ data, meta: { next_cursor: next } });
const FILE_MAX = 10 * 1024 * 1024;

/** Phase 9D (P1-14): a supplier's certificates (OWNER uploads; catalogue roles can view). */
@Controller('seller/workspaces/:ws/certificates')
@UseGuards(CompanyAuthGuard)
export class SellerCertificateController {
  constructor(private readonly certificates: CertificateService) {}

  @Get()
  async list(@Auth() a: AuthContext, @Param('ws') ws: string) {
    return ok(await this.certificates.list(a.user, ws));
  }

  @Post()
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: FILE_MAX, files: 1, fields: 8 } }))
  async upload(
    @Auth() a: AuthContext,
    @Param('ws') ws: string,
    @Body() b: unknown,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Req() req: Request,
  ) {
    const fields = parse(certificateUploadFields, b);
    return ok(await this.certificates.upload(a.user, ws, file, fields, requestMeta(req)));
  }

  @Post(':id/withdraw')
  @HttpCode(200)
  async withdraw(
    @Auth() a: AuthContext,
    @Param('ws') ws: string,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    return ok(await this.certificates.withdraw(a.user, ws, id, requestMeta(req)));
  }
}

/** Phase 9D (P1-14): compliance checks supplier certificates. */
@Controller('admin/certificates')
@UseGuards(AdminAuthGuard)
export class AdminCertificateController {
  constructor(private readonly certificates: CertificateService) {}

  @Get()
  @RequireAdmin('admin.verification.review')
  async list(@Query() q: unknown) {
    const { state, cursor } = parse(adminCertificateListQuery, q);
    const r = await this.certificates.adminList(state, cursor);
    return ok(r.items, r.next);
  }

  @Get(':id/file')
  @RequireAdmin('admin.verification.review')
  async file(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const f = await this.certificates.adminFile(a.user, id, requestMeta(req));
    res.setHeader('Content-Type', f.mime);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    );
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(f.stream);
  }

  @Post(':id/decide')
  @HttpCode(200)
  @RequireAdmin('admin.verification.review')
  async decide(
    @Auth() a: AuthContext,
    @Param('id') id: string,
    @Body() b: unknown,
    @Req() req: Request,
  ) {
    return ok(
      await this.certificates.decide(
        a.user,
        id,
        parse(certificateDecisionRequest, b),
        requestMeta(req),
      ),
    );
  }
}
