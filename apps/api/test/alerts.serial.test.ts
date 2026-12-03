/**
 * Phase 9G (P9-16) operational alerts against PostgreSQL. The checks look at the whole platform
 * and auto-resolve anything they no longer find, so this file runs on its own after the parallel
 * suite and removes the conditions it creates.
 */
import type { INestApplication } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import { evaluateHealth, type PrismaClient } from '@app/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, loggedInAdmin, makeApp, signedInUser } from './helpers';

let app: INestApplication;
let env: AppEnv;
let prisma: PrismaClient;
type Admin = Awaited<ReturnType<typeof loggedInAdmin>>;
let support: Admin;
let compliance: Admin;
const FAKE_TASK = 'test.alerts_fake_task';

type Alert = { id: string; key: string; state: string; severity: string; occurrences: number };
const live = async (c: Client) => (await c.get('/admin/alerts').expect(200)).body.data as Alert[];
const run = (a: Admin) => a.client.post('/admin/alerts/run').expect(200);

beforeAll(async () => {
  ({ app, env, prisma } = await makeApp({ REDIS_URL: '' }));
  // Older undeliverable emails from other suites must not count as "the last 24 hours".
  await prisma.outboxEvent.updateMany({
    where: { state: 'DEAD' },
    data: { createdAt: new Date(Date.now() - 3 * 86_400_000) },
  });
  await prisma.backgroundTask.deleteMany({ where: { name: FAKE_TASK } });
  support = await loggedInAdmin(app, env, prisma, ['SUPPORT']);
  compliance = await loggedInAdmin(app, env, prisma, ['COMPLIANCE']);
}, 60_000);
afterAll(async () => {
  await prisma?.backgroundTask.deleteMany({ where: { name: FAKE_TASK } });
  await app?.close();
  await prisma?.$disconnect();
});

describe('Phase 9G operational alerts', () => {
  it('opens one alert per condition, refreshes it, and resolves it when the condition clears', async () => {
    const dead = await prisma.outboxEvent.create({
      data: { eventType: 'email.test', payload: {}, state: 'DEAD', attempts: 5 },
    });
    await run(support);
    let alert = (await live(support.client)).find((a) => a.key === 'email.dead')!;
    expect(alert).toMatchObject({ state: 'OPEN', severity: 'MEDIUM', occurrences: 1 });
    await run(support);
    const again = (await live(support.client)).filter((a) => a.key === 'email.dead');
    expect(again).toHaveLength(1);
    expect(again[0]!.occurrences).toBe(2);

    // Compliance can read but not act; company users cannot reach admin routes.
    await compliance.client.get('/admin/alerts/summary').expect(200);
    await compliance.client.post(`/admin/alerts/${alert.id}/acknowledge`).expect(403);
    await compliance.client.post('/admin/alerts/run').expect(403);
    const u = await signedInUser(app, env, prisma, 'alerts');
    await u.client.get('/admin/alerts').expect((r) => expect([401, 403, 404]).toContain(r.status));

    alert = (await support.client.post(`/admin/alerts/${alert.id}/acknowledge`).expect(200)).body
      .data;
    expect(alert.state).toBe('ACKNOWLEDGED');
    await support.client.post(`/admin/alerts/${alert.id}/acknowledge`).expect(409);
    expect(
      await prisma.auditEvent.count({
        where: { action: 'alert.acknowledged', resourceId: alert.id },
      }),
    ).toBe(1);

    // The condition clears: the alert resolves itself.
    await prisma.outboxEvent.update({ where: { id: dead.id }, data: { state: 'DONE' } });
    await run(support);
    const row = await prisma.opsAlert.findUniqueOrThrow({ where: { id: alert.id } });
    expect(row).toMatchObject({ state: 'RESOLVED', autoResolved: true });
  });

  it('staff resolve with a note; a condition that persists opens a new alert', async () => {
    await prisma.backgroundTask.create({
      data: {
        name: FAKE_TASK,
        everySeconds: 3600,
        nextRunAt: new Date(Date.now() + 3_600_000),
        consecutiveFailures: 4,
        lastStatus: 'failed',
      },
    });
    await run(support);
    const a = (await live(support.client)).find((x) => x.key === `task.failing:${FAKE_TASK}`)!;
    expect(a).toMatchObject({ severity: 'HIGH', state: 'OPEN' });
    const summary = (await support.client.get('/admin/alerts/summary').expect(200)).body.data;
    expect(summary.high).toBeGreaterThanOrEqual(1);

    await support.client.post(`/admin/alerts/${a.id}/resolve`, { note: 'ok' }).expect(422);
    const done = (
      await support.client
        .post(`/admin/alerts/${a.id}/resolve`, { note: 'Restarted the worker; watching it.' })
        .expect(200)
    ).body.data;
    expect(done).toMatchObject({ state: 'RESOLVED', auto_resolved: false });
    expect(done.resolved_by).toBe(support.email);
    await support.client
      .post(`/admin/alerts/${a.id}/resolve`, { note: 'Again please' })
      .expect(409);
    const resolvedList = (await support.client.get('/admin/alerts?state=RESOLVED').expect(200)).body
      .data as Alert[];
    expect(resolvedList.some((x) => x.id === a.id)).toBe(true);

    await run(support);
    const reopened = (await live(support.client)).find(
      (x) => x.key === `task.failing:${FAKE_TASK}`,
    )!;
    expect(reopened.id).not.toBe(a.id);

    await prisma.backgroundTask.delete({ where: { name: FAKE_TASK } });
    await run(support);
    expect((await live(support.client)).some((x) => x.key === `task.failing:${FAKE_TASK}`)).toBe(
      false,
    );
    await support.client.post('/admin/alerts/not-a-uuid/acknowledge').expect(404);
  });

  it('flags database capacity, failed sign-ins and an unbalanced ledger', async () => {
    const tiny = await evaluateHealth(prisma, { databaseCapacityBytes: 1, authFailuresPerHour: 0 });
    expect(tiny.find((f) => f.key === 'database.capacity')).toMatchObject({
      severity: 'CRITICAL',
    });
    const roomy = await evaluateHealth(prisma, { databaseCapacityBytes: 1e15 });
    expect(roomy.some((f) => f.key === 'database.capacity')).toBe(false);

    const anon = await new Client(app, env.WEB_ORIGIN).init();
    await anon
      .post('/auth/login', { email: 'nobody@example.test', password: 'Wrong-password-123' })
      .expect((r) => expect(r.status).toBeGreaterThanOrEqual(400));
    const auth = await evaluateHealth(prisma, { authFailuresPerHour: 1 });
    expect(auth.find((f) => f.key === 'auth.failures')).toBeTruthy();

    expect((await evaluateHealth(prisma)).some((f) => f.key === 'ledger.unbalanced')).toBe(false);
  });
});
