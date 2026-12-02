import { Inject, Injectable } from '@nestjs/common';
import {
  CERTIFICATE_REMINDER_DAYS,
  MAX_CERTIFICATES,
  type AdminCertificateItem,
  type CertificateItem,
  type VerifiedCertificate,
  type certificateDecisionRequest,
  type certificateUploadFields,
} from '@app/contracts';
import { notifyWorkspace, writeAudit, type Prisma, type PrismaClient, type User } from '@app/db';
import { randomUUID, createHash } from 'node:crypto';
import type { Readable } from 'node:stream';
import type { z } from 'zod';
import { ApiError } from '../common/api-error';
import { RateLimitService } from '../common/rate-limit.service';
import type { RequestMeta } from '../common/request-context';
import { ScannerService, sanitizeFilename, sniffMime } from '../files/scanner.service';
import { StorageService } from '../files/storage.service';
import { PRISMA } from '../infra/tokens';
import { assertUuid, decodeOffset, encodeOffset, loadSellerContext, requireSeller } from './access';

const INCLUDE = {
  file: true,
  products: {
    include: {
      product: {
        select: {
          id: true,
          workingVersion: { select: { titleEn: true } },
          publishedVersion: { select: { titleEn: true } },
        },
      },
    },
  },
} satisfies Prisma.SupplierCertificateInclude;
type Row = Prisma.SupplierCertificateGetPayload<{ include: typeof INCLUDE }>;
type Upload = { buffer: Buffer; originalname: string; size: number };

const PAGE = 50;
const dubaiToday = () => new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const expired = (r: { validUntil: Date | null }) =>
  !!r.validUntil && day(r.validUntil)! < dubaiToday();
const plusDays = (n: number) =>
  new Date(Date.parse(`${dubaiToday()}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const expiringSoon = (r: { validUntil: Date | null }) =>
  !!r.validUntil && !expired(r) && day(r.validUntil)! <= plusDays(CERTIFICATE_REMINDER_DAYS);

function publicCert(r: {
  name: string;
  issuer: string;
  number: string | null;
  validUntil: Date | null;
  issuedOn: Date | null;
}): VerifiedCertificate {
  return {
    name: r.name,
    issuer: r.issuer,
    number: r.number,
    valid_until: day(r.validUntil),
    issued_on: day(r.issuedOn),
  };
}

function map(r: Row): CertificateItem {
  return {
    id: r.id,
    name: r.name,
    issuer: r.issuer,
    number: r.number,
    valid_until: day(r.validUntil),
    issued_on: day(r.issuedOn),
    expired: expired(r),
    expiring_soon: r.state === 'VERIFIED' && expiringSoon(r),
    products: r.products.map((l) => ({
      id: l.product.id,
      title: l.product.publishedVersion?.titleEn ?? l.product.workingVersion?.titleEn ?? '',
    })),
    state: r.state,
    decision_reason: r.decisionReason,
    decided_at: r.decidedAt?.toISOString() ?? null,
    file_name: r.file.originalName,
    file_scan: r.file.scanState,
    created_at: r.createdAt.toISOString(),
  };
}

/**
 * Phase 9D (P1-14): supplier certificates. The supplier's OWNER uploads a certificate file
 * (sniffed, scanned and stored like any private document; refused when scanning is not configured),
 * compliance checks it and verifies or rejects it with a reason, and only verified, unexpired
 * certificates appear on the public supplier page with the platform's badge.
 */
@Injectable()
export class CertificateService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly scanner: ScannerService,
    private readonly storage: StorageService,
    private readonly limits: RateLimitService,
  ) {}

  private async owner(user: User, ws: string) {
    const ctx = await loadSellerContext(this.prisma, user.id, ws);
    requireSeller(ctx, 'company.manage');
    return ctx;
  }

  async list(user: User, ws: string): Promise<CertificateItem[]> {
    const ctx = await loadSellerContext(this.prisma, user.id, ws);
    requireSeller(ctx, 'seller.catalog.read');
    const rows = await this.prisma.supplierCertificate.findMany({
      where: { companyId: ctx.company.id },
      include: INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return rows.map(map);
  }

  async upload(
    user: User,
    ws: string,
    file: Upload | undefined,
    fields: z.infer<typeof certificateUploadFields>,
    meta: RequestMeta,
  ): Promise<CertificateItem> {
    const ctx = await this.owner(user, ws);
    await this.limits.consume('upload_user', user.id);
    if (!file || file.size === 0)
      throw new ApiError('VALIDATION_FAILED', 'file.required', { file: 'required' });
    if (!this.scanner.enabled || !this.storage.configured)
      throw new ApiError('PROVIDER_UNAVAILABLE', 'file.scanning_unavailable');
    const mime = sniffMime(file.buffer);
    if (!mime) throw new ApiError('VALIDATION_FAILED', 'file.type_not_allowed', { file: 'type' });
    if (fields.valid_until && fields.valid_until < dubaiToday())
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', {
        valid_until: 'past',
      });
    if (fields.issued_on && fields.issued_on > dubaiToday())
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', {
        issued_on: 'not_future',
      });
    if (fields.issued_on && fields.valid_until && fields.issued_on > fields.valid_until)
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', {
        issued_on: 'after_expiry',
      });
    if (fields.product_ids.length) {
      // Only the supplier's own products; another company's id is indistinguishable from a typo.
      const own = await this.prisma.product.count({
        where: {
          id: { in: fields.product_ids },
          companyId: ctx.company.id,
          status: { notIn: ['REMOVED'] },
        },
      });
      if (own !== fields.product_ids.length)
        throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', {
          product_ids: 'invalid',
        });
    }
    const live = await this.prisma.supplierCertificate.count({
      where: { companyId: ctx.company.id, state: { in: ['PENDING', 'VERIFIED'] } },
    });
    if (live >= MAX_CERTIFICATES) throw new ApiError('CONFLICT', 'certificate.limit_reached');
    const digest = createHash('sha256').update(file.buffer).digest('hex');
    const scan = await this.scanner.scan(file.buffer);
    const objectKey = `companies/${ctx.company.id}/certificates/${randomUUID()}`;
    // Infected files are recorded for the audit trail but never stored.
    if (scan === 'CLEAN') await this.storage.put(objectKey, file.buffer, mime, digest);
    const row = await this.prisma.$transaction(async (tx) => {
      const f = await tx.file.create({
        data: {
          ownerCompanyId: ctx.company.id,
          uploaderId: user.id,
          objectKey,
          originalName: sanitizeFilename(file.originalname),
          mime,
          bytes: file.size,
          sha256: digest,
          scanState: scan,
          purpose: 'CERTIFICATE',
        },
      });
      const c = await tx.supplierCertificate.create({
        data: {
          companyId: ctx.company.id,
          fileId: f.id,
          name: fields.name,
          issuer: fields.issuer,
          number: fields.number,
          validUntil: fields.valid_until ? new Date(`${fields.valid_until}T00:00:00Z`) : null,
          issuedOn: fields.issued_on ? new Date(`${fields.issued_on}T00:00:00Z`) : null,
          products: { create: fields.product_ids.map((productId) => ({ productId })) },
          submittedById: user.id,
          // A quarantined file can never be verified: it is rejected at once.
          ...(scan === 'CLEAN'
            ? {}
            : {
                state: 'REJECTED' as const,
                decidedAt: new Date(),
                decidedById: user.id,
                decisionReason: 'File failed the malware scan',
              }),
        },
        include: INCLUDE,
      });
      await writeAudit(tx, {
        actorId: user.id,
        actorType: 'user',
        action: scan === 'CLEAN' ? 'certificate.submitted' : 'certificate.quarantined',
        resourceType: 'supplier_certificate',
        resourceId: c.id,
        companyId: ctx.company.id,
        details: {
          name: fields.name,
          issuer: fields.issuer,
          issued_on: fields.issued_on ?? null,
          products: fields.product_ids,
          scan,
        },
        requestId: meta.requestId,
        ip: meta.ip,
      });
      return c;
    });
    return map(row);
  }

  async withdraw(user: User, ws: string, id: string, meta: RequestMeta): Promise<CertificateItem> {
    const ctx = await this.owner(user, ws);
    assertUuid(id);
    const row = await this.prisma.$transaction(async (tx) => {
      const c = await tx.supplierCertificate.findFirst({
        where: { id, companyId: ctx.company.id },
      });
      if (!c) throw new ApiError('NOT_FOUND', 'common.not_found');
      if (c.state !== 'PENDING' && c.state !== 'VERIFIED')
        throw new ApiError('CONFLICT', 'certificate.not_active');
      const u = await tx.supplierCertificate.update({
        where: { id },
        data: { state: 'WITHDRAWN', decidedAt: new Date() },
        include: INCLUDE,
      });
      await writeAudit(tx, {
        actorId: user.id,
        actorType: 'user',
        action: 'certificate.withdrawn',
        resourceType: 'supplier_certificate',
        resourceId: id,
        companyId: ctx.company.id,
        requestId: meta.requestId,
        ip: meta.ip,
      });
      return u;
    });
    return map(row);
  }

  // ---------------------------------------------------------------- compliance review

  async adminList(state: CertificateItem['state'], cursor?: string) {
    const offset = decodeOffset(cursor);
    const rows = await this.prisma.supplierCertificate.findMany({
      where: { state },
      include: { ...INCLUDE, company: { select: { legalName: true } } },
      orderBy: [{ createdAt: state === 'PENDING' ? 'asc' : 'desc' }, { id: 'asc' }],
      skip: offset,
      take: PAGE + 1,
    });
    const items: AdminCertificateItem[] = rows.slice(0, PAGE).map((r) => ({
      ...map(r),
      company_id: r.companyId,
      company_name: r.company.legalName,
      file_id: r.fileId,
    }));
    return { items, next: rows.length > PAGE ? encodeOffset(offset + PAGE) : null };
  }

  async decide(
    admin: User,
    id: string,
    body: z.infer<typeof certificateDecisionRequest>,
    meta: RequestMeta,
  ): Promise<CertificateItem> {
    assertUuid(id);
    const row = await this.prisma.$transaction(async (tx) => {
      const c = await tx.supplierCertificate.findUnique({ where: { id }, include: { file: true } });
      if (!c) throw new ApiError('NOT_FOUND', 'common.not_found');
      if (c.state !== 'PENDING') throw new ApiError('CONFLICT', 'certificate.not_pending');
      if (body.decision === 'VERIFIED' && c.file.scanState !== 'CLEAN')
        throw new ApiError('CONFLICT', 'file.not_clean');
      if (body.decision === 'VERIFIED' && expired(c))
        throw new ApiError('CONFLICT', 'certificate.expired');
      const u = await tx.supplierCertificate.update({
        where: { id },
        data: {
          state: body.decision,
          decidedById: admin.id,
          decidedAt: new Date(),
          decisionReason: body.reason ?? null,
        },
        include: INCLUDE,
      });
      await writeAudit(tx, {
        actorId: admin.id,
        actorType: 'admin',
        action: body.decision === 'VERIFIED' ? 'certificate.verified' : 'certificate.rejected',
        resourceType: 'supplier_certificate',
        resourceId: id,
        companyId: c.companyId,
        details: { reason: body.reason ?? null },
        requestId: meta.requestId,
        ip: meta.ip,
      });
      const ws = await tx.workspace.findFirst({
        where: { companyId: c.companyId, kind: 'SELLER' },
      });
      if (ws)
        await notifyWorkspace(
          tx,
          ws.id,
          ['OWNER'],
          body.decision === 'VERIFIED' ? 'certificate.verified' : 'certificate.rejected',
          { certificate_id: id, name: c.name, path: `/app/seller/${ws.id}/certificates` },
        );
      return u;
    });
    return map(row);
  }

  async adminFile(
    admin: User,
    id: string,
    meta: RequestMeta,
  ): Promise<{ stream: Readable; mime: string; name: string }> {
    assertUuid(id);
    const c = await this.prisma.supplierCertificate.findUnique({
      where: { id },
      include: INCLUDE,
    });
    if (!c) throw new ApiError('NOT_FOUND', 'common.not_found');
    if (c.file.scanState !== 'CLEAN') throw new ApiError('CONFLICT', 'file.not_clean');
    await writeAudit(this.prisma, {
      actorId: admin.id,
      actorType: 'admin',
      action: 'certificate.file_downloaded',
      resourceType: 'supplier_certificate',
      resourceId: id,
      companyId: c.companyId,
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return {
      stream: await this.storage.get(c.file.objectKey),
      mime: c.file.mime,
      name: c.file.originalName,
    };
  }

  /** Public supplier page: verified by the platform and not expired, newest first. */
  async verifiedFor(companyId: string): Promise<VerifiedCertificate[]> {
    const rows = await this.prisma.supplierCertificate.findMany({
      where: { companyId, state: 'VERIFIED' },
      orderBy: { decidedAt: 'desc' },
      take: MAX_CERTIFICATES,
    });
    return rows.filter((r) => !expired(r)).map(publicCert);
  }

  /** Public product page: verified, unexpired certificates the supplier linked to the product. */
  async verifiedForProduct(productId: string): Promise<VerifiedCertificate[]> {
    const rows = await this.prisma.supplierCertificate.findMany({
      where: { state: 'VERIFIED', products: { some: { productId } } },
      orderBy: { decidedAt: 'desc' },
      take: MAX_CERTIFICATES,
    });
    return rows.filter((r) => !expired(r)).map(publicCert);
  }
}
