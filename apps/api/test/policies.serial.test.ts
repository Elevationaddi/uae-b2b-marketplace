/**
 * Phase 9F (P0-07) approval, re-acceptance and production refusal against PostgreSQL. An approved
 * policy version affects every user, so this file runs on its own after the parallel suite and
 * retires every version it approved.
 */
import type { AppEnv } from '@app/config';
import { authenticator } from 'otplib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commerceFixtures, setupCommerce, type CommerceCtx } from './commerce-fixtures';
import { loggedInAdmin, signedInUser } from './helpers';
import { PolicyService } from '../src/legal/policy.service';

const ctx = {} as CommerceCtx;
const f = commerceFixtures(ctx);

/** TOTP codes are single-use by value: each step-up uses a fresh super-admin. */
async function superAdmin() {
  const a = await loggedInAdmin(ctx.app, ctx.env, ctx.prisma, ['SUPER_ADMIN']);
  const next = authenticator.clone({ epoch: Date.now() + 30_000 }).generate(a.secret);
  return { ...a, code: next };
}
const retireAll = () =>
  ctx.prisma.policyVersion.updateMany({
    where: { state: 'APPROVED' },
    data: { state: 'RETIRED', retiredAt: new Date() },
  });
const tag = () => `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

beforeAll(async () => {
  Object.assign(ctx, await setupCommerce({ REDIS_URL: '' }));
  await retireAll();
}, 90_000);
afterAll(async () => {
  await retireAll();
  await ctx.app?.close();
  await ctx.prisma?.$disconnect();
});

describe('Phase 9F policy approval and re-acceptance', () => {
  it('approval freezes the text, blocks checkout until re-accepted, and retirement lifts it', async () => {
    const compliance = await loggedInAdmin(ctx.app, ctx.env, ctx.prisma, ['COMPLIANCE']);
    const s = await f.seller();
    const p = await f.product(s, 100);
    const b = await f.buyer();
    await f.addToCart(b, p.skuId, 10).expect(201);

    const d = (
      await compliance.client
        .post('/admin/policies', {
          kind: 'PLATFORM_TERMS',
          version: tag(),
          title_en: 'Platform terms',
          title_ar: 'شروط المنصة',
          body_en: 'Approved test text.',
          body_ar: 'نص تجريبي معتمد.',
        })
        .expect(201)
    ).body.data;

    // Approval needs a super-admin, an effective date that is not in the past and a fresh code.
    const sa = await superAdmin();
    await sa.client
      .post(`/admin/policies/${d.id}/approve`, {
        effective_at: new Date(Date.now() - 3_600_000).toISOString(),
        approval_reference: 'Adviser memo T-1',
        totp_code: sa.code,
      })
      .expect(422);
    await sa.client
      .post(`/admin/policies/${d.id}/approve`, {
        effective_at: new Date().toISOString(),
        approval_reference: 'Adviser memo T-1',
        totp_code: '000000',
      })
      .expect((r) => expect(r.status).toBeGreaterThanOrEqual(400));
    const approved = (
      await sa.client
        .post(`/admin/policies/${d.id}/approve`, {
          effective_at: new Date().toISOString(),
          approval_reference: 'Adviser memo T-1',
          totp_code: sa.code,
        })
        .expect(200)
    ).body.data;
    expect(approved).toMatchObject({
      state: 'APPROVED',
      binding: true,
      approval_reference: 'Adviser memo T-1',
    });
    expect(
      await ctx.prisma.auditEvent.findFirst({
        where: { action: 'policy.approved', actorId: sa.id },
      }),
    ).toBeTruthy();

    // Approved text is frozen in the API and in the database.
    await compliance.client
      .patch(`/admin/policies/${d.id}`, { body_en: 'Changed' })
      .expect(409)
      .expect((r) => expect(r.body.error.message_key).toBe('policy.not_draft'));
    await expect(
      ctx.prisma.policyVersion.update({ where: { id: d.id }, data: { bodyEn: 'Changed' } }),
    ).rejects.toThrow();
    await expect(ctx.prisma.policyVersion.delete({ where: { id: d.id } })).rejects.toThrow();

    // The buyer accepted a draft at registration, so the approved terms are pending.
    const mine = (await b.client.get('/me/policies').expect(200)).body.data;
    expect(mine.pending.map((x: { id: string }) => x.id)).toContain(d.id);
    const pv = await f.preview(b);
    await f
      .createCheckout(b, pv.preview_hash)
      .expect(409)
      .expect((r) => expect(r.body.error.message_key).toBe('policy.reacceptance_required'));

    await b.client
      .post('/me/policies/accept', { items: [{ policy_version_id: d.id }] })
      .expect(200);
    const after = (await b.client.get('/me/policies').expect(200)).body.data;
    expect(after.pending).toEqual([]);
    expect(after.history[0]).toMatchObject({
      kind: 'PLATFORM_TERMS',
      context: 'REACCEPTANCE',
      version_state: 'APPROVED',
    });
    const chk = (await f.createCheckout(b, pv.preview_hash).expect(201)).body.data;
    expect(chk.id).toBeTruthy();
    const atCheckout = await ctx.prisma.policyAcceptance.count({
      where: { companyId: b.companyId, context: 'CHECKOUT' },
    });
    // One row per checkout policy that has a version (only some kinds have drafts in tests).
    expect(atCheckout).toBeGreaterThanOrEqual(1);

    // A new account accepts the approved version at registration.
    const u = await signedInUser(ctx.app, ctx.env, ctx.prisma, 'polapproved');
    const hist = (await u.client.get('/me/policies').expect(200)).body.data.history;
    expect(hist.find((h: { kind: string }) => h.kind === 'PLATFORM_TERMS')).toMatchObject({
      version: d.version,
      version_state: 'APPROVED',
    });

    // Retiring needs a super-admin and a fresh code; afterwards nothing is pending.
    await compliance.client
      .post(`/admin/policies/${d.id}/retire`, { reason: 'Test', totp_code: '123456' })
      .expect(403);
    const sa2 = await superAdmin();
    const retired = (
      await sa2.client
        .post(`/admin/policies/${d.id}/retire`, {
          reason: 'Superseded in test',
          totp_code: sa2.code,
        })
        .expect(200)
    ).body.data;
    expect(retired).toMatchObject({ state: 'RETIRED', binding: false });
    const sa3 = await superAdmin();
    await sa3.client
      .post(`/admin/policies/${d.id}/retire`, { reason: 'Again', totp_code: sa3.code })
      .expect(409);
    // An earlier version stays readable by its version name.
    const old = (
      await u.client.get(`/legal/policies/PLATFORM_TERMS?version=${d.version}`).expect(200)
    ).body.data;
    expect(old).toMatchObject({ state: 'RETIRED', binding: false });
  });

  it('in production, steps that need an unapproved policy are refused', async () => {
    await retireAll();
    const strict = new PolicyService(
      ctx.prisma,
      { ...ctx.env, appEnv: 'production' } as AppEnv,
      null as never,
    );
    const user = await ctx.prisma.user.findFirstOrThrow({ where: { accountType: 'COMPANY' } });
    const meta = { ip: '127.0.0.1', userAgent: 'test', requestId: 'policy-test' } as never;
    // No approved version is in force for any kind at this point.
    await expect(
      ctx.prisma.$transaction((tx) =>
        strict.accept(tx, user.id, null, 'REGISTRATION', ['PLATFORM_TERMS', 'PRIVACY'], meta),
      ),
    ).rejects.toMatchObject({ messageKey: 'policy.not_approved' });
    // Drafts are not published in production.
    expect(await strict.publicList()).toEqual([]);
  });
});
