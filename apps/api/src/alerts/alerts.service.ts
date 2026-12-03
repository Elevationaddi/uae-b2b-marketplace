import { Inject, Injectable } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import type { AlertItem, AlertSummary, alertListQuery, alertResolveRequest } from '@app/contracts';
import { runHealthChecks, writeAudit, type OpsAlert, type PrismaClient, type User } from '@app/db';
import type { z } from 'zod';
import { assertUuid, decodeOffset, encodeOffset } from '../catalog/access';
import { ApiError } from '../common/api-error';
import type { RequestMeta } from '../common/request-context';
import { APP_ENV, PRISMA } from '../infra/tokens';

const PAGE = 50;
const RUNBOOK = 'docs/operations/incident-response.md';

type Row = OpsAlert & {
  acknowledgedBy: { email: string } | null;
  resolvedBy: { email: string } | null;
};

/** Phase 9G (P9-16): operational alerts for staff, raised by the health checks. */
@Injectable()
export class AlertsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  private item(a: Row): AlertItem {
    return {
      id: a.id,
      key: a.key,
      check: a.check,
      severity: a.severity,
      state: a.state,
      title: a.title,
      details: (a.details ?? {}) as Record<string, unknown>,
      occurrences: a.occurrences,
      first_seen_at: a.firstSeenAt.toISOString(),
      last_seen_at: a.lastSeenAt.toISOString(),
      acknowledged_by: a.acknowledgedBy?.email ?? null,
      acknowledged_at: a.acknowledgedAt?.toISOString() ?? null,
      resolved_by: a.resolvedBy?.email ?? null,
      resolved_at: a.resolvedAt?.toISOString() ?? null,
      resolution_note: a.resolutionNote,
      auto_resolved: a.autoResolved,
      runbook: `${RUNBOOK}#${a.check.replace(/_/g, '-')}`,
    };
  }

  private include = {
    acknowledgedBy: { select: { email: true } },
    resolvedBy: { select: { email: true } },
  } as const;

  async list(q: z.infer<typeof alertListQuery>) {
    const offset = decodeOffset(q.cursor);
    const rows = await this.prisma.opsAlert.findMany({
      where: q.state === 'LIVE' ? { state: { in: ['OPEN', 'ACKNOWLEDGED'] } } : { state: q.state },
      include: this.include,
      // Most severe first, then most recent.
      orderBy: [{ severity: 'asc' }, { lastSeenAt: 'desc' }, { id: 'asc' }],
      skip: offset,
      take: PAGE + 1,
    });
    return {
      items: rows.slice(0, PAGE).map((r) => this.item(r)),
      next: rows.length > PAGE ? encodeOffset(offset + PAGE) : null,
    };
  }

  async summary(): Promise<AlertSummary> {
    const groups = await this.prisma.opsAlert.groupBy({
      by: ['severity'],
      where: { state: { in: ['OPEN', 'ACKNOWLEDGED'] } },
      _count: { _all: true },
    });
    const n = (s: string) => groups.find((g) => g.severity === s)?._count._all ?? 0;
    const task = await this.prisma.backgroundTask.findUnique({
      where: { name: 'ops.health_checks' },
    });
    return {
      critical: n('CRITICAL'),
      high: n('HIGH'),
      medium: n('MEDIUM'),
      low: n('LOW'),
      last_check_at: task?.lastFinishedAt?.toISOString() ?? null,
    };
  }

  /** Run the checks now (the scheduler runs them every minute; daily on Vercel Hobby cron). */
  async runNow(admin: User, meta: RequestMeta) {
    const res = await runHealthChecks(this.prisma, {
      databaseCapacityBytes: this.env.DATABASE_CAPACITY_MB * 1_048_576,
      authFailuresPerHour: this.env.AUTH_FAILURE_ALERT_PER_HOUR,
    });
    await writeAudit(this.prisma, {
      actorId: admin.id,
      actorType: 'admin',
      action: 'alerts.checks_run',
      resourceType: 'ops_alert',
      details: res,
      requestId: meta.requestId,
      ip: meta.ip,
    });
    return res;
  }

  async acknowledge(admin: User, id: string, meta: RequestMeta) {
    assertUuid(id);
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.opsAlert.findUnique({ where: { id } });
      if (!a) throw new ApiError('NOT_FOUND', 'common.not_found');
      if (a.state !== 'OPEN') throw new ApiError('CONFLICT', 'alert.not_open');
      const updated = await tx.opsAlert.update({
        where: { id },
        data: { state: 'ACKNOWLEDGED', acknowledgedById: admin.id, acknowledgedAt: new Date() },
        include: this.include,
      });
      await writeAudit(tx, {
        actorId: admin.id,
        actorType: 'admin',
        action: 'alert.acknowledged',
        resourceType: 'ops_alert',
        resourceId: id,
        details: { key: a.key, severity: a.severity },
        requestId: meta.requestId,
        ip: meta.ip,
      });
      return this.item(updated);
    });
  }

  async resolve(
    admin: User,
    id: string,
    b: z.infer<typeof alertResolveRequest>,
    meta: RequestMeta,
  ) {
    assertUuid(id);
    return this.prisma.$transaction(async (tx) => {
      const a = await tx.opsAlert.findUnique({ where: { id } });
      if (!a) throw new ApiError('NOT_FOUND', 'common.not_found');
      if (a.state === 'RESOLVED') throw new ApiError('CONFLICT', 'alert.already_resolved');
      const now = new Date();
      const updated = await tx.opsAlert.update({
        where: { id },
        data: {
          state: 'RESOLVED',
          resolvedById: admin.id,
          resolvedAt: now,
          resolutionNote: b.note,
          // Resolving implies someone looked at it.
          ...(a.acknowledgedAt ? {} : { acknowledgedById: admin.id, acknowledgedAt: now }),
        },
        include: this.include,
      });
      await writeAudit(tx, {
        actorId: admin.id,
        actorType: 'admin',
        action: 'alert.resolved',
        resourceType: 'ops_alert',
        resourceId: id,
        details: { key: a.key, severity: a.severity, note: b.note },
        requestId: meta.requestId,
        ip: meta.ip,
      });
      return this.item(updated);
    });
  }
}
