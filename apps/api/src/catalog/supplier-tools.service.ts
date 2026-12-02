import { Inject, Injectable } from '@nestjs/common';
import {
  filsToDecimal,
  hasCapability,
  validateSkuPricing,
  type BulkUpdateResult,
  type PriceTypeValue,
  type SalesAnalytics,
} from '@app/contracts';
import { Prisma, writeAudit, type PrismaClient, type User } from '@app/db';
import { ApiError } from '../common/api-error';
import type { RequestMeta } from '../common/request-context';
import { PRISMA } from '../infra/tokens';
import { toCsv } from '../operations/export.service';
import { loadSellerContext, requireSeller, type SellerContext } from './access';
import { readImportFile } from './bulk-import';
import {
  BULK_UPDATE_COLUMNS,
  BULK_UPDATE_MAX_BYTES,
  EXPORT_INFO_COLUMNS,
  formatPrices,
  resolvePricing,
  rowChangesPricing,
  validateBulkRows,
  type BulkRowError,
} from './bulk-update';
import { lockProduct, refreshListingStats } from './listing';
import { available } from './mappers';

type Tx = Prisma.TransactionClient;
type Upload = { buffer: Buffer; size: number };

const DAY = 86_400_000;
const DUBAI = 4 * 3_600_000;
const LOCKED = ['SUSPENDED', 'REMOVED', 'ARCHIVED'];

/** Today's Dubai calendar date as YYYY-MM-DD. */
export function dubaiToday(now = new Date()): string {
  return new Date(now.getTime() + DUBAI).toISOString().slice(0, 10);
}
function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}
/** UTC instant of 00:00 Dubai time on a date. */
function dubaiStart(date: string): Date {
  return new Date(Date.parse(`${date}T00:00:00Z`) - DUBAI);
}

/**
 * Founder Phase 9 section 6 (supplier tools) and roadmap P1-08 (sales analytics):
 * - catalogue export (CSV, one row per variant) that doubles as the bulk-update file;
 * - bulk stock and price update: check first, then apply all rows or none, with stock movements
 *   and audit entries like single edits;
 * - sales analytics from the supplier's own orders and quotes (never another company's data).
 */
@Injectable()
export class SupplierToolsService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  private ctx(user: User, ws: string) {
    return loadSellerContext(this.prisma, user.id, ws);
  }

  // ------------------------------------------------------------------ export

  async exportCsv(user: User, ws: string, meta: RequestMeta): Promise<Buffer> {
    const ctx = await this.ctx(user, ws);
    requireSeller(ctx, 'seller.catalog.read');
    const skus = await this.prisma.sku.findMany({
      where: { sellerWorkspaceId: ctx.workspace.id, product: { status: { not: 'REMOVED' } } },
      include: {
        tiers: { orderBy: { minQty: 'asc' } },
        inventory: true,
        product: {
          include: {
            workingVersion: { select: { titleEn: true } },
            publishedVersion: { select: { titleEn: true } },
          },
        },
      },
      orderBy: [{ productId: 'asc' }, { code: 'asc' }],
      take: 5000,
    });
    const header = [...BULK_UPDATE_COLUMNS, ...EXPORT_INFO_COLUMNS];
    const rows = skus.map((s) => {
      const inv = s.inventory;
      return [
        s.code,
        inv?.onHand ?? 0,
        s.moq,
        s.orderIncrement,
        formatPrices(s.tiers),
        s.productId,
        s.product.workingVersion?.titleEn ?? s.product.publishedVersion?.titleEn ?? '',
        s.product.status,
        s.product.priceType,
        s.unit,
        Object.entries((s.variantAttributes ?? {}) as Record<string, unknown>)
          .map(([k, v]) => `${k}: ${String(v)}`)
          .join('; '),
        s.active ? 'yes' : 'no',
        inv?.reserved ?? 0,
        inv?.unavailable ?? 0,
        available(inv),
        s.lowStockThreshold,
      ];
    });
    await writeAudit(this.prisma, {
      actorId: user.id,
      actorType: 'user',
      action: 'catalog.exported',
      resourceType: 'workspace',
      resourceId: ctx.workspace.id,
      companyId: ctx.company.id,
      details: { variants: rows.length },
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return toCsv(header, rows);
  }

  // ------------------------------------------------------------------ bulk update

  async bulkUpdate(
    user: User,
    ws: string,
    dryRun: boolean,
    file: Upload | undefined,
    meta: RequestMeta,
  ): Promise<BulkUpdateResult> {
    const ctx = await this.ctx(user, ws);
    const role = ctx.membership.role;
    const canStock =
      hasCapability('SELLER', role, true, 'seller.inventory.ship') ||
      hasCapability('SELLER', role, true, 'seller.catalog.edit');
    const canPrice = hasCapability('SELLER', role, true, 'seller.catalog.edit');
    if (!canStock) throw new ApiError('FORBIDDEN', 'common.forbidden');
    if (!ctx.eligible)
      throw new ApiError('FORBIDDEN', ctx.ineligibleReason ?? 'catalog.seller_not_eligible');
    if (!file || file.size === 0)
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', { file: 'required' });
    if (file.size > BULK_UPDATE_MAX_BYTES)
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', { file: 'too_large' });
    const cells = readImportFile(file.buffer);
    if (cells === 'unreadable')
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', { file: 'unreadable' });
    const { rows, errors } = validateBulkRows(cells);
    const result = (
      changes: BulkUpdateResult['changes'] = [],
      unchanged = 0,
      applied = false,
    ): BulkUpdateResult => ({
      dry_run: dryRun,
      valid: errors.length === 0,
      rows: rows.length + new Set(errors.filter((e) => e.row > 1).map((e) => e.row)).size,
      errors: errors.slice(0, 500),
      changes: changes.slice(0, 500),
      unchanged,
      applied,
    });
    if (errors.length) return result();

    const plan = async (tx: Tx | PrismaClient) => {
      const found = await tx.sku.findMany({
        where: {
          sellerWorkspaceId: ctx.workspace.id,
          code: { in: rows.map((r) => r.skuCode) },
        },
        include: {
          tiers: { orderBy: { minQty: 'asc' } },
          inventory: true,
          product: {
            include: {
              workingVersion: { select: { titleEn: true } },
              publishedVersion: { select: { titleEn: true } },
            },
          },
        },
      });
      const byCode = new Map(found.map((s) => [s.code, s]));
      const errs: BulkRowError[] = [];
      const changes: (BulkUpdateResult['changes'][number] & {
        productId: string;
        newPricing: ReturnType<typeof resolvePricing> | null;
      })[] = [];
      let unchanged = 0;
      for (const r of rows) {
        const s = byCode.get(r.skuCode);
        if (!s) {
          errs.push({ row: r.line, field: 'sku_code', problem: 'unknown_sku' });
          continue;
        }
        const before = errs.length;
        if (LOCKED.includes(s.product.status))
          errs.push({ row: r.line, field: 'sku_code', problem: 'product_locked' });
        const inv = s.inventory ?? { onHand: 0, reserved: 0, unavailable: 0 };
        let onHand: { from: number; to: number } | null = null;
        if (r.onHand !== null && r.onHand !== inv.onHand) {
          if (r.onHand < inv.reserved + inv.unavailable)
            errs.push({ row: r.line, field: 'on_hand', problem: 'below_reserved' });
          onHand = { from: inv.onHand, to: r.onHand };
        }
        let pricing: BulkUpdateResult['changes'][number]['pricing'] = null;
        let newPricing: ReturnType<typeof resolvePricing> | null = null;
        if (rowChangesPricing(r)) {
          const priceType = s.product.priceType as PriceTypeValue;
          const next = resolvePricing(r, s, priceType);
          const fromText = formatPrices(s.tiers);
          const toText = formatPrices(
            next.tiers.map((t) => ({
              minQty: t.min_qty,
              unitPriceFils: BigInt(t.unit_price_fils),
            })),
          );
          const differs =
            next.moq !== s.moq || next.order_increment !== s.orderIncrement || fromText !== toText;
          if (differs) {
            if (!canPrice) errs.push({ row: r.line, field: 'prices', problem: 'forbidden' });
            for (const [k, v] of Object.entries(validateSkuPricing(priceType, next)))
              errs.push({
                row: r.line,
                field: k.startsWith('tiers') ? 'prices' : k,
                problem: v,
              });
            pricing = {
              from: fromText,
              to: toText,
              moq: { from: s.moq, to: next.moq },
              order_increment: { from: s.orderIncrement, to: next.order_increment },
            };
            newPricing = next;
          }
        }
        if (errs.length > before) continue;
        if (!onHand && !pricing) {
          unchanged += 1;
          continue;
        }
        changes.push({
          row: r.line,
          sku_id: s.id,
          sku_code: s.code,
          product_title:
            s.product.workingVersion?.titleEn ?? s.product.publishedVersion?.titleEn ?? '',
          on_hand: onHand,
          pricing,
          productId: s.productId,
          newPricing,
        });
      }
      return { errs, changes, unchanged };
    };
    const strip = (cs: Awaited<ReturnType<typeof plan>>['changes']) =>
      cs.map(({ productId: _p, newPricing: _n, ...c }) => c);

    if (dryRun) {
      const p = await plan(this.prisma);
      errors.push(...p.errs);
      return result(errors.length ? [] : strip(p.changes), p.unchanged);
    }

    try {
      const applied = await this.prisma.$transaction(
        async (tx) => {
          // Lock every product touched (stable order), then re-check against current values.
          const pre = await plan(tx);
          for (const id of [...new Set(pre.changes.map((c) => c.productId))].sort())
            await lockProduct(tx, id);
          const p = await plan(tx);
          if (p.errs.length) {
            errors.push(...p.errs);
            throw new Rollback();
          }
          const pricedProducts = new Map<string, typeof p.changes>();
          for (const c of p.changes) {
            if (c.on_hand) await this.setOnHand(tx, user, ctx, c.sku_id, c.on_hand.to, c.row);
            if (c.newPricing) {
              await tx.sku.update({
                where: { id: c.sku_id },
                data: { moq: c.newPricing.moq, orderIncrement: c.newPricing.order_increment },
              });
              await tx.priceTier.deleteMany({ where: { skuId: c.sku_id } });
              if (c.newPricing.tiers.length)
                await tx.priceTier.createMany({
                  data: c.newPricing.tiers.map((t) => ({
                    skuId: c.sku_id,
                    minQty: t.min_qty,
                    unitPriceFils: BigInt(t.unit_price_fils),
                  })),
                });
              pricedProducts.set(c.productId, [...(pricedProducts.get(c.productId) ?? []), c]);
            }
          }
          for (const [productId, cs] of pricedProducts) {
            await tx.product.update({
              where: { id: productId },
              data: { version: { increment: 1 } },
            });
            await refreshListingStats(tx, productId);
            await writeAudit(tx, {
              actorId: user.id,
              actorType: 'user',
              action: 'product.pricing_updated',
              resourceType: 'product',
              resourceId: productId,
              companyId: ctx.company.id,
              details: {
                source: 'bulk_update',
                changes: cs.map((c) => ({ sku: c.sku_code, ...c.pricing })),
              },
              requestId: meta.requestId,
              ip: meta.ip,
            });
          }
          await writeAudit(tx, {
            actorId: user.id,
            actorType: 'user',
            action: 'catalog.bulk_updated',
            resourceType: 'workspace',
            resourceId: ctx.workspace.id,
            companyId: ctx.company.id,
            details: {
              variants: p.changes.length,
              stock_changes: p.changes.filter((c) => c.on_hand).length,
              price_changes: p.changes.filter((c) => c.pricing).length,
            },
            requestId: meta.requestId,
            ip: meta.ip,
          });
          return p;
        },
        { timeout: 30_000 },
      );
      return result(strip(applied.changes), applied.unchanged, applied.changes.length > 0);
    } catch (e) {
      if (e instanceof Rollback) return result();
      throw e;
    }
  }

  /** Same rule as a single SET_ON_HAND adjustment: never below reserved plus unavailable. */
  private async setOnHand(
    tx: Tx,
    user: User,
    ctx: SellerContext,
    skuId: string,
    q: number,
    row: number,
  ) {
    await tx.inventory.upsert({ where: { skuId }, create: { skuId }, update: {} });
    const before = await tx.inventory.findUniqueOrThrow({ where: { skuId } });
    const rows = await tx.$queryRaw<
      { on_hand: number; reserved: number; unavailable: number }[]
    >`UPDATE inventory SET on_hand = ${q}, version = version + 1, updated_at = now()
      WHERE sku_id = ${skuId}::uuid AND ${q} >= reserved + unavailable
      RETURNING on_hand, reserved, unavailable`;
    const after = rows[0];
    if (!after) throw new Rollback();
    await tx.stockMovement.create({
      data: {
        skuId,
        actorId: user.id,
        kind: 'SET_ON_HAND',
        deltaOnHand: q - before.onHand,
        deltaUnavailable: 0,
        onHandAfter: after.on_hand,
        reservedAfter: after.reserved,
        unavailableAfter: after.unavailable,
        reason: `Bulk update (row ${row})`,
      },
    });
    await writeAudit(tx, {
      actorId: user.id,
      actorType: 'user',
      action: 'inventory.adjusted',
      resourceType: 'sku',
      resourceId: skuId,
      companyId: ctx.company.id,
      details: {
        kind: 'SET_ON_HAND',
        quantity: q,
        reason: 'bulk_update',
        on_hand_after: after.on_hand,
      },
    });
  }

  // ------------------------------------------------------------------ analytics

  async analytics(
    user: User,
    ws: string,
    q: { from?: string; to?: string },
    now = new Date(),
  ): Promise<SalesAnalytics> {
    const ctx = await this.ctx(user, ws);
    requireSeller(ctx, 'seller.orders.read');
    const finance = hasCapability('SELLER', ctx.membership.role, true, 'seller.finance');
    const to = q.to ?? dubaiToday(now);
    const from = q.from ?? addDays(to, -29);
    if (from > to)
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', { from: 'after_to' });
    if (Date.parse(to) - Date.parse(from) > 365 * DAY)
      throw new ApiError('VALIDATION_FAILED', 'common.validation_failed', {
        from: 'range_too_long',
      });
    const start = dubaiStart(from);
    const end = dubaiStart(addDays(to, 1));
    const sws = ctx.workspace.id;
    const paid = { sellerWorkspaceId: sws, confirmedAt: { gte: start, lt: end } };

    const [sums, byState, buyers, quoteStates, daily, top] = await Promise.all([
      this.prisma.order.aggregate({
        where: paid,
        _count: { _all: true },
        _sum: {
          merchandiseFils: true,
          shippingFils: true,
          taxFils: true,
          totalFils: true,
          refundedFils: true,
          commissionFils: true,
          sellerPayableFils: true,
        },
      }),
      this.prisma.order.groupBy({ by: ['state'], where: paid, _count: { _all: true } }),
      this.prisma.$queryRaw<{ distinct_buyers: number; repeat_buyers: number }[]>`
        WITH b AS (
          SELECT DISTINCT buyer_company_id FROM orders
          WHERE seller_workspace_id = ${sws}::uuid AND confirmed_at >= ${start} AND confirmed_at < ${end})
        SELECT count(*)::int AS distinct_buyers,
          count(*) FILTER (WHERE EXISTS (
            SELECT 1 FROM orders o WHERE o.seller_workspace_id = ${sws}::uuid
              AND o.buyer_company_id = b.buyer_company_id AND o.confirmed_at < ${start}))::int AS repeat_buyers
        FROM b`,
      this.prisma.quote.groupBy({
        by: ['state'],
        where: {
          sellerWorkspaceId: sws,
          state: { not: 'DRAFT' },
          createdAt: { gte: start, lt: end },
        },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<{ day: string; orders: number; merchandise: bigint }[]>`
        SELECT to_char(confirmed_at AT TIME ZONE 'Asia/Dubai', 'YYYY-MM-DD') AS day,
          count(*)::int AS orders, COALESCE(sum(merchandise_fils), 0)::bigint AS merchandise
        FROM orders WHERE seller_workspace_id = ${sws}::uuid AND confirmed_at >= ${start} AND confirmed_at < ${end}
        GROUP BY 1 ORDER BY 1`,
      this.prisma.$queryRaw<
        {
          product_id: string | null;
          title: string;
          quantity: bigint;
          merchandise: bigint;
          orders: number;
        }[]
      >`
        SELECT l.product_id::text AS product_id, max(l.title) AS title, sum(l.quantity)::bigint AS quantity,
          sum(l.line_total_fils)::bigint AS merchandise, count(DISTINCT o.id)::int AS orders
        FROM order_lines l JOIN orders o ON o.id = l.order_id
        WHERE o.seller_workspace_id = ${sws}::uuid AND o.confirmed_at >= ${start} AND o.confirmed_at < ${end}
        GROUP BY l.product_id, CASE WHEN l.product_id IS NULL THEN l.title END
        ORDER BY merchandise DESC LIMIT 10`,
    ]);
    const n = sums._count._all;
    const s = sums._sum;
    const fils = (v: bigint | null | undefined) => (v ?? 0n).toString();
    const st = (x: string) => byState.find((r) => r.state === x)?._count._all ?? 0;
    const qs = (x: string) => quoteStates.find((r) => r.state === x)?._count._all ?? 0;
    const decided = qs('ACCEPTED') + qs('DECLINED') + qs('EXPIRED');
    const dayMap = new Map(daily.map((d) => [d.day, d]));
    const days: SalesAnalytics['daily'] = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      const r = dayMap.get(d);
      days.push({ date: d, orders: r?.orders ?? 0, merchandise_fils: fils(r?.merchandise) });
    }
    const b = buyers[0] ?? { distinct_buyers: 0, repeat_buyers: 0 };
    return {
      from,
      to,
      generated_at: now.toISOString(),
      orders: {
        paid: n,
        cancelled: st('CANCELLED'),
        completed: st('COMPLETED'),
        in_progress: n - st('CANCELLED') - st('COMPLETED'),
      },
      sales: {
        merchandise_fils: fils(s.merchandiseFils),
        delivery_fils: fils(s.shippingFils),
        tax_fils: fils(s.taxFils),
        total_fils: fils(s.totalFils),
        refunded_fils: fils(s.refundedFils),
        average_order_fils: n ? ((s.merchandiseFils ?? 0n) / BigInt(n)).toString() : '0',
        commission_fils: finance ? fils(s.commissionFils) : null,
        payable_fils: finance ? fils(s.sellerPayableFils) : null,
      },
      buyers: {
        distinct: b.distinct_buyers,
        repeat: b.repeat_buyers,
        new: b.distinct_buyers - b.repeat_buyers,
      },
      quotes: {
        submitted: quoteStates.reduce((t, r) => t + r._count._all, 0),
        accepted: qs('ACCEPTED'),
        declined: qs('DECLINED'),
        expired: qs('EXPIRED'),
        win_rate_bps: decided ? Math.floor((qs('ACCEPTED') * 10_000) / decided) : null,
      },
      daily: days,
      top_products: top.map((t) => ({
        product_id: t.product_id,
        title: t.title,
        quantity: Number(t.quantity),
        merchandise_fils: t.merchandise.toString(),
        orders: t.orders,
      })),
    };
  }

  async analyticsCsv(user: User, ws: string, q: { from?: string; to?: string }): Promise<Buffer> {
    const a = await this.analytics(user, ws, q);
    return toCsv(
      ['date', 'paid_orders', 'merchandise_aed'],
      a.daily.map((d) => [d.date, d.orders, filsToDecimal(d.merchandise_fils)]),
    );
  }
}

class Rollback extends Error {}
