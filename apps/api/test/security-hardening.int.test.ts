/**
 * Phase 9A security hardening (market readiness audit SEC-05, SEC-07, SEC-12, SEC-13) against
 * PostgreSQL, without Redis: per-account-and-IP sign-in limits with an owner alert, aggregated
 * invalid webhook cases, weak and personal password refusal, and the configurable client IP header.
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import {
  AUDIT_CHAIN_GENESIS,
  checkpointAuditLog,
  verifyAuditChain,
  writeAudit,
  type PrismaClient,
} from '@app/db';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, PASSWORD, makeApp, signedInUser, uniqueEmail } from './helpers';

let app: INestApplication;
let env: AppEnv;
let prisma: PrismaClient;

beforeAll(async () => {
  ({ app, env, prisma } = await makeApp({ RATE_LIMIT_SCALE: '1', REDIS_URL: '' }));
}, 60_000);
afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
});

const failedLogin = (c: Client, email: string, ip: string, i: number) =>
  c.post('/auth/login', { email, password: `Wrong-Password-${i}` }).set('X-Forwarded-For', ip);

describe('SEC-07 sign-in limits and owner alert', () => {
  it('locks out one source, not the owner elsewhere; emails the owner once', async () => {
    // A relaxed app creates the account so registration limits do not interfere.
    const relaxed = await makeApp({ REDIS_URL: '' });
    let email: string;
    try {
      ({ email } = await signedInUser(relaxed.app, relaxed.env, relaxed.prisma, 'lockout'));
    } finally {
      await relaxed.app.close();
      await relaxed.prisma.$disconnect();
    }
    const attacker = await new Client(app, env.WEB_ORIGIN).init();
    const statuses: number[] = [];
    for (let i = 0; i < 12; i++)
      statuses.push((await failedLogin(attacker, email, '203.0.113.66', i)).status);
    expect(statuses.slice(0, 10).every((s) => s === 401)).toBe(true);
    expect(statuses.slice(10)).toEqual([429, 429]);

    // The owner, from another address, can still sign in.
    const owner = await new Client(app, env.WEB_ORIGIN).init();
    await owner
      .post('/auth/login', { email, password: PASSWORD })
      .set('X-Forwarded-For', '198.51.100.20')
      .expect(200);

    const alerts = await prisma.outboxEvent.findMany({
      where: { eventType: 'email.login_failures', payload: { path: ['to'], equals: email } },
    });
    expect(alerts).toHaveLength(1);
    expect((alerts[0]!.payload as { vars: { attempts: string } }).vars.attempts).toBe('5');
  });

  it('does not email anyone for unknown addresses', async () => {
    const email = uniqueEmail('nobody');
    const c = await new Client(app, env.WEB_ORIGIN).init();
    for (let i = 0; i < 6; i++) await failedLogin(c, email, '203.0.113.67', i).expect(401);
    expect(
      await prisma.outboxEvent.count({
        where: { eventType: 'email.login_failures', payload: { path: ['to'], equals: email } },
      }),
    ).toBe(0);
  });
});

describe('SEC-13 weak passwords', () => {
  it('refuses common, patterned and personal passwords at registration', async () => {
    const c = await new Client(app, env.WEB_ORIGIN).init();
    const email = uniqueEmail('khalid.trader');
    for (const [pw, code] of [
      ['Password2026!', 'weak'],
      ['aaaaaaaaaaaaaa', 'weak'],
      ['KhalidTrader-1', 'personal'],
    ] as const) {
      const r = await c
        .post('/auth/register', {
          email,
          password: pw,
          full_name: 'Khalid Trader',
          locale: 'en',
          accept_policies: true,
        })
        .set('X-Forwarded-For', '203.0.113.90')
        .expect(422);
      expect(r.body.error.field_errors.password).toBe(code);
    }
  });
});

describe('SEC-12 invalid webhook signatures', () => {
  it('opens one case per source IP per hour and counts later attempts', async () => {
    const ip = `203.0.113.${100 + Math.floor(Math.random() * 100)}`;
    await prisma.reconciliationCase.updateMany({
      where: { kind: 'INVALID_SIGNATURE', state: 'OPEN', details: { path: ['ip'], equals: ip } },
      data: { state: 'RESOLVED', resolution: 'test reset' },
    });
    for (let i = 0; i < 4; i++)
      await request(app.getHttpServer())
        .post('/api/v1/payments/webhooks/sandbox')
        .set('content-type', 'application/json')
        .set('X-Forwarded-For', ip)
        .set('x-sandbox-signature', 't=1,v1=' + 'b'.repeat(64))
        .send(JSON.stringify({ id: `evt_forged_${i}` }))
        .expect(422);
    const cases = await prisma.reconciliationCase.findMany({
      where: { kind: 'INVALID_SIGNATURE', state: 'OPEN', details: { path: ['ip'], equals: ip } },
    });
    expect(cases).toHaveLength(1);
    expect((cases[0]!.details as { attempts: number }).attempts).toBe(4);
    // Every attempt is still kept as quarantined evidence.
    const events = await prisma.paymentEvent.count({
      where: { signatureValid: false, payload: { path: ['ip'], equals: ip } },
    });
    expect(events).toBe(4);
  });
});

describe('SEC-05 client IP header', () => {
  it('uses the configured platform header for audit records', async () => {
    const custom = await makeApp({ REDIS_URL: '', CLIENT_IP_HEADER: 'x-real-ip' });
    try {
      const email = uniqueEmail('ipcheck');
      const c = await new Client(custom.app, custom.env.WEB_ORIGIN).init();
      await c
        .post('/auth/login', { email, password: 'Wrong-Password-1' })
        .set('X-Real-IP', '192.0.2.44')
        .set('X-Forwarded-For', '10.9.9.9')
        .expect(401);
      const audit = await custom.prisma.auditEvent.findFirst({
        where: { action: 'auth.login_failed', ip: '192.0.2.44' },
        orderBy: { createdAt: 'desc' },
      });
      expect(audit).not.toBeNull();
    } finally {
      await custom.app.close();
      await custom.prisma.$disconnect();
    }
  });
});

describe('SEC-08 tamper-evident audit log', () => {
  it('checkpoints settled rows, verifies the chain and detects a changed row', async () => {
    // Production semantics: only rows older than the settle period are checkpointed.
    await checkpointAuditLog(prisma);
    const v = await verifyAuditChain(prisma);
    expect(v.broken_at).toBeNull();
    expect(v.ok).toBe(true);

    // A fresh row (outside any checkpoint): its range hash changes if the row is altered, even by
    // the database owner with the append-only trigger switched off, and returns when restored.
    await writeAudit(prisma, {
      actorType: 'system',
      action: 'test.audit_chain',
      resourceType: 'test',
      reason: 'original',
    });
    const row = await prisma.auditEvent.findFirstOrThrow({
      where: { action: 'test.audit_chain' },
      orderBy: { seq: 'desc' },
    });
    const rangeHash = async () =>
      (
        await prisma.$queryRaw<{ hash: string }[]>`
          SELECT audit_range_hash(${AUDIT_CHAIN_GENESIS}, ${row.seq - 1n}::bigint, ${row.seq}::bigint) AS hash`
      )[0]!.hash;
    const before = await rangeHash();
    expect(before).toMatch(/^[0-9a-f]{64}$/);
    await expect(
      prisma.auditEvent.update({ where: { id: row.id }, data: { reason: 'edited' } }),
    ).rejects.toThrow();
    await prisma.$executeRawUnsafe(
      'ALTER TABLE audit_events DISABLE TRIGGER audit_events_append_only',
    );
    try {
      await prisma.auditEvent.update({ where: { id: row.id }, data: { reason: 'edited' } });
      expect(await rangeHash()).not.toBe(before);
      await prisma.auditEvent.update({ where: { id: row.id }, data: { reason: 'original' } });
    } finally {
      await prisma.$executeRawUnsafe(
        'ALTER TABLE audit_events ENABLE TRIGGER audit_events_append_only',
      );
    }
    expect(await rangeHash()).toBe(before);
    // Checkpoints themselves are append-only.
    const cp = await prisma.auditCheckpoint.findFirst();
    if (cp)
      await expect(
        prisma.auditCheckpoint.update({ where: { id: cp.id }, data: { hash: '0'.repeat(64) } }),
      ).rejects.toThrow();
  });
});
