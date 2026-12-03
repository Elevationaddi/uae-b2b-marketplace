import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import type { PrismaClient } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  PASSWORD,
  companyInput,
  emailedToken,
  loggedInAdmin,
  makeApp,
  signInAgain,
  signedInUser,
  uniqueEmail,
} from './helpers';

/**
 * Phase 9K (founder decision Q8): company-user two-step sign-in. Mandatory for owners and finance
 * roles, optional for other members, enforced by the server on every request.
 */
let app: INestApplication;
let env: AppEnv;
let prisma: PrismaClient;

beforeAll(async () => {
  ({ app, env, prisma } = await makeApp());
});
afterAll(async () => {
  await prisma?.$disconnect();
  await app?.close();
});

async function mfaEmails(to: string): Promise<string[]> {
  const rows = await prisma.outboxEvent.findMany({
    where: { eventType: 'email.mfa_changed' },
    orderBy: { createdAt: 'asc' },
    take: 500,
  });
  return rows
    .map((r) => r.payload as { to?: string; vars?: { change?: string } })
    .filter((p) => p.to === to)
    .map((p) => p.vars?.change ?? '');
}

/** Invites `email` with `role`, registers and signs them in without two-step sign-in, accepts. */
async function inviteAndAccept(owner: Client, workspaceId: string, role: string) {
  const email = uniqueEmail(role.toLowerCase());
  await owner.post(`/workspaces/${workspaceId}/invitations`, { email, role }).expect(201);
  const token = await emailedToken(prisma, email, 'invitation');
  const invitee = await new Client(app, env.WEB_ORIGIN).init();
  await invitee
    .post('/auth/register', { email, password: PASSWORD, full_name: role, accept_policies: true })
    .expect(202);
  await invitee
    .post('/auth/verify-email', { token: await emailedToken(prisma, email, 'verify_email') })
    .expect(200);
  await invitee.post('/auth/login', { email, password: PASSWORD }).expect(200);
  await invitee.refreshCsrf();
  const accepted = await invitee.post('/invitations/accept', { token }).expect(200);
  return { invitee, email, membershipId: accepted.body.data.membership_id as string };
}

async function ownerWithCompany(kinds: ('BUYER' | 'SELLER')[] = ['SELLER']) {
  const { client, email } = await signedInUser(app, env, prisma, 'mfa-owner');
  const company = (await client.post('/companies', companyInput(kinds)).expect(201)).body.data as {
    id: string;
    workspaces: { id: string; kind: string }[];
  };
  return { owner: client, email, company, ws: company.workspaces[0]!.id };
}

describe('mandatory two-step sign-in for owners', () => {
  it('a new owner without it is held at enrolment on every company endpoint, then works after enrolling', async () => {
    const { client, email } = await signedInUser(app, env, prisma, 'no-mfa', { mfa: false });
    const company = (await client.post('/companies', companyInput(['BUYER'])).expect(201)).body
      .data;
    const ws = company.workspaces[0].id;
    for (const path of [
      `/companies/${company.id}`,
      `/workspaces/${ws}/members`,
      '/notifications/unread',
      '/me/sessions',
    ]) {
      const res = await client.get(path).expect(403);
      expect(res.body.error.message_key).toBe('auth.mfa_enrolment_required');
    }
    const me = (await client.get('/me').expect(200)).body.data;
    expect(me.mfa).toEqual({ enabled: false, required: true, verified: false });
    expect(me.workspaces).toEqual([]);
    expect(me.can_create_company).toBe(false);

    const codes = await client.enableMfa();
    expect(codes).toHaveLength(10);
    await client.get(`/companies/${company.id}`).expect(200);
    const after = (await client.get('/me').expect(200)).body.data;
    expect(after.mfa).toEqual({ enabled: true, required: true, verified: true });
    expect(after.workspaces).toHaveLength(1);
    expect(await mfaEmails(email)).toContain('enabled');

    // The secret is stored encrypted, never in clear.
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(user.mfaSecretEnc).toBeTruthy();
    expect(user.mfaSecretEnc).not.toContain(client.mfaSecret!);
    const status = (await client.get('/me/mfa').expect(200)).body.data;
    expect(status).toMatchObject({ enabled: true, required: true, verified: true });
    expect(JSON.stringify(status)).not.toContain(client.mfaSecret!);
  });

  it('a password-only sign-in sees nothing until the code; wrong and replayed codes are refused', async () => {
    const { owner, email, company } = await ownerWithCompany();
    const second = await new Client(app, env.WEB_ORIGIN).init();
    const login = await second.post('/auth/login', { email, password: PASSWORD }).expect(200);
    expect(login.body.data.workspaces).toEqual([]);
    expect(login.body.data.mfa).toEqual({ enabled: true, required: true, verified: false });
    await second.refreshCsrf();
    const blocked = await second.get(`/companies/${company.id}`).expect(403);
    expect(blocked.body.error.message_key).toBe('auth.mfa_required');
    await second
      .post(`/workspaces/${company.workspaces[0]!.id}/invitations`, {
        email: uniqueEmail('x'),
        role: 'SALES',
      })
      .expect(403);

    const wrong = await second.post('/auth/mfa/verify', { code: '000000' }).expect(422);
    expect(wrong.body.error.message_key).toBe('auth.mfa_code_invalid');
    // The code that passes here is refused for any other session (replay block).
    const code = second.totp(owner.mfaSecret);
    await second.post('/auth/mfa/verify', { code }).expect(200);
    await second.refreshCsrf();
    const third = await new Client(app, env.WEB_ORIGIN).init();
    await third.post('/auth/login', { email, password: PASSWORD }).expect(200);
    await third.refreshCsrf();
    const replay = await third.post('/auth/mfa/verify', { code }).expect(422);
    expect(replay.body.error.message_key).toBe('auth.mfa_code_invalid');

    await second.get(`/companies/${company.id}`).expect(200);
    // Enrolment signed out sessions that existed before it; the first client is still valid.
    await owner.get(`/companies/${company.id}`).expect(200);
  });

  it('a recovery code signs in once, sends a notice, and the owner cannot turn two-step sign-in off', async () => {
    const { owner, email, company } = await ownerWithCompany(['BUYER']);
    const codes = await owner.post('/me/mfa/recovery-codes', { code: owner.totp() }).expect(200);
    const recovery = codes.body.data.recovery_codes[0] as string;
    expect(await mfaEmails(email)).toContain('recovery_codes');

    const a = await new Client(app, env.WEB_ORIGIN).init();
    await a.post('/auth/login', { email, password: PASSWORD }).expect(200);
    await a.refreshCsrf();
    await a.post('/auth/mfa/verify', { recovery_code: recovery }).expect(200);
    await a.refreshCsrf();
    await a.get(`/companies/${company.id}`).expect(200);
    expect(await mfaEmails(email)).toContain('recovery_code_used');

    const b = await new Client(app, env.WEB_ORIGIN).init();
    await b.post('/auth/login', { email, password: PASSWORD }).expect(200);
    await b.refreshCsrf();
    await b.post('/auth/mfa/verify', { recovery_code: recovery }).expect(422);
    expect((await owner.get('/me/mfa').expect(200)).body.data.recovery_codes_remaining).toBe(9);

    const off = await owner.post('/me/mfa/disable', { code: owner.totp() }).expect(403);
    expect(off.body.error.message_key).toBe('auth.mfa_required_for_role');
  });

  it('a password reset does not skip the second step', async () => {
    const { owner, email, company } = await ownerWithCompany(['BUYER']);
    const anon = await new Client(app, env.WEB_ORIGIN).init();
    await anon.post('/auth/password-reset/request', { email }).expect(202);
    const token = await emailedToken(prisma, email, 'password_reset');
    const newPassword = 'Fresh-Password-Value-77';
    await anon
      .post('/auth/password-reset/confirm', { token, new_password: newPassword })
      .expect(200);
    // The reset signed out every session, including the owner's.
    await owner.get(`/companies/${company.id}`).expect(401);
    const c = await new Client(app, env.WEB_ORIGIN).init();
    await c.post('/auth/login', { email, password: newPassword }).expect(200);
    await c.refreshCsrf();
    expect((await c.get(`/companies/${company.id}`).expect(403)).body.error.message_key).toBe(
      'auth.mfa_required',
    );
    await c.verifyMfa(owner.mfaSecret);
    await c.get(`/companies/${company.id}`).expect(200);
  });
});

describe('roles, workspaces and optional members', () => {
  it('changing a member to FINANCE makes it mandatory at once; no endpoint or workspace skips it', async () => {
    const { owner, ws, company } = await ownerWithCompany(['SELLER']);
    const { invitee, membershipId } = await inviteAndAccept(owner, ws, 'SALES');
    // Optional for SALES: works without it.
    await invitee.get(`/workspaces/${ws}/members`).expect(200);
    expect((await invitee.get('/me').expect(200)).body.data.mfa.required).toBe(false);

    await owner.patch(`/memberships/${membershipId}`, { role: 'FINANCE' }).expect(200);
    for (const path of [
      `/workspaces/${ws}/members`,
      `/companies/${company.id}`,
      '/notifications',
    ]) {
      const res = await invitee.get(path).expect(403);
      expect(res.body.error.message_key).toBe('auth.mfa_enrolment_required');
    }
    // Its own buyer company (a different workspace) is blocked too: the rule is per person.
    await invitee.post('/companies', companyInput(['BUYER'])).expect(403);
    await invitee.enableMfa();
    await invitee.get(`/workspaces/${ws}/members`).expect(200);

    // Moving back to SALES does not let them drop it silently while signed in... it becomes optional.
    await owner.patch(`/memberships/${membershipId}`, { role: 'SALES' }).expect(200);
    expect((await invitee.get('/me/mfa').expect(200)).body.data).toMatchObject({
      enabled: true,
      required: false,
    });
    await invitee.post('/me/mfa/disable', { code: invitee.totp() }).expect(200);
    expect((await invitee.get('/me/mfa').expect(200)).body.data.enabled).toBe(false);
  });

  it('an optional member who turned it on must pass it at every sign-in', async () => {
    const { owner, ws } = await ownerWithCompany(['BUYER']);
    const { invitee, email } = await inviteAndAccept(owner, ws, 'PROCUREMENT');
    await invitee.enableMfa();
    const again = await new Client(app, env.WEB_ORIGIN).init();
    await again.post('/auth/login', { email, password: PASSWORD }).expect(200);
    await again.refreshCsrf();
    expect((await again.get(`/workspaces/${ws}/members`).expect(403)).body.error.message_key).toBe(
      'auth.mfa_required',
    );
    await again.verifyMfa(invitee.mfaSecret);
    await again.get(`/workspaces/${ws}/members`).expect(200);
  });
});

describe('step-up for sensitive actions', () => {
  it('team changes need a code from the last 10 minutes', async () => {
    const { owner, ws } = await ownerWithCompany(['BUYER']);
    await prisma.session.updateMany({
      where: { user: { email: { contains: 'mfa-owner' } }, mfaReauthAt: { not: null } },
      data: { mfaReauthAt: new Date(Date.now() - 11 * 60_000) },
    });
    const res = await owner
      .post(`/workspaces/${ws}/invitations`, { email: uniqueEmail('late'), role: 'VIEWER' })
      .expect(403);
    expect(res.body.error.message_key).toBe('auth.reauth_required');
    await owner.post('/me/mfa/reauth', { code: '000000' }).expect(422);
    await owner.reauth();
    await owner
      .post(`/workspaces/${ws}/invitations`, { email: uniqueEmail('late'), role: 'VIEWER' })
      .expect(201);
  });

  it('a member without two-step sign-in cannot perform a sensitive action even with the capability', async () => {
    // Data exports are owner-only, so this checks the step-up rule on the guard path directly:
    // a SALES user (optional) attempting a supplier cancellation must turn it on first.
    const { owner, ws } = await ownerWithCompany(['SELLER']);
    const { invitee } = await inviteAndAccept(owner, ws, 'SALES');
    const res = await invitee
      .post(`/seller/workspaces/${ws}/orders/00000000-0000-4000-8000-000000000000/cancel`, {
        reason: 'Out of stock for this order',
      })
      .expect(403);
    expect(res.body.error.message_key).toBe('auth.mfa_enrolment_required');
  });
});

describe('recovery when the authenticator is lost', () => {
  it('an owner resets a non-owner member; members are signed out; owners and other companies cannot be reset this way', async () => {
    const { owner, ws } = await ownerWithCompany(['SELLER']);
    const { invitee, email, membershipId } = await inviteAndAccept(owner, ws, 'WAREHOUSE');
    await invitee.enableMfa();
    await owner
      .post(`/memberships/${membershipId}/mfa-reset`, { reason: 'Lost phone, confirmed by call' })
      .expect(200);
    await invitee.get(`/workspaces/${ws}/members`).expect(401);
    const u = await prisma.user.findUniqueOrThrow({ where: { email } });
    expect(u.mfaEnabled).toBe(false);
    expect(u.mfaSecretEnc).toBeNull();
    expect(await prisma.mfaRecoveryCode.count({ where: { userId: u.id } })).toBe(0);
    expect(await mfaEmails(email)).toContain('reset_by_owner');

    // Another company's owner gets 404 (no cross-tenant reset).
    const { owner: stranger } = await ownerWithCompany(['SELLER']);
    await stranger
      .post(`/memberships/${membershipId}/mfa-reset`, { reason: 'Not my company at all' })
      .expect(404);
    // The owner's own membership: not self.
    const members = (await owner.get(`/workspaces/${ws}/members`).expect(200)).body.data as {
      membership_id: string;
      is_self: boolean;
      mfa_enabled: boolean;
    }[];
    const self = members.find((m) => m.is_self)!;
    expect(self.mfa_enabled).toBe(true);
    await owner
      .post(`/memberships/${self.membership_id}/mfa-reset`, { reason: 'Trying to reset myself' })
      .expect(409);
    // A non-owner cannot use it.
    const { invitee: sales } = await inviteAndAccept(owner, ws, 'SALES');
    await sales.enableMfa();
    await sales
      .post(`/memberships/${self.membership_id}/mfa-reset`, { reason: 'Sales trying to reset' })
      .expect(404);
  });

  it('platform staff reset an owner only with two different people and the approver’s own code', async () => {
    const { owner, email } = await ownerWithCompany(['BUYER']);
    const target = await prisma.user.findUniqueOrThrow({ where: { email } });
    const support = await loggedInAdmin(app, env, prisma, ['SUPPORT']);
    const compliance = await loggedInAdmin(app, env, prisma, ['COMPLIANCE']);
    const superAdmin = await loggedInAdmin(app, env, prisma, ['SUPER_ADMIN']);

    await support.client
      .post(`/admin/users/${target.id}/mfa-reset`, { reason: 'Lost phone', verification_note: 'x' })
      .expect(422);
    const req = await support.client
      .post(`/admin/users/${target.id}/mfa-reset`, {
        reason: 'Lost phone and codes',
        verification_note: 'Called the company number on file; licence matches.',
      })
      .expect(200);
    const id = req.body.data.id as string;
    expect(req.body.data.state).toBe('PENDING');
    // A second open request is refused; SUPPORT cannot approve.
    await compliance.client
      .post(`/admin/users/${target.id}/mfa-reset`, {
        reason: 'Duplicate request',
        verification_note: 'Second request for the same person',
      })
      .expect(409);
    await support.client
      .post(`/admin/user-mfa-resets/${id}/decide`, {
        approve: true,
        reason: 'Self approval',
        totp_code: support.client.totp(support.secret),
      })
      .expect(403);
    // Approval needs the approver's code.
    await superAdmin.client
      .post(`/admin/user-mfa-resets/${id}/decide`, { approve: true, reason: 'Checked' })
      .expect(422);
    await superAdmin.client
      .post(`/admin/user-mfa-resets/${id}/decide`, {
        approve: true,
        reason: 'Identity check recorded by support',
        totp_code: superAdmin.client.totp(superAdmin.secret),
      })
      .expect(200);
    const after = await prisma.user.findUniqueOrThrow({ where: { id: target.id } });
    expect(after.mfaEnabled).toBe(false);
    expect(await mfaEmails(email)).toContain('reset_by_platform');
    // The owner was signed out and must enrol again at the next sign-in.
    await owner.get('/me').expect(401);
    const back = await signInAgain(app, env, email, null);
    expect((await back.get('/me').expect(200)).body.data.mfa).toEqual({
      enabled: false,
      required: true,
      verified: false,
    });
    // Company resets do not show in the staff reset list and vice versa.
    const staffList = (await superAdmin.client.get('/admin/staff/mfa-resets').expect(200)).body
      .data as { id: string }[];
    expect(staffList.find((r) => r.id === id)).toBeUndefined();
    const list = (await compliance.client.get('/admin/user-mfa-resets').expect(200)).body.data as {
      id: string;
      state: string;
    }[];
    expect(list.find((r) => r.id === id)?.state).toBe('APPROVED');
  });

  it('the requester cannot approve their own request, and staff targets are not reachable here', async () => {
    const { email } = await ownerWithCompany(['BUYER']);
    const target = await prisma.user.findUniqueOrThrow({ where: { email } });
    const compliance = await loggedInAdmin(app, env, prisma, ['COMPLIANCE']);
    const req = await compliance.client
      .post(`/admin/users/${target.id}/mfa-reset`, {
        reason: 'Lost phone and codes',
        verification_note: 'Video call with licence and Emirates ID check.',
      })
      .expect(200);
    const res = await compliance.client
      .post(`/admin/user-mfa-resets/${req.body.data.id}/decide`, {
        approve: true,
        reason: 'Own request',
        totp_code: compliance.client.totp(compliance.secret),
      })
      .expect(403);
    expect(res.body.error.message_key).toBe('staff.mfa_reset_second_admin');
    await compliance.client
      .post(`/admin/users/${compliance.id}/mfa-reset`, {
        reason: 'Staff target',
        verification_note: 'Staff use the staff reset instead',
      })
      .expect(404);
  });
});
