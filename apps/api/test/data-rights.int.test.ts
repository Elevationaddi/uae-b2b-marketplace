/**
 * C-19 / P8-24 integration tests against PostgreSQL: company data export (owner only, 24 h,
 * requester only), closure requests decided by compliance with blockers, legal holds that block
 * closure and stay hidden from the company, and a closed company that can never be reinstated.
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import { expireExports, type PrismaClient } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commerceFixtures, setupCommerce, type Buyer, type CommerceCtx } from './commerce-fixtures';
import { Client, PASSWORD, emailedToken, loggedInAdmin, uniqueEmail } from './helpers';

let app: INestApplication;
let env: AppEnv;
let prisma: PrismaClient;
let compliance: Client;
let support: Client;
const ctx = {} as CommerceCtx;
const { seller, buyer } = commerceFixtures(ctx);

beforeAll(async () => {
  Object.assign(ctx, await setupCommerce());
  ({ app, env, prisma, compliance } = ctx);
  support = (await loggedInAdmin(app, env, prisma, ['SUPPORT'])).client;
}, 180_000);

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

async function member(b: Buyer, role: string): Promise<Client> {
  const email = uniqueEmail('member');
  await b.client.post(`/workspaces/${b.ws}/invitations`, { email, role }).expect(201);
  const token = await emailedToken(prisma, email, 'invitation');
  const c = await new Client(app, env.WEB_ORIGIN).init();
  await c.post('/auth/register', { email, password: PASSWORD, full_name: 'Member' }).expect(202);
  await c
    .post('/auth/verify-email', { token: await emailedToken(prisma, email, 'verify_email') })
    .expect(200);
  await c.post('/auth/login', { email, password: PASSWORD }).expect(200);
  await c.refreshCsrf();
  await c.post('/invitations/accept', { token }).expect(200);
  return c;
}

const rights = (companyId: string) => `/companies/${companyId}/data-rights`;

describe('C-19 company data export', () => {
  it('owners download their own company data for 24 hours; others cannot', async () => {
    const b = await buyer();
    const path = rights(b.companyId);
    const viewer = await member(b, 'VIEWER');
    expect((await viewer.get(path).expect(200)).body.data.can_manage).toBe(false);
    await viewer.post(`${path}/exports`).expect(403);
    const outsider = await buyer();
    await outsider.client.get(path).expect(404);
    await outsider.client.post(`${path}/exports`).expect(404);

    const v = (await b.client.post(`${path}/exports`).expect(201)).body.data;
    expect(v.exports).toHaveLength(1);
    const e = v.exports[0];
    expect(e).toMatchObject({ available: true, mine: true });
    const file = await b.client.get(`${path}/exports/${e.id}/download`).expect(200);
    expect(file.headers['content-type']).toMatch(/^application\/json/);
    const data = JSON.parse(file.text);
    expect(data.format).toBe('marketplace-company-data/1');
    expect(data.company.licence_number).toBeTruthy();
    expect(data.addresses.length).toBeGreaterThan(0);
    expect(data.members.some((m: { role: string }) => m.role === 'OWNER')).toBe(true);
    // Another company never appears; another owner cannot download it.
    expect(file.text).not.toContain(outsider.companyId);
    await viewer.get(`${path}/exports/${e.id}/download`).expect(404);
    await outsider.client.get(`${rights(outsider.companyId)}/exports/${e.id}/download`).expect(404);
    expect(
      await prisma.auditEvent.count({
        where: { resourceId: e.id, action: { startsWith: 'company.data_export' } },
      }),
    ).toBe(2);

    // After 24 hours the content is deleted; the record stays.
    await prisma.companyDataExport.update({
      where: { id: e.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await expireExports(prisma);
    await b.client.get(`${path}/exports/${e.id}/download`).expect(409);
    expect(
      (await prisma.companyDataExport.findUniqueOrThrow({ where: { id: e.id } })).content,
    ).toBeNull();

    // At most 3 exports a day.
    await b.client.post(`${path}/exports`).expect(201);
    await b.client.post(`${path}/exports`).expect(201);
    const limited = await b.client.post(`${path}/exports`).expect(409);
    expect(limited.body.error.message_key).toBe('data_rights.export_limit');
  });
});

describe('C-19 closure and legal hold', () => {
  it('compliance decides closures; holds and open work block approval; closed is final', async () => {
    const s = await seller();
    const path = rights(s.companyId);
    await s.client.post(`${path}/closure`, {}).expect(422);
    const v = (
      await s.client.post(`${path}/closure`, { reason: 'We are winding down.' }).expect(201)
    ).body.data;
    expect(v.closure).toMatchObject({ state: 'REQUESTED' });
    await s.client.post(`${path}/closure`, { reason: 'Again' }).expect(409);

    // Support cannot see or decide; compliance sees the queue.
    await support.get('/admin/closure-requests').expect(403);
    const queue = (await compliance.get('/admin/closure-requests').expect(200)).body.data;
    const item = queue.find((x: { company_id: string }) => x.company_id === s.companyId);
    expect(item).toBeTruthy();

    // A legal hold blocks approval and is never shown to the company.
    const held = (
      await compliance
        .post(`/admin/companies/${s.companyId}/legal-holds`, {
          reason: 'Court order 12/2026 (fictional).',
        })
        .expect(201)
    ).body.data;
    expect(held.blockers).toContain('legal_hold');
    const blocked = await compliance
      .post(`/admin/closure-requests/${item.id}/decide`, { approve: true, reason: 'ok' })
      .expect(409);
    expect(blocked.body.error.message_key).toBe('data_rights.closure_blocked');
    expect(blocked.body.error.field_errors.blockers).toContain('legal_hold');
    expect(JSON.stringify((await s.client.get(path).expect(200)).body.data)).not.toContain(
      'Court order',
    );

    const holdId = held.legal_holds[0].id;
    await compliance
      .post(`/admin/legal-holds/${holdId}/release`, { reason: 'Order lifted.' })
      .expect(200);
    await compliance.post(`/admin/legal-holds/${holdId}/release`, { reason: 'again' }).expect(409);

    const approved = (
      await compliance
        .post(`/admin/closure-requests/${item.id}/decide`, {
          approve: true,
          reason: 'Nothing open.',
        })
        .expect(200)
    ).body.data;
    expect(approved.closed_at).not.toBeNull();
    const c = await prisma.company.findUniqueOrThrow({ where: { id: s.companyId } });
    expect(c).toMatchObject({ status: 'SUSPENDED', suspensionKind: 'CLOSED' });
    expect((await s.client.get(path).expect(200)).body.data.closure.state).toBe('APPROVED');
    await compliance
      .post(`/admin/closure-requests/${item.id}/decide`, { approve: false, reason: 'late' })
      .expect(409);
    // Never reinstated; records are kept.
    await compliance
      .post(`/admin/companies/${s.companyId}/reactivate`, { reason: 'Mistake' })
      .expect(409);
    await s.client.post(`${path}/closure`, { reason: 'Again' }).expect(409);
    expect(await prisma.workspace.count({ where: { companyId: s.companyId } })).toBeGreaterThan(0);
  });

  it('owners may withdraw; compliance may reject; members cannot request', async () => {
    const b = await buyer();
    const path = rights(b.companyId);
    const viewer = await member(b, 'VIEWER');
    await viewer.post(`${path}/closure`, { reason: 'x' }).expect(403);
    await b.client.post(`${path}/closure`, { reason: 'Changing supplier platforms.' }).expect(201);
    const w = (await b.client.post(`${path}/closure/withdraw`).expect(200)).body.data;
    expect(w.closure.state).toBe('WITHDRAWN');
    await b.client.post(`${path}/closure/withdraw`).expect(409);
    await b.client.post(`${path}/closure`, { reason: 'Second try.' }).expect(201);
    const r = (await compliance.get(`/admin/companies/${b.companyId}/data-rights`).expect(200)).body
      .data;
    const open = r.closure_requests.find((x: { state: string }) => x.state === 'REQUESTED');
    const rejected = (
      await compliance
        .post(`/admin/closure-requests/${open.id}/decide`, {
          approve: false,
          reason: 'Please settle the open request first.',
        })
        .expect(200)
    ).body.data;
    expect(rejected.closed_at).toBeNull();
    expect((await b.client.get(path).expect(200)).body.data.closure).toMatchObject({
      state: 'REJECTED',
      decision_reason: 'Please settle the open request first.',
    });
  });
});
