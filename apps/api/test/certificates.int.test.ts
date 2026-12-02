/**
 * Phase 9D (P1-14) supplier certificates, integration tests against PostgreSQL: the owner uploads
 * a scanned certificate, compliance verifies or rejects it with a reason, and only verified,
 * unexpired certificates appear on the public supplier page; withdrawal removes the badge; roles
 * and tenants are enforced.
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import { sendCertificateReminders, type PrismaClient } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  commerceFixtures,
  setupCommerce,
  type CommerceCtx,
  type Seller,
} from './commerce-fixtures';
import { Client, loggedInAdmin, SAMPLE_PDF, signedInUser } from './helpers';

let app: INestApplication;
let env: AppEnv;
let prisma: PrismaClient;
let compliance: Client;
let support: Client;
let guest: Client;

const ctx = {} as CommerceCtx;
const { seller, product } = commerceFixtures(ctx);
const future = new Date(Date.now() + 365 * 86_400_000).toISOString().slice(0, 10);
const past = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);

const upload = (s: Seller, fields: Record<string, string>) =>
  s.client.upload(`/seller/workspaces/${s.ws}/certificates`, fields, {
    name: 'iso-9001.pdf',
    content: SAMPLE_PDF,
  });
async function publicCerts(s: Seller) {
  const sf = await prisma.storefront.findUniqueOrThrow({ where: { sellerWorkspaceId: s.ws } });
  return (await guest.get(`/marketplace/suppliers/${sf.id}`).expect(200)).body.data
    .verified_certificates as { name: string }[];
}

beforeAll(async () => {
  Object.assign(ctx, await setupCommerce());
  ({ app, env, prisma } = ctx);
  compliance = (await loggedInAdmin(app, env, prisma, ['COMPLIANCE'])).client;
  support = (await loggedInAdmin(app, env, prisma, ['SUPPORT'])).client;
  guest = await new Client(app, env.WEB_ORIGIN).init();
}, 180_000);

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe('Phase 9D supplier certificates', () => {
  it('only a compliance-verified, unexpired certificate is shown publicly', async () => {
    const s = await seller();
    const c = (
      await upload(s, {
        name: 'ISO 9001:2015',
        issuer: 'Fictional Certification Body',
        number: 'QMS-12345',
        valid_until: future,
      }).expect(201)
    ).body.data;
    expect(c).toMatchObject({ state: 'PENDING', expired: false, file_scan: 'CLEAN' });
    expect(await publicCerts(s)).toEqual([]);

    const queue = (await compliance.get('/admin/certificates?state=PENDING').expect(200)).body.data;
    expect(queue.find((x: { id: string }) => x.id === c.id)).toMatchObject({
      name: 'ISO 9001:2015',
      company_id: expect.any(String),
    });
    await support.get('/admin/certificates').expect(403);
    const file = await compliance.get(`/admin/certificates/${c.id}/file`).expect(200);
    expect(file.headers['content-disposition']).toContain('iso-9001.pdf');
    expect(
      await prisma.auditEvent.count({
        where: { action: 'certificate.file_downloaded', resourceId: c.id },
      }),
    ).toBe(1);

    const noReason = await compliance
      .post(`/admin/certificates/${c.id}/decide`, { decision: 'REJECTED' })
      .expect(422);
    expect(noReason.body.error.field_errors).toEqual({ reason: 'required' });
    const ok = (
      await compliance
        .post(`/admin/certificates/${c.id}/decide`, { decision: 'VERIFIED' })
        .expect(200)
    ).body.data;
    expect(ok.state).toBe('VERIFIED');
    await compliance
      .post(`/admin/certificates/${c.id}/decide`, { decision: 'VERIFIED' })
      .expect(409);
    expect(await publicCerts(s)).toEqual([
      {
        name: 'ISO 9001:2015',
        issuer: 'Fictional Certification Body',
        number: 'QMS-12345',
        valid_until: future,
        issued_on: null,
      },
    ]);
    const owner = await prisma.membership.findFirstOrThrow({
      where: { workspaceId: s.ws, role: 'OWNER' },
    });
    expect(
      await prisma.notification.count({
        where: { userId: owner.userId, type: 'certificate.verified' },
      }),
    ).toBe(1);

    // Past its validity date the badge disappears (the record stays, marked expired).
    await prisma.supplierCertificate.update({
      where: { id: c.id },
      data: { validUntil: new Date(`${past}T00:00:00Z`) },
    });
    expect(await publicCerts(s)).toEqual([]);
    const mine = (await s.client.get(`/seller/workspaces/${s.ws}/certificates`).expect(200)).body
      .data;
    expect(mine[0]).toMatchObject({ state: 'VERIFIED', expired: true });
  });

  it('rejected certificates need a reason; withdrawn ones lose the badge', async () => {
    const s = await seller();
    const a = (
      await upload(s, { name: 'Halal certificate', issuer: 'Fictional Halal Authority' }).expect(
        201,
      )
    ).body.data;
    const r = (
      await compliance
        .post(`/admin/certificates/${a.id}/decide`, {
          decision: 'REJECTED',
          reason: 'The document is illegible',
        })
        .expect(200)
    ).body.data;
    expect(r).toMatchObject({ state: 'REJECTED', decision_reason: 'The document is illegible' });
    await s.client.post(`/seller/workspaces/${s.ws}/certificates/${a.id}/withdraw`).expect(409);

    const b = (await upload(s, { name: 'ISO 14001', issuer: 'Fictional Body' }).expect(201)).body
      .data;
    await compliance
      .post(`/admin/certificates/${b.id}/decide`, { decision: 'VERIFIED' })
      .expect(200);
    expect((await publicCerts(s)).map((x) => x.name)).toEqual(['ISO 14001']);
    await s.client.post(`/seller/workspaces/${s.ws}/certificates/${b.id}/withdraw`).expect(200);
    expect(await publicCerts(s)).toEqual([]);

    const bad = await upload(s, {
      name: 'Old certificate',
      issuer: 'Fictional Body',
      valid_until: past,
    }).expect(422);
    expect(bad.body.error.field_errors).toEqual({ valid_until: 'past' });
  });

  it('only the owner uploads; other companies get 404', async () => {
    const s = await seller();
    const other = await seller();
    const c = (await upload(s, { name: 'CE marking', issuer: 'Fictional Body' }).expect(201)).body
      .data;
    await other.client.get(`/seller/workspaces/${s.ws}/certificates`).expect(404);
    await other.client
      .post(`/seller/workspaces/${other.ws}/certificates/${c.id}/withdraw`)
      .expect(404);

    const { client: sales, email } = await signedInUser(app, env, prisma, 'sales');
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    await prisma.membership.create({ data: { workspaceId: s.ws, userId: user.id, role: 'SALES' } });
    await sales.get(`/seller/workspaces/${s.ws}/certificates`).expect(200);
    await sales
      .upload(
        `/seller/workspaces/${s.ws}/certificates`,
        { name: 'X cert', issuer: 'Y body' },
        {
          name: 'x.pdf',
          content: SAMPLE_PDF,
        },
      )
      .expect(403);
    await sales.post(`/seller/workspaces/${s.ws}/certificates/${c.id}/withdraw`).expect(403);
  });
});

describe('certificate issue date, product links and renewal reminders', () => {
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  it('records the issue date and covered products; the product page shows the verified badge', async () => {
    const s = await seller();
    const other = await seller();
    const p = await product(s, 50);
    const foreign = await product(other, 50);
    // Another supplier's product cannot be linked; dates must make sense.
    await upload(s, {
      name: 'CE marking',
      issuer: 'Fictional Body',
      product_ids: foreign.productId,
    }).expect(422);
    await upload(s, { name: 'CE marking', issuer: 'Fictional Body', issued_on: day(5) }).expect(
      422,
    );
    await upload(s, {
      name: 'CE marking',
      issuer: 'Fictional Body',
      issued_on: day(-10),
      valid_until: day(-20),
    }).expect(422);
    const c = (
      await upload(s, {
        name: 'CE marking',
        issuer: 'Fictional Body',
        issued_on: day(-30),
        valid_until: day(300),
        product_ids: p.productId,
      }).expect(201)
    ).body.data;
    expect(c).toMatchObject({ issued_on: day(-30), products: [{ id: p.productId }] });
    const queue = (await compliance.get('/admin/certificates?state=PENDING').expect(200)).body.data;
    expect(queue.find((x: { id: string }) => x.id === c.id).products).toHaveLength(1);

    const page = async () =>
      (await guest.get(`/marketplace/products/${p.productId}`).expect(200)).body.data
        .verified_certificates as { name: string; issued_on: string | null }[];
    expect(await page()).toEqual([]);
    await compliance
      .post(`/admin/certificates/${c.id}/decide`, { decision: 'VERIFIED' })
      .expect(200);
    expect(await page()).toEqual([
      expect.objectContaining({ name: 'CE marking', issued_on: day(-30) }),
    ]);
    // A company-wide certificate is not shown on each product page.
    const sf = await prisma.storefront.findUniqueOrThrow({ where: { sellerWorkspaceId: s.ws } });
    expect(
      (await guest.get(`/marketplace/suppliers/${sf.id}`).expect(200)).body.data
        .verified_certificates,
    ).toHaveLength(1);
    const otherPage = (await guest.get(`/marketplace/products/${foreign.productId}`).expect(200))
      .body.data;
    expect(otherPage.verified_certificates).toEqual([]);
  });

  it('reminds the owner once before expiry and once on expiry', async () => {
    const s = await seller();
    const c = (
      await upload(s, {
        name: 'Halal certificate',
        issuer: 'Fictional Body',
        valid_until: day(10),
      }).expect(201)
    ).body.data;
    await compliance
      .post(`/admin/certificates/${c.id}/decide`, { decision: 'VERIFIED' })
      .expect(200);
    const listed = (await s.client.get(`/seller/workspaces/${s.ws}/certificates`).expect(200)).body
      .data;
    expect(listed.find((x: { id: string }) => x.id === c.id)).toMatchObject({
      expiring_soon: true,
      expired: false,
    });
    const notes = () =>
      prisma.notification.findMany({
        where: {
          type: { in: ['certificate.expiring', 'certificate.expired'] },
          payload: { path: ['certificate_id'], equals: c.id },
        },
      });
    await sendCertificateReminders(prisma);
    await sendCertificateReminders(prisma);
    expect((await notes()).map((n) => n.type)).toEqual(['certificate.expiring']);

    await prisma.supplierCertificate.update({
      where: { id: c.id },
      data: { validUntil: new Date(`${day(-1)}T00:00:00Z`) },
    });
    await sendCertificateReminders(prisma);
    await sendCertificateReminders(prisma);
    expect((await notes()).map((n) => n.type).sort()).toEqual([
      'certificate.expired',
      'certificate.expiring',
    ]);
    expect(await publicCerts(s)).toEqual([]);
  });
});
