import { Inject, Injectable } from '@nestjs/common';
import type { ProductImportResult } from '@app/contracts';
import { Prisma, writeAudit, type PrismaClient, type User } from '@app/db';
import { ApiError } from '../common/api-error';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infra/tokens';
import { loadSellerContext, requireSeller } from './access';
import {
  IMPORT_MAX_BYTES,
  readImportFile,
  validateImportRows,
  type ImportRow,
  type ImportRowError,
} from './bulk-import';
import { isUniqueViolation, moderationEvent } from './listing';

type UploadedImport = { originalname: string; buffer: Buffer; size: number };

/**
 * P1-09 supplier bulk product import. Check first (dry run), then import: every row must be valid
 * or nothing is created. Imported products are DRAFTS of the supplier's own workspace; they need
 * images and moderation review like any other product before anything is published.
 */
@Injectable()
export class ProductImportService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  /** Membership with catalogue editing rights, or 404/403 like every seller route. */
  async allowed(user: User, workspaceId: string) {
    const ctx = await loadSellerContext(this.prisma, user.id, workspaceId);
    requireSeller(ctx, 'seller.catalog.edit');
  }

  async run(
    user: User,
    workspaceId: string,
    dryRun: boolean,
    file: UploadedImport | undefined,
    meta: RequestMeta,
  ): Promise<ProductImportResult> {
    const ctx = await loadSellerContext(this.prisma, user.id, workspaceId);
    requireSeller(ctx, 'seller.catalog.edit');
    if (!file || file.size === 0)
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', { file: 'required' });
    if (file.size > IMPORT_MAX_BYTES)
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', { file: 'too_large' });
    const cells = readImportFile(file.buffer);
    if (cells === 'unreadable')
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', { file: 'unreadable' });
    const { rows, errors } = validateImportRows(cells);
    if (!errors.length) errors.push(...(await this.checkAgainstDatabase(ctx.workspace.id, rows)));
    const result = (created: ProductImportResult['created'] = []): ProductImportResult => ({
      dry_run: dryRun,
      valid: errors.length === 0,
      rows: Math.max(cells.length - 1, 0),
      errors: errors.slice(0, 500),
      created,
    });
    if (dryRun || errors.length) return result();

    try {
      const created = await this.prisma.$transaction(
        async (tx) => {
          const categories = await this.categories(tx, rows);
          const out: ProductImportResult['created'] = [];
          for (const r of rows) {
            const id = await this.createDraft(
              tx,
              ctx.workspace.id,
              ctx.company.id,
              user.id,
              r,
              categories,
            );
            out.push({ id, sku_code: r.skuCode, title_en: r.titleEn });
          }
          await writeAudit(tx, {
            actorId: user.id,
            actorType: 'user',
            action: 'product.bulk_imported',
            resourceType: 'seller_workspace',
            resourceId: ctx.workspace.id,
            companyId: ctx.company.id,
            details: {
              file_name: file.originalname.slice(0, 200),
              count: out.length,
              sku_codes: out.map((p) => p.sku_code),
            },
            requestId: meta.requestId,
            ip: meta.ip,
          });
          return out;
        },
        { timeout: 120_000 },
      );
      return result(created);
    } catch (err) {
      // A SKU code created by someone else between the check and the import.
      if (isUniqueViolation(err))
        throw new ApiError('CONFLICT', 'catalog.sku_exists', { sku_code: 'exists' });
      throw err;
    }
  }

  private async categories(db: Prisma.TransactionClient | PrismaClient, rows: ImportRow[]) {
    const slugs = [...new Set(rows.map((r) => r.categorySlug))];
    const found = await db.category.findMany({
      where: { slug: { in: slugs } },
      include: { parent: true },
    });
    const ok = (x: { visible: boolean; archivedAt: Date | null; restriction: string }) =>
      x.visible && !x.archivedAt && x.restriction !== 'BLOCKED';
    return new Map(
      found.filter((c) => ok(c) && (!c.parent || ok(c.parent))).map((c) => [c.slug, c.id]),
    );
  }

  /** Category slugs that are not selectable and SKU codes the workspace already uses. */
  private async checkAgainstDatabase(ws: string, rows: ImportRow[]): Promise<ImportRowError[]> {
    const errors: ImportRowError[] = [];
    const categories = await this.categories(this.prisma, rows);
    const existing = await this.prisma.sku.findMany({
      where: { sellerWorkspaceId: ws, code: { in: rows.map((r) => r.skuCode) } },
      select: { code: true },
    });
    const taken = new Set(existing.map((s) => s.code.toLowerCase()));
    for (const r of rows) {
      if (!categories.has(r.categorySlug))
        errors.push({ row: r.line, field: 'category', problem: 'category_unavailable' });
      if (taken.has(r.skuCode.toLowerCase()))
        errors.push({ row: r.line, field: 'sku_code', problem: 'exists' });
    }
    return errors.sort((a, b) => a.row - b.row);
  }

  private async createDraft(
    tx: Prisma.TransactionClient,
    ws: string,
    companyId: string,
    userId: string,
    r: ImportRow,
    categories: Map<string, string>,
  ) {
    const categoryId = categories.get(r.categorySlug)!;
    const product = await tx.product.create({
      data: {
        sellerWorkspaceId: ws,
        companyId,
        createdById: userId,
        priceType: r.priceFils === null ? 'QUOTE_ONLY' : 'FIXED',
      },
    });
    const v = await tx.productVersion.create({
      data: {
        productId: product.id,
        version: 1,
        titleEn: r.titleEn,
        titleAr: r.titleAr,
        descriptionEn: r.descriptionEn,
        descriptionAr: r.descriptionAr,
        categoryId,
        mode: r.mode,
        leadTimeMinDays: r.leadMin,
        leadTimeMaxDays: r.leadMax,
        countryOfOrigin: r.country,
        createdById: userId,
      },
    });
    await tx.product.update({ where: { id: product.id }, data: { workingVersionId: v.id } });
    const sku = await tx.sku.create({
      data: {
        productId: product.id,
        sellerWorkspaceId: ws,
        code: r.skuCode,
        unit: r.unit,
        moq: r.moq,
        orderIncrement: r.orderIncrement,
      },
    });
    if (r.priceFils !== null)
      await tx.priceTier.create({
        data: { skuId: sku.id, minQty: r.moq, unitPriceFils: r.priceFils },
      });
    await tx.inventory.create({ data: { skuId: sku.id, onHand: r.stock } });
    if (r.stock > 0)
      await tx.stockMovement.create({
        data: {
          skuId: sku.id,
          actorId: userId,
          kind: 'RECEIVE',
          deltaOnHand: r.stock,
          deltaUnavailable: 0,
          onHandAfter: r.stock,
          reservedAfter: 0,
          unavailableAfter: 0,
          reason: 'Bulk product import',
        },
      });
    await moderationEvent(tx, {
      productId: product.id,
      productVersionId: v.id,
      actorId: userId,
      actorType: 'user',
      action: 'imported',
      toState: 'DRAFT',
    });
    return product.id;
  }
}
