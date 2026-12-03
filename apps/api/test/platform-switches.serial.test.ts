/**
 * Phase 9B emergency controls (kill switches) against PostgreSQL. The switches are platform-wide,
 * so this file runs on its own after the parallel suite (vitest.serial.config.ts) and always leaves
 * every switch running.
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import { submitApprovedSettlements, type PrismaClient, type PspAdapter } from '@app/db';
import { authenticator } from 'otplib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  PASSWORD,
  companyInput,
  loggedInAdmin,
  makeApp,
  signedInUser,
  uniqueEmail,
} from './helpers';

let app: INestApplication;
let env: AppEnv;
let prisma: PrismaClient;

/** TOTP codes are single-use by value; pick one not used yet, waiting for the next step if needed. */
const usedCodes = new Map<string, Set<string>>();
const totpAt = (secret: string, step: number) =>
  authenticator.clone({ epoch: Date.now() + step * 30_000 }).generate(secret);
async function code(secret: string): Promise<string> {
  let used = usedCodes.get(secret);
  if (!used) usedCodes.set(secret, (used = new Set([totpAt(secret, 0), totpAt(secret, -1)])));
  for (;;) {
    for (const step of [1, 0, -1]) {
      const c = totpAt(secret, step);
      if (!used.has(c)) {
        used.add(c);
        return c;
      }
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

type Admin = Awaited<ReturnType<typeof loggedInAdmin>>;
let sa: Admin;
/** Each change uses a fresh super-admin so a TOTP code is always available without waiting. */
async function setSwitch(key: string, paused: boolean) {
  const admin = await loggedInAdmin(app, env, prisma, ['SUPER_ADMIN']);
  const res = await admin.client
    .post(`/admin/platform/switches/${key}`, {
      paused,
      reason: paused ? 'Incident drill: pausing' : 'Incident drill: resuming',
      totp_code: await code(admin.secret),
    })
    .expect(200);
  return { res, admin };
}

beforeAll(async () => {
  ({ app, env, prisma } = await makeApp({ REDIS_URL: '' }));
  await prisma.platformSwitch.updateMany({ data: { paused: false } });
  await prisma.operationalSetting.deleteMany();
  sa = await loggedInAdmin(app, env, prisma, ['SUPER_ADMIN']);
}, 60_000);
afterAll(async () => {
  await prisma?.platformSwitch.updateMany({ data: { paused: false } });
  await prisma?.operationalSetting.deleteMany();
  await app?.close();
  await prisma?.$disconnect();
});

describe('Phase 9B emergency controls', () => {
  it('only super-admins see and change switches, with a reason and a fresh code', async () => {
    const finance = await loggedInAdmin(app, env, prisma, ['FINANCE_APPROVER']);
    await finance.client.get('/admin/platform/switches').expect(403);
    await finance.client
      .post('/admin/platform/switches/CHECKOUT', {
        paused: true,
        reason: 'Not allowed',
        totp_code: await code(finance.secret),
      })
      .expect(403);

    const list = (await sa.client.get('/admin/platform/switches').expect(200)).body.data as {
      key: string;
      paused: boolean;
    }[];
    expect(list.map((s) => s.key)).toEqual([
      'MAINTENANCE',
      'REGISTRATION',
      'ONBOARDING',
      'PRODUCT_SUBMISSIONS',
      'CHECKOUT',
      'PAYMENT_INITIATION',
      'PAYOUT_SUBMISSION',
      'REFUND_SUBMISSION',
      'UPLOADS',
    ]);
    expect(list.every((s) => !s.paused)).toBe(true);

    const bad = await sa.client
      .post('/admin/platform/switches/CHECKOUT', {
        paused: true,
        reason: 'Drill',
        totp_code: '000000',
      })
      .expect(422);
    expect(bad.body.error.field_errors.totp_code).toBe('invalid');
    await sa.client
      .post('/admin/platform/switches/NOT_A_SWITCH', {
        paused: true,
        reason: 'Drill run',
        totp_code: '123456',
      })
      .expect(404);
    await sa.client
      .post('/admin/platform/switches/CHECKOUT', { paused: true, totp_code: '123456' })
      .expect(422);
  }, 60_000);

  it('pauses and resumes registration; the change is public and audited', async () => {
    const since = new Date();
    const { res, admin } = await setSwitch('REGISTRATION', true);
    expect(res.body.data).toMatchObject({
      key: 'REGISTRATION',
      paused: true,
      changed_by: admin.email,
    });
    const status = await new Client(app, env.WEB_ORIGIN).init();
    expect((await status.get('/platform/status').expect(200)).body.data.paused).toEqual([
      'REGISTRATION',
    ]);
    const again = await sa.client
      .post('/admin/platform/switches/REGISTRATION', {
        paused: true,
        reason: 'Pausing twice',
        totp_code: await code(sa.secret),
      })
      .expect(409);
    expect(again.body.error.message_key).toBe('platform.already_in_state');

    const reg = {
      password: PASSWORD,
      full_name: 'Paused Person',
      locale: 'en',
      accept_policies: true,
    };
    const refused = await status
      .post('/auth/register', { ...reg, email: uniqueEmail('paused') })
      .expect(503);
    expect(refused.body.error.message_key).toBe('platform.paused.REGISTRATION');

    await setSwitch('REGISTRATION', false);
    await status.post('/auth/register', { ...reg, email: uniqueEmail('resumed') }).expect(202);
    expect(
      await prisma.auditEvent.count({
        where: {
          createdAt: { gte: since },
          action: { in: ['platform.switch_paused', 'platform.switch_resumed'] },
          resourceType: 'platform_switch',
          resourceId: 'REGISTRATION',
        },
      }),
    ).toBe(2);
  }, 60_000);

  it('maintenance refuses company changes but keeps reading, signing in and staff tools', async () => {
    const { client: user, email } = await signedInUser(app, env, prisma, 'maint');
    await setSwitch('MAINTENANCE', true);
    try {
      const r = await user.patch('/me', { full_name: 'New Name' }).expect(503);
      expect(r.body.error.message_key).toBe('platform.paused.MAINTENANCE');
      await user.post('/companies', companyInput()).expect(503);
      await user.get('/me').expect(200);
      const again = await new Client(app, env.WEB_ORIGIN).init();
      await again.post('/auth/login', { email, password: PASSWORD }).expect(200);
      await sa.client.get('/admin/staff').expect(200);
    } finally {
      await setSwitch('MAINTENANCE', false);
    }
    await user.patch('/me', { full_name: 'New Name' }).expect(200);
  }, 60_000);

  it('pauses onboarding and uploads separately', async () => {
    const { client: user } = await signedInUser(app, env, prisma, 'onboard');
    await setSwitch('ONBOARDING', true);
    try {
      const r = await user.post('/companies', companyInput()).expect(503);
      expect(r.body.error.message_key).toBe('platform.paused.ONBOARDING');
    } finally {
      await setSwitch('ONBOARDING', false);
    }
    const company = (await user.post('/companies', companyInput()).expect(201)).body.data;
    await setSwitch('UPLOADS', true);
    try {
      const r = await user
        .upload(
          `/companies/${company.id}/documents`,
          { type: 'OTHER' },
          { name: 'licence.pdf', content: Buffer.from('%PDF-1.4\n%%EOF') },
        )
        .expect(503);
      expect(r.body.error.message_key).toBe('platform.paused.UPLOADS');
    } finally {
      await setSwitch('UPLOADS', false);
    }
  }, 60_000);

  it('payout and refund submission pauses leave approved items waiting', async () => {
    const calls: string[] = [];
    const psp = {
      submitOperation: async (op: { kind: string }) => {
        calls.push(op.kind);
        return { providerRef: `test_${calls.length}` };
      },
    } as unknown as PspAdapter;
    await setSwitch('PAYOUT_SUBMISSION', true);
    await setSwitch('REFUND_SUBMISSION', true);
    try {
      const res = await submitApprovedSettlements(prisma, psp);
      expect(res).toMatchObject({ refunds: 0, payouts: 0, paused: true });
      expect(calls).toEqual([]);
    } finally {
      await setSwitch('PAYOUT_SUBMISSION', false);
      await setSwitch('REFUND_SUBMISSION', false);
    }
  }, 120_000);

  it('operational settings change within bounds, apply to new work and are audited', async () => {
    const list = (await sa.client.get('/admin/platform/settings').expect(200)).body.data as {
      key: string;
      value: number;
      default_value: number;
    }[];
    expect(list.map((x) => x.key)).toEqual([
      'SUPPORT_OPEN_TICKETS_DEFAULT',
      'SUPPORT_AUTO_CLOSE_DAYS',
      'QUOTE_PAYMENT_WINDOW_HOURS',
      'RESERVATION_MINUTES',
    ]);
    expect(list.find((x) => x.key === 'SUPPORT_OPEN_TICKETS_DEFAULT')).toMatchObject({
      value: 10,
      default_value: 10,
    });

    const admin = await loggedInAdmin(app, env, prisma, ['SUPER_ADMIN']);
    const change = async (key: string, value: number) =>
      admin.client.post(`/admin/platform/settings/${key}`, {
        value,
        reason: 'Pilot capacity review',
        totp_code: await code(admin.secret),
      });
    const tooBig = await change('SUPPORT_OPEN_TICKETS_DEFAULT', 101);
    expect(tooBig.status).toBe(422);
    expect(tooBig.body.error.field_errors.value).toBe('max');
    expect((await change('NOT_A_SETTING', 5)).status).toBe(404);
    expect((await change('SUPPORT_OPEN_TICKETS_DEFAULT', 10)).status).toBe(409);
    const ok = await change('SUPPORT_OPEN_TICKETS_DEFAULT', 4);
    expect(ok.status).toBe(200);
    expect(ok.body.data).toMatchObject({ value: 4, default_value: 10, changed_by: admin.email });

    const { client: user } = await signedInUser(app, env, prisma, 'settings');
    const company = (await user.post('/companies', companyInput()).expect(201)).body.data;
    const support = await loggedInAdmin(app, env, prisma, ['SUPPORT']);
    const limit = (
      await support.client.get(`/admin/companies/${company.id}/support-limit`).expect(200)
    ).body.data;
    expect(limit).toMatchObject({ limit: 4, default_limit: 4, exception: false });

    const audit = await prisma.auditEvent.findFirstOrThrow({
      where: { action: 'settings.changed', resourceId: 'SUPPORT_OPEN_TICKETS_DEFAULT' },
      orderBy: { seq: 'desc' },
    });
    expect(audit.redactedDiff).toMatchObject({ previous: 10, value: 4 });
    expect((await change('SUPPORT_OPEN_TICKETS_DEFAULT', 10)).status).toBe(200);
    await sa.client.get('/admin/platform/settings').expect(200);
    const finance = await loggedInAdmin(app, env, prisma, ['FINANCE']);
    await finance.client.get('/admin/platform/settings').expect(403);
  }, 120_000);
});
