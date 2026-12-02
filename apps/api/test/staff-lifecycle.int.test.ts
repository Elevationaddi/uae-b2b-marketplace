/**
 * Phase 9B staff lifecycle integration tests against PostgreSQL: invitation, password set-up and
 * forced TOTP enrolment; suspension and reactivation with session revocation and last-super-admin
 * protection; dual-controlled authenticator reset; recovery-code regeneration; permissions.
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import type { PrismaClient } from '@app/db';
import { authenticator } from 'otplib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, createAdmin, loggedInAdmin, makeApp, uniqueEmail } from './helpers';

let app: INestApplication;
let env: AppEnv;
let prisma: PrismaClient;

/**
 * TOTP codes are single-use (replay-blocked by value) and valid for the previous, current and next
 * step. Sign-in used a current-step code, so the first call marks the current and previous steps as
 * used; when no unused code is left the helper waits for the next step.
 */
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
async function superAdmin(): Promise<Admin> {
  return loggedInAdmin(app, env, prisma, ['SUPER_ADMIN']);
}

beforeAll(async () => {
  ({ app, env, prisma } = await makeApp({ REDIS_URL: '' }));
}, 60_000);
afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

async function inviteeToken(email: string) {
  const ev = await prisma.outboxEvent.findFirstOrThrow({
    where: { eventType: 'email.admin_invitation', payload: { path: ['to'], equals: email } },
    orderBy: { createdAt: 'desc' },
  });
  const url = (ev.payload as { vars: { accept_url: string } }).vars.accept_url;
  return url.split('#token=')[1]!;
}

describe('Phase 9B staff invitations', () => {
  it('invites with a fresh TOTP code; the invitee sets a password and must enrol TOTP', async () => {
    const sa = await superAdmin();
    const email = uniqueEmail('newstaff');
    const body = {
      email,
      full_name: 'Noura Finance',
      roles: ['FINANCE'],
      reason: 'New finance analyst',
    };
    const bad = await sa.client
      .post('/admin/staff/invitations', { ...body, totp_code: '000000' })
      .expect(422);
    expect(bad.body.error.field_errors.totp_code).toBe('invalid');
    const item = (
      await sa.client
        .post('/admin/staff/invitations', { ...body, totp_code: await code(sa.secret) })
        .expect(201)
    ).body.data;
    expect(item).toMatchObject({ email, roles: ['FINANCE'], invitation_pending: true });

    // The invitee cannot sign in before setting a password.
    const c = await new Client(app, env.ADMIN_ORIGIN).init();
    await c.post('/admin/auth/login', { email, password: 'Whatever-Long-77' }).expect(401);
    const token = await inviteeToken(email);
    const weak = await c
      .post('/admin/auth/invitations/accept', { token, password: 'NouraFinance1' })
      .expect(422);
    expect(weak.body.error.field_errors.password).toBe('personal');
    await c
      .post('/admin/auth/invitations/accept', { token, password: 'Copper-kettle-sings-42' })
      .expect(200);
    await c
      .post('/admin/auth/invitations/accept', { token, password: 'Copper-kettle-sings-42' })
      .expect(422);
    const login = await c
      .post('/admin/auth/login', { email, password: 'Copper-kettle-sings-42' })
      .expect(200);
    expect(login.body.data.mfa).toBe('ENROLL_REQUIRED');
    await c.refreshCsrf();
    // Nothing but enrolment is reachable yet.
    await c.get('/admin/orders').expect(401);

    const list = (await sa.client.get('/admin/staff').expect(200)).body.data as {
      email: string;
      invitation_pending: boolean;
    }[];
    expect(list.find((s) => s.email === email)?.invitation_pending).toBe(false);
    expect(
      await prisma.auditEvent.count({
        where: {
          action: { in: ['staff.invited', 'staff.invitation_accepted'] },
          resourceId: item.id,
        },
      }),
    ).toBe(2);
  }, 60_000);

  it('refuses company emails and non-super-admins', async () => {
    const sa = await superAdmin();
    const finance = await loggedInAdmin(app, env, prisma, ['FINANCE']);
    await finance.client
      .post('/admin/staff/invitations', {
        email: uniqueEmail('x'),
        full_name: 'X Person',
        roles: ['SUPPORT'],
        reason: 'Trying it',
        totp_code: await code(finance.secret),
      })
      .expect(403);
    const existing = await createAdmin(prisma, env, ['SUPPORT']);
    const dup = await sa.client
      .post('/admin/staff/invitations', {
        email: existing.email,
        full_name: 'Existing Person',
        roles: ['SUPPORT'],
        reason: 'Duplicate',
        totp_code: await code(sa.secret),
      })
      .expect(409);
    expect(dup.body.error.message_key).toBe('staff.email_in_use');
  }, 60_000);
});

describe('Phase 9B suspension', () => {
  it('suspends with session revocation, refuses self and reactivates', async () => {
    const sa = await superAdmin();
    const target = await loggedInAdmin(app, env, prisma, ['SUPPORT']);
    await target.client.get('/admin/support').expect(200);

    const self = await sa.client
      .post(`/admin/staff/${sa.id}/suspend`, { reason: 'Myself', totp_code: '123456' })
      .expect(409);
    expect(self.body.error.message_key).toBe('staff.not_self');
    const s = (
      await sa.client
        .post(`/admin/staff/${target.id}/suspend`, {
          reason: 'Left the company',
          totp_code: await code(sa.secret),
        })
        .expect(200)
    ).body.data;
    expect(s.status).toBe('DISABLED');
    await target.client.get('/admin/support').expect(401);
    const relog = await new Client(app, env.ADMIN_ORIGIN).init();
    await relog
      .post('/admin/auth/login', { email: target.email, password: 'DevOnly-Passw0rd!' })
      .expect(401);

    const r = (
      await sa.client
        .post(`/admin/staff/${target.id}/reactivate`, {
          reason: 'Rehired',
          totp_code: await code(sa.secret),
        })
        .expect(200)
    ).body.data;
    expect(r.status).toBe('ACTIVE');
  }, 60_000);
});

describe('Phase 9B authenticator reset (dual control)', () => {
  it('needs a second super-admin with a fresh code; the target must enrol again', async () => {
    const a = await superAdmin();
    const b = await superAdmin();
    const target = await loggedInAdmin(app, env, prisma, ['COMPLIANCE']);
    await prisma.mfaRecoveryCode.create({
      data: { userId: target.id, codeHash: 'x'.repeat(64) },
    });

    await target.client
      .post(`/admin/staff/${a.id}/mfa-reset`, { reason: 'Not allowed' })
      .expect(403);
    const r = (
      await a.client
        .post(`/admin/staff/${target.id}/mfa-reset`, {
          reason: 'Phone lost, identity checked by call',
        })
        .expect(201)
    ).body.data;
    expect(r).toMatchObject({ state: 'PENDING', requested_by_me: true });
    const dup = await a.client
      .post(`/admin/staff/${target.id}/mfa-reset`, { reason: 'Second request' })
      .expect(409);
    expect(dup.body.error.message_key).toBe('staff.mfa_reset_pending');

    // The requester cannot approve their own request.
    const own = await a.client
      .post(`/admin/staff/mfa-resets/${r.id}/approve`, {
        reason: 'Approve',
        totp_code: await code(a.secret),
      })
      .expect(403);
    expect(own.body.error.message_key).toBe('staff.mfa_reset_second_admin');
    await b.client
      .post(`/admin/staff/mfa-resets/${r.id}/approve`, { reason: 'Approve', totp_code: '000000' })
      .expect(422);
    const done = (
      await b.client
        .post(`/admin/staff/mfa-resets/${r.id}/approve`, {
          reason: 'Verified by video call',
          totp_code: await code(b.secret),
        })
        .expect(200)
    ).body.data;
    expect(done.state).toBe('APPROVED');

    const u = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(u.mfaEnabled).toBe(false);
    expect(u.mfaSecretEnc).toBeNull();
    expect(await prisma.mfaRecoveryCode.count({ where: { userId: target.id } })).toBe(0);
    await target.client.get('/admin/verification').expect(401);
    // Password still required; then enrolment, nothing else.
    const c = await new Client(app, env.ADMIN_ORIGIN).init();
    await c
      .post('/admin/auth/login', { email: target.email, password: 'Wrong-Password-9' })
      .expect(401);
    const login = await c
      .post('/admin/auth/login', { email: target.email, password: 'DevOnly-Passw0rd!' })
      .expect(200);
    expect(login.body.data.mfa).toBe('ENROLL_REQUIRED');
    expect(
      await prisma.outboxEvent.count({
        where: {
          eventType: 'email.admin_mfa_reset',
          payload: { path: ['to'], equals: target.email },
        },
      }),
    ).toBe(1);
    await b.client
      .post(`/admin/staff/mfa-resets/${r.id}/approve`, {
        reason: 'Again',
        totp_code: await code(b.secret),
      })
      .expect(409);
  }, 60_000);

  it('can be rejected; an expired request cannot be approved', async () => {
    const a = await superAdmin();
    const b = await superAdmin();
    const t1 = await createAdmin(prisma, env, ['SUPPORT']);
    const r1 = (
      await a.client.post(`/admin/staff/${t1.id}/mfa-reset`, { reason: 'Lost phone' }).expect(201)
    ).body.data;
    const rej = (
      await b.client
        .post(`/admin/staff/mfa-resets/${r1.id}/reject`, { reason: 'Could not verify identity' })
        .expect(200)
    ).body.data;
    expect(rej.state).toBe('REJECTED');
    expect((await prisma.user.findUniqueOrThrow({ where: { id: t1.id } })).mfaEnabled).toBe(true);

    const t2 = await createAdmin(prisma, env, ['SUPPORT']);
    const r2 = (
      await a.client.post(`/admin/staff/${t2.id}/mfa-reset`, { reason: 'Lost phone' }).expect(201)
    ).body.data;
    await prisma.adminMfaReset.update({
      where: { id: r2.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const exp = await b.client
      .post(`/admin/staff/mfa-resets/${r2.id}/approve`, {
        reason: 'Too late now',
        totp_code: await code(b.secret),
      })
      .expect(409);
    expect(exp.body.error.message_key).toBe('staff.mfa_reset_expired');
    const list = (await b.client.get('/admin/staff/mfa-resets?state=EXPIRED').expect(200)).body
      .data as { id: string }[];
    expect(list.some((x) => x.id === r2.id)).toBe(true);
  }, 60_000);
});

describe('Phase 9B recovery codes', () => {
  it('regenerates own recovery codes with a current TOTP code only', async () => {
    const admin = await loggedInAdmin(app, env, prisma, ['FINANCE']);
    await admin.client.post('/admin/auth/mfa/recovery-codes', { code: '000000' }).expect(422);
    const res = (
      await admin.client
        .post('/admin/auth/mfa/recovery-codes', { code: await code(admin.secret) })
        .expect(200)
    ).body.data;
    expect(res.recovery_codes).toHaveLength(10);
    expect(await prisma.mfaRecoveryCode.count({ where: { userId: admin.id, usedAt: null } })).toBe(
      10,
    );
    expect(
      await prisma.auditEvent.count({
        where: { action: 'admin.mfa_recovery_codes_regenerated', actorId: admin.id },
      }),
    ).toBe(1);
  }, 60_000);
});
