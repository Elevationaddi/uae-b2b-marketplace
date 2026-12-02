/**
 * Phase 9D (P1-09) supplier bulk product import, integration tests against PostgreSQL: check then
 * import a CSV as drafts (nothing published), all-or-nothing with row-level errors, a 500-row
 * file, existing SKU codes and unknown categories refused, tenant isolation.
 */
import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '@app/db';
import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commerceFixtures, setupCommerce, type CommerceCtx } from './commerce-fixtures';

let app: INestApplication;
let prisma: PrismaClient;
let slug: string;

const ctx = {} as CommerceCtx;
const { seller, buyer } = commerceFixtures(ctx);
const tag = () => randomBytes(3).toString('hex').toUpperCase();
const HEADER = 'sku_code,title_en,title_ar,category,mode,unit,price_aed,moq,order_increment,stock';

function file(lines: string[]) {
  return {
    name: 'products.csv',
    content: Buffer.from([HEADER, ...lines].join('\r\n')),
    type: 'text/csv',
  };
}

beforeAll(async () => {
  Object.assign(ctx, await setupCommerce());
  ({ app, prisma } = ctx);
  slug = (await prisma.category.findUniqueOrThrow({ where: { id: ctx.categoryId } })).slug;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe('Phase 9D bulk product import', () => {
  it('checks, then imports drafts with price, stock and history; nothing is published', async () => {
    const s = await seller();
    const t = tag();
    const tpl = await s.client
      .get(`/seller/workspaces/${s.ws}/product-import/template`)
      .expect(200);
    expect(tpl.headers['content-type']).toContain('text/csv');
    expect(tpl.text).toContain('sku_code,title_en,title_ar,description_en');

    const f = file([
      `IMP-${t}-1,Imported carton ${t},كرتون,${slug},READY_STOCK,CARTON,12.50,10,10,300`,
      `IMP-${t}-2,Imported labels ${t},,${slug},MADE_TO_ORDER,ROLL,,20,5,`,
    ]);
    const path = `/seller/workspaces/${s.ws}/product-import`;
    const check = (await s.client.upload(path, { dry_run: 'true' }, f).expect(200)).body.data;
    expect(check).toMatchObject({ dry_run: true, valid: true, rows: 2, errors: [], created: [] });
    expect(
      await prisma.sku.count({
        where: { sellerWorkspaceId: s.ws, code: { startsWith: `IMP-${t}` } },
      }),
    ).toBe(0);

    const done = (await s.client.upload(path, { dry_run: 'false' }, f).expect(200)).body.data;
    expect(done).toMatchObject({ dry_run: false, valid: true, rows: 2 });
    expect(done.created.map((c: { sku_code: string }) => c.sku_code)).toEqual([
      `IMP-${t}-1`,
      `IMP-${t}-2`,
    ]);

    const [a, b] = await Promise.all(
      (done.created as { id: string }[]).map((c) =>
        prisma.product.findUniqueOrThrow({
          where: { id: c.id },
          include: {
            skus: { include: { tiers: true, inventory: true, movements: true } },
            versions: true,
          },
        }),
      ),
    );
    expect(a!.status).toBe('DRAFT');
    expect(a!.priceType).toBe('FIXED');
    expect(a!.versions[0]).toMatchObject({ titleAr: 'كرتون', mode: 'READY_STOCK', state: 'DRAFT' });
    const sku = a!.skus[0]!;
    expect(sku).toMatchObject({ unit: 'CARTON', moq: 10, orderIncrement: 10 });
    expect(sku.tiers.map((x) => [x.minQty, x.unitPriceFils])).toEqual([[10, 1250n]]);
    expect(sku.inventory?.onHand).toBe(300);
    expect(sku.movements.map((m) => [m.kind, m.deltaOnHand, m.reason])).toEqual([
      ['RECEIVE', 300, 'Bulk product import'],
    ]);
    expect(b!.priceType).toBe('QUOTE_ONLY');
    expect(b!.skus[0]!.tiers).toEqual([]);
    expect(
      await prisma.moderationEvent.count({ where: { productId: a!.id, action: 'imported' } }),
    ).toBe(1);
    expect(
      await prisma.auditEvent.count({
        where: { action: 'product.bulk_imported', resourceId: s.ws },
      }),
    ).toBe(1);

    // The supplier sees them as drafts; the marketplace does not.
    const mine = (await s.client.get(`/seller/workspaces/${s.ws}/products/${a!.id}`).expect(200))
      .body.data;
    expect(mine.status).toBe('DRAFT');
    const listed = await prisma.$queryRaw<{ n: bigint }[]>`
      SELECT count(*)::bigint AS n FROM marketplace_products WHERE id = ${a!.id}::uuid`;
    expect(listed[0]!.n).toBe(0n);

    // Importing the same file again: the codes exist, nothing more is created.
    const again = (await s.client.upload(path, { dry_run: 'false' }, f).expect(200)).body.data;
    expect(again.valid).toBe(false);
    expect(again.errors).toEqual([
      { row: 2, field: 'sku_code', problem: 'exists' },
      { row: 3, field: 'sku_code', problem: 'exists' },
    ]);
    expect(again.created).toEqual([]);
  }, 60_000);

  it('all or nothing: one bad row stops the whole file; unknown categories are named', async () => {
    const s = await seller();
    const t = tag();
    const res = (
      await s.client
        .upload(
          `/seller/workspaces/${s.ws}/product-import`,
          { dry_run: 'false' },
          file([
            `OK-${t},Good product ${t},,${slug},,PIECE,5,1,1,10`,
            `BAD-${t},Bad category ${t},,no-such-category,,PIECE,5,1,1,10`,
          ]),
        )
        .expect(200)
    ).body.data;
    expect(res).toMatchObject({
      valid: false,
      created: [],
      errors: [{ row: 3, field: 'category', problem: 'category_unavailable' }],
    });
    expect(await prisma.sku.count({ where: { code: `OK-${t}` } })).toBe(0);

    const unreadable = await s.client
      .upload(
        `/seller/workspaces/${s.ws}/product-import`,
        { dry_run: 'true' },
        {
          name: 'x.xlsx',
          content: Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0]),
          type: 'application/octet-stream',
        },
      )
      .expect(422);
    expect(unreadable.body.error.field_errors).toEqual({ file: 'unreadable' });
  });

  it('imports a 500-row file', async () => {
    const s = await seller();
    const t = tag();
    const lines = Array.from(
      { length: 500 },
      (_, i) =>
        `BULK-${t}-${i},Bulk product ${t} number ${i},,${slug},,BOX,${(i % 90) + 1}.25,5,5,${i}`,
    );
    const res = (
      await s.client
        .upload(`/seller/workspaces/${s.ws}/product-import`, { dry_run: 'false' }, file(lines))
        .expect(200)
    ).body.data;
    expect(res.valid).toBe(true);
    expect(res.created).toHaveLength(500);
    expect(
      await prisma.product.count({ where: { sellerWorkspaceId: s.ws, status: 'DRAFT' } }),
    ).toBeGreaterThanOrEqual(500);
  }, 120_000);

  it('only the supplier workspace can import; others get 404', async () => {
    const s = await seller();
    const other = await seller();
    const b = await buyer();
    const f = file([`X-${tag()},Some product,,${slug},,PIECE,5,1,1,1`]);
    await other.client
      .upload(`/seller/workspaces/${s.ws}/product-import`, { dry_run: 'true' }, f)
      .expect(404);
    await b.client
      .upload(`/seller/workspaces/${b.ws}/product-import`, { dry_run: 'true' }, f)
      .expect(404);
    await other.client.get(`/seller/workspaces/${s.ws}/product-import/template`).expect(404);
  });
});
