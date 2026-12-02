/**
 * Phase 9F (P0-07) policy drafts and acceptance records against PostgreSQL. Only drafts are
 * created here, so nothing becomes binding; approval and re-acceptance live in
 * policies.serial.test.ts because an approved version affects every user.
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import type { PrismaClient } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  PASSWORD,
  companyReadyToSubmit,
  loggedInAdmin,
  makeApp,
  signedInUser,
  uniqueEmail,
} from './helpers';

let app: INestApplication;
let env: AppEnv;
let prisma: PrismaClient;
type Admin = Awaited<ReturnType<typeof loggedInAdmin>>;
let compliance: Admin;
let support: Admin;

const tag = () => `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
const draft = (kind: string, version = tag()) => ({
  kind,
  version,
  title_en: `Test ${kind}`,
  title_ar: `اختبار ${kind}`,
  body_en: `# Test ${kind}\n\nDraft text for tests.`,
  body_ar: `# اختبار\n\nنص تجريبي.`,
  change_summary: 'Test draft',
});

beforeAll(async () => {
  ({ app, env, prisma } = await makeApp({ REDIS_URL: '' }));
  compliance = await loggedInAdmin(app, env, prisma, ['COMPLIANCE']);
  support = await loggedInAdmin(app, env, prisma, ['SUPPORT']);
  // Every kind has at least one draft, so acceptances are recorded (as drafts) in this file.
  for (const kind of [
    'PLATFORM_TERMS',
    'PRIVACY',
    'COOKIES',
    'BUYER_AGREEMENT',
    'DISPUTE_RESOLUTION',
  ])
    await compliance.client.post('/admin/policies', draft(kind)).expect(201);
}, 90_000);
afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

describe('Phase 9F policy drafts', () => {
  it('registration needs the policy box ticked and records draft acceptances', async () => {
    const anon = await new Client(app, env.WEB_ORIGIN).init();
    const res = await anon
      .post('/auth/register', {
        email: uniqueEmail('nopolicy'),
        password: PASSWORD,
        full_name: 'No Policy',
        locale: 'en',
      })
      .expect(422);
    expect(res.body.error.field_errors.accept_policies).toBe('required');

    const u = await signedInUser(app, env, prisma, 'policy');
    const mine = (await u.client.get('/me/policies').expect(200)).body.data;
    const kinds = mine.history.map((h: { kind: string }) => h.kind).sort();
    expect(kinds).toEqual(['COOKIES', 'PLATFORM_TERMS', 'PRIVACY']);
    for (const h of mine.history) {
      expect(h).toMatchObject({
        context: 'REGISTRATION',
        version_state: 'DRAFT',
        company_id: null,
      });
    }
    // Drafts never create a pending re-acceptance.
    expect(mine.pending).toEqual([]);
  });

  it('company submission records the company agreements as drafts', async () => {
    const u = await signedInUser(app, env, prisma, 'polco');
    const company = await companyReadyToSubmit(u.client, ['BUYER']);
    await u.client
      .post(`/companies/${company.id}/verification`, {
        terms_version: 'dev-1',
        expected_version: company.version,
      })
      .expect(200);
    const rows = await prisma.policyAcceptance.findMany({
      where: { companyId: company.id },
      include: { policyVersion: true },
    });
    expect(rows.map((r) => r.policyVersion.kind).sort()).toEqual([
      'BUYER_AGREEMENT',
      'DISPUTE_RESOLUTION',
    ]);
    expect(
      rows.every((r) => r.context === 'COMPANY_SUBMISSION' && r.versionState === 'DRAFT'),
    ).toBe(true);

    // Compliance can look the history up and download it; support cannot.
    await support.client.get(`/admin/policies/acceptances?company_id=${company.id}`).expect(403);
    await compliance.client.get('/admin/policies/acceptances').expect(422);
    const list = (
      await compliance.client
        .get(`/admin/policies/acceptances?company_id=${company.id}`)
        .expect(200)
    ).body.data;
    expect(list).toHaveLength(2);
    const csv = await compliance.client
      .get(`/admin/policies/acceptances.csv?company_id=${company.id}`)
      .expect(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('BUYER_AGREEMENT');
    const audit = await prisma.auditEvent.findFirst({
      where: { action: 'policy.acceptances_exported', actorId: compliance.id },
    });
    expect(audit).toBeTruthy();
  });

  it('public pages show the latest draft, labelled as not binding', async () => {
    const anon = await new Client(app, env.WEB_ORIGIN).init();
    const list = (await anon.get('/legal/policies').expect(200)).body.data;
    const terms = list.find((p: { kind: string }) => p.kind === 'PLATFORM_TERMS');
    expect(terms).toMatchObject({ state: 'DRAFT', binding: false });
    const one = (await anon.get('/legal/policies/PLATFORM_TERMS').expect(200)).body.data;
    expect(one.body_en).toBeTruthy();
    await anon.get('/legal/policies/NOT_A_KIND').expect(422);
    await anon.get('/legal/policies/PLATFORM_TERMS?version=does-not-exist').expect(404);
  });

  it('compliance drafts and edits; only super-admins approve; versions are unique', async () => {
    await support.client.get('/admin/policies').expect(403);
    await support.client.post('/admin/policies', draft('PRIVACY')).expect(403);
    const version = tag();
    const created = (
      await compliance.client.post('/admin/policies', draft('COMMISSION_FEES', version)).expect(201)
    ).body.data;
    expect(created).toMatchObject({ state: 'DRAFT', binding: false, material: true });
    await compliance.client
      .post('/admin/policies', draft('COMMISSION_FEES', version))
      .expect(409)
      .expect((r) => expect(r.body.error.message_key).toBe('policy.version_exists'));
    await compliance.client
      .post('/admin/policies', { ...draft('COMMISSION_FEES'), version: '../bad' })
      .expect(422);
    const edited = (
      await compliance.client
        .patch(`/admin/policies/${created.id}`, { title_en: 'Edited title', material: false })
        .expect(200)
    ).body.data;
    expect(edited).toMatchObject({ title_en: 'Edited title', material: false });

    // Compliance has no approval capability, even with a valid code.
    await compliance.client
      .post(`/admin/policies/${created.id}/approve`, {
        effective_at: new Date().toISOString(),
        approval_reference: 'Adviser memo 1',
        totp_code: '123456',
      })
      .expect(403);
    const all = (await compliance.client.get('/admin/policies').expect(200)).body.data;
    expect(all.some((p: { id: string }) => p.id === created.id)).toBe(true);
    await compliance.client.patch('/admin/policies/not-a-uuid', { title_en: 'x' }).expect(404);
  });

  it('company users cannot reach admin policy routes and admins cannot accept for users', async () => {
    const u = await signedInUser(app, env, prisma, 'polx');
    await u.client
      .get('/admin/policies')
      .expect((r) => expect([401, 403, 404]).toContain(r.status));
    await compliance.client
      .get('/me/policies')
      .expect((r) => expect([401, 403]).toContain(r.status));
    // Accepting something that is not pending is refused.
    const any = await prisma.policyVersion.findFirstOrThrow({ where: { state: 'DRAFT' } });
    await u.client
      .post('/me/policies/accept', { items: [{ policy_version_id: any.id }] })
      .expect(409);
  });
});
