/**
 * Founder Phase 9 section 6 and roadmap P1-08, integration tests against PostgreSQL: catalogue
 * export, bulk stock and price update (check, then all rows or none, roles, tenant isolation) and
 * supplier sales analytics from the supplier's own orders only.
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import { completeSandboxSession, type PrismaClient } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commerceFixtures, setupCommerce, type CommerceCtx } from './commerce-fixtures';
import { processEvents, signedInUser } from './helpers';

let app: INestApplication;
let env: AppEnv;
let prisma: PrismaClient;

const ctx = {} as CommerceCtx;
const { seller, buyer, product, addToCart, checkoutFor, startPayment, deliverQueued } =
  commerceFixtures(ctx);

const csv = (lines: string[]) => ({
  name: 'update.csv',
  content: Buffer.from(lines.join('\r\n')),
  type: 'text/csv',
});

beforeAll(async () => {
  Object.assign(ctx, await setupCommerce());
  ({ app, env, prisma } = ctx);
}, 180_000);

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe('supplier catalogue export and bulk update', () => {
  it('exports every variant, checks without changing anything, then applies stock and prices', async () => {
    const s = await seller();
    const p = await product(s, 100);
    const sku = await prisma.sku.findUniqueOrThrow({ where: { id: p.skuId } });
    const exp = await s.client.get(`/seller/workspaces/${s.ws}/catalog-export.csv`).expect(200);
    expect(exp.headers['content-type']).toContain('text/csv');
    const lines = exp.text
      .replace(/^\uFEFF/, '')
      .trim()
      .split('\r\n');
    expect(lines[0]).toMatch(/^sku_code,on_hand,moq,order_increment,prices,product_id/);
    expect(lines.find((l) => l.startsWith(sku.code))).toContain(`${sku.code},100,10,1,10:10.00`);

    const path = `/seller/workspaces/${s.ws}/bulk-update`;
    const f = csv(['sku_code,on_hand,prices', `${sku.code},250,10:9.50; 50:9.00`]);
    // TIERED is not the product's model: a FIXED product takes one price only.
    const wrong = (await s.client.upload(path, { dry_run: 'true' }, f).expect(200)).body.data;
    expect(wrong.valid).toBe(false);
    expect(wrong.errors).toContainEqual({ row: 2, field: 'prices', problem: 'fixed_single_tier' });

    const g = csv(['sku_code,on_hand,prices', `${sku.code},250,9.50`]);
    const check = (await s.client.upload(path, { dry_run: 'true' }, g).expect(200)).body.data;
    expect(check).toMatchObject({ valid: true, applied: false, unchanged: 0 });
    expect(check.changes[0]).toMatchObject({
      sku_code: sku.code,
      on_hand: { from: 100, to: 250 },
      pricing: { from: '10:10.00', to: '10:9.50' },
    });
    expect((await prisma.inventory.findUniqueOrThrow({ where: { skuId: p.skuId } })).onHand).toBe(
      100,
    );

    const done = (await s.client.upload(path, { dry_run: 'false' }, g).expect(200)).body.data;
    expect(done).toMatchObject({ valid: true, applied: true });
    const after = await prisma.sku.findUniqueOrThrow({
      where: { id: p.skuId },
      include: { tiers: true, inventory: true, movements: { orderBy: { createdAt: 'desc' } } },
    });
    expect(after.inventory?.onHand).toBe(250);
    expect(after.tiers.map((t) => [t.minQty, t.unitPriceFils])).toEqual([[10, 950n]]);
    expect(after.movements[0]).toMatchObject({ kind: 'SET_ON_HAND', deltaOnHand: 150 });
    expect(after.movements[0]!.reason).toContain('Bulk update');
    const prod = await prisma.product.findUniqueOrThrow({ where: { id: p.productId } });
    expect(prod.minPriceFils).toBe(950n);
    const audits = await prisma.auditEvent.findMany({
      where: {
        companyId: s.companyId,
        action: { in: ['catalog.bulk_updated', 'product.pricing_updated'] },
      },
    });
    expect(audits.filter((a) => a.action === 'catalog.bulk_updated')).toHaveLength(1);
    expect(
      audits.filter(
        (a) =>
          a.action === 'product.pricing_updated' &&
          (a.redactedDiff as { source?: string } | null)?.source === 'bulk_update',
      ),
    ).toHaveLength(1);

    // Uploading the same file again changes nothing.
    const again = (await s.client.upload(path, { dry_run: 'false' }, g).expect(200)).body.data;
    expect(again).toMatchObject({ valid: true, applied: false, unchanged: 1, changes: [] });
  });

  it('is all or nothing, never goes below held stock and cannot reach another supplier', async () => {
    const s = await seller();
    const other = await seller();
    const a = await product(s, 100);
    const b = await product(s, 100);
    const foreign = await product(other, 100);
    const [sa, sb, sf] = await Promise.all(
      [a, b, foreign].map((x) => prisma.sku.findUniqueOrThrow({ where: { id: x.skuId } })),
    );
    await s.client
      .post(`/seller/workspaces/${s.ws}/inventory/${b.skuId}/adjust`, {
        kind: 'MARK_UNAVAILABLE',
        quantity: 80,
        reason: 'Damaged pallet',
      })
      .expect(200);
    const path = `/seller/workspaces/${s.ws}/bulk-update`;
    const r = (
      await s.client
        .upload(
          path,
          { dry_run: 'false' },
          csv(['sku_code,on_hand', `${sa!.code},300`, `${sb!.code},50`, `${sf!.code},1`]),
        )
        .expect(200)
    ).body.data;
    expect(r).toMatchObject({ valid: false, applied: false });
    expect(r.errors).toEqual([
      { row: 3, field: 'on_hand', problem: 'below_reserved' },
      { row: 4, field: 'sku_code', problem: 'unknown_sku' },
    ]);
    expect((await prisma.inventory.findUniqueOrThrow({ where: { skuId: a.skuId } })).onHand).toBe(
      100,
    );
    expect(
      (await prisma.inventory.findUniqueOrThrow({ where: { skuId: foreign.skuId } })).onHand,
    ).toBe(100);
    await other.client
      .upload(path, { dry_run: 'true' }, csv(['sku_code,on_hand', `${sa!.code},1`]))
      .expect(404);
    await other.client.get(`/seller/workspaces/${s.ws}/catalog-export.csv`).expect(404);
  });

  it('warehouse staff may change stock but not prices; viewers may only export', async () => {
    const s = await seller();
    const p = await product(s, 100);
    const sku = await prisma.sku.findUniqueOrThrow({ where: { id: p.skuId } });
    const wh = await signedInUser(app, env, prisma, 'warehouse');
    const viewer = await signedInUser(app, env, prisma, 'viewer');
    for (const [email, role] of [
      [wh.email, 'WAREHOUSE'],
      [viewer.email, 'VIEWER'],
    ] as const) {
      const u = await prisma.user.findUniqueOrThrow({ where: { email } });
      await prisma.membership.create({ data: { workspaceId: s.ws, userId: u.id, role } });
    }
    const path = `/seller/workspaces/${s.ws}/bulk-update`;
    const price = (
      await wh.client
        .upload(path, { dry_run: 'true' }, csv(['sku_code,prices', `${sku.code},8.00`]))
        .expect(200)
    ).body.data;
    expect(price.errors).toEqual([{ row: 2, field: 'prices', problem: 'forbidden' }]);
    const stock = (
      await wh.client
        .upload(path, { dry_run: 'false' }, csv(['sku_code,on_hand', `${sku.code},120`]))
        .expect(200)
    ).body.data;
    expect(stock).toMatchObject({ valid: true, applied: true });
    await viewer.client.get(`/seller/workspaces/${s.ws}/catalog-export.csv`).expect(200);
    await viewer.client
      .upload(path, { dry_run: 'true' }, csv(['sku_code,on_hand', `${sku.code},1`]))
      .expect(403);
  });
});

describe('P1-08 supplier sales analytics', () => {
  it('counts the supplier own paid orders, top products, buyers and days; nothing from others', async () => {
    const s = await seller();
    const other = await seller();
    const b = await buyer();
    const p = await product(s, 500);
    await addToCart(b, p.skuId, 100).expect(201);
    const c = await checkoutFor(b);
    const sessionId = await startPayment(b, c.id);
    expect(await completeSandboxSession(prisma, sessionId, 'success')).toBe(true);
    await deliverQueued(sessionId);
    await processEvents(prisma);
    const order = await prisma.order.findUniqueOrThrow({ where: { id: c.orders[0].id as string } });
    expect(order.state).toBe('CONFIRMED');

    const a = (await s.client.get(`/seller/workspaces/${s.ws}/analytics`).expect(200)).body.data;
    expect(a.daily).toHaveLength(30);
    expect(a.orders).toMatchObject({ paid: 1, in_progress: 1, cancelled: 0, completed: 0 });
    expect(a.sales).toMatchObject({
      merchandise_fils: order.merchandiseFils.toString(),
      total_fils: order.totalFils.toString(),
      average_order_fils: order.merchandiseFils.toString(),
      commission_fils: order.commissionFils.toString(),
      payable_fils: order.sellerPayableFils.toString(),
    });
    expect(a.buyers).toEqual({ distinct: 1, repeat: 0, new: 1 });
    expect(a.top_products[0]).toMatchObject({ product_id: p.productId, quantity: 100, orders: 1 });
    expect(a.daily.reduce((n: number, d: { orders: number }) => n + d.orders, 0)).toBe(1);

    const o = (await other.client.get(`/seller/workspaces/${other.ws}/analytics`).expect(200)).body
      .data;
    expect(o.orders.paid).toBe(0);
    expect(o.top_products).toEqual([]);
    await other.client.get(`/seller/workspaces/${s.ws}/analytics`).expect(404);

    // Roles without seller.finance do not see commission or payable amounts.
    const viewer = await signedInUser(app, env, prisma, 'viewer');
    const u = await prisma.user.findUniqueOrThrow({ where: { email: viewer.email } });
    await prisma.membership.create({ data: { workspaceId: s.ws, userId: u.id, role: 'VIEWER' } });
    const v = (await viewer.client.get(`/seller/workspaces/${s.ws}/analytics`).expect(200)).body
      .data;
    expect(v.sales).toMatchObject({ commission_fils: null, payable_fils: null });

    const day = await s.client.get(`/seller/workspaces/${s.ws}/analytics.csv`).expect(200);
    expect(day.text).toContain('date,paid_orders,merchandise_aed');
    await s.client
      .get(`/seller/workspaces/${s.ws}/analytics`)
      .query({ from: '2026-01-10', to: '2026-01-01' })
      .expect(422);
    await s.client
      .get(`/seller/workspaces/${s.ws}/analytics`)
      .query({ from: '2024-01-01', to: '2026-01-01' })
      .expect(422);
  });
});
