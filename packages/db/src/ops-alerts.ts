import { Prisma, type AlertSeverity, type PrismaClient } from '@prisma/client';
import { taskHealth } from './background-tasks';

/**
 * Phase 9G (P9-16): operational health checks and alerts.
 *
 * `runHealthChecks` evaluates every check and reconciles the result with `ops_alerts`:
 * - a condition that holds opens an alert (or refreshes the live one: last seen, occurrences,
 *   details, and a severity raise);
 * - a live alert whose condition no longer holds is resolved automatically (`auto_resolved`).
 *
 * Staff acknowledge (someone is on it) and resolve (with a note) from the admin portal. A
 * condition that comes back after resolution opens a new alert. Checks read only; they never
 * change business data. Notifications outside the admin portal (email, chat) are not connected.
 */
export const ALERT_CHECKS = [
  'scheduler',
  'task_failures',
  'email_delivery',
  'payment_events',
  'refunds',
  'payouts',
  'reconciliation',
  'ledger',
  'files',
  'database_capacity',
  'auth_failures',
  'audit_chain',
] as const;
export type AlertCheck = (typeof ALERT_CHECKS)[number];

export interface AlertFinding {
  key: string;
  check: AlertCheck;
  severity: AlertSeverity;
  title: string;
  details: Record<string, unknown>;
}

export interface HealthCheckOptions {
  now?: Date;
  /** Database size limit in bytes for the capacity check (0 or unset: check skipped). */
  databaseCapacityBytes?: number;
  /** Failed sign-ins (company and admin) per hour that raise an alert. */
  authFailuresPerHour?: number;
}

const RANK: Record<AlertSeverity, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };
const HOUR = 3_600_000;

export async function evaluateHealth(
  prisma: PrismaClient,
  opts: HealthCheckOptions = {},
): Promise<AlertFinding[]> {
  const now = opts.now ?? new Date();
  const ago = (ms: number) => new Date(now.getTime() - ms);
  const out: AlertFinding[] = [];

  // Scheduler: overdue tasks (the heartbeat is critical: nothing runs) and repeated failures.
  for (const t of await taskHealth(prisma, now)) {
    if (t.overdue)
      out.push({
        key: `task.overdue:${t.name}`,
        check: 'scheduler',
        severity: t.name === 'system.heartbeat' ? 'CRITICAL' : 'HIGH',
        title: `Background task ${t.name} is overdue`,
        details: { task: t.name, next_run_at: t.next_run_at, last_finished_at: t.last_finished_at },
      });
    if (t.consecutive_failures >= 3)
      out.push({
        key: `task.failing:${t.name}`,
        check: 'task_failures',
        severity: 'HIGH',
        title: `Background task ${t.name} failed ${t.consecutive_failures} times in a row`,
        details: { task: t.name, consecutive_failures: t.consecutive_failures },
      });
  }

  const [deadEmails, staleEmails] = await Promise.all([
    prisma.outboxEvent.count({ where: { state: 'DEAD', createdAt: { gte: ago(24 * HOUR) } } }),
    prisma.outboxEvent.count({ where: { state: 'PENDING', createdAt: { lt: ago(HOUR) } } }),
  ]);
  if (deadEmails)
    out.push({
      key: 'email.dead',
      check: 'email_delivery',
      severity: 'MEDIUM',
      title: `${deadEmails} email(s) could not be delivered in the last 24 hours`,
      details: { count: deadEmails },
    });
  if (staleEmails)
    out.push({
      key: 'email.backlog',
      check: 'email_delivery',
      severity: 'MEDIUM',
      title: `${staleEmails} email(s) waiting for more than an hour`,
      details: { count: staleEmails },
    });

  const [stuckEvents, quarantined] = await Promise.all([
    prisma.paymentEvent.count({
      where: { status: 'RECEIVED', receivedAt: { lt: ago(15 * 60_000) } },
    }),
    prisma.paymentEvent.count({
      where: { status: 'QUARANTINED', receivedAt: { gte: ago(24 * HOUR) } },
    }),
  ]);
  if (stuckEvents)
    out.push({
      key: 'payments.events_stuck',
      check: 'payment_events',
      severity: 'HIGH',
      title: `${stuckEvents} payment event(s) unprocessed for more than 15 minutes`,
      details: { count: stuckEvents },
    });
  if (quarantined)
    out.push({
      key: 'payments.events_quarantined',
      check: 'payment_events',
      severity: 'HIGH',
      title: `${quarantined} payment event(s) set aside in the last 24 hours`,
      details: { count: quarantined },
    });

  const [failedRefunds, failedPayouts] = await Promise.all([
    prisma.refund.count({ where: { state: 'FAILED' } }),
    prisma.payout.count({ where: { state: 'FAILED' } }),
  ]);
  if (failedRefunds)
    out.push({
      key: 'refunds.failed',
      check: 'refunds',
      severity: 'HIGH',
      title: `${failedRefunds} refund(s) failed at the provider`,
      details: { count: failedRefunds },
    });
  if (failedPayouts)
    out.push({
      key: 'payouts.failed',
      check: 'payouts',
      severity: 'HIGH',
      title: `${failedPayouts} payout(s) failed at the provider`,
      details: { count: failedPayouts },
    });

  const cases = await prisma.reconciliationCase.groupBy({
    by: ['kind'],
    where: { state: 'OPEN' },
    _count: { _all: true },
  });
  for (const c of cases) {
    const severe = ['OPERATION_STUCK', 'AMOUNT_MISMATCH', 'REPORT_AMOUNT_DIFFERS'].includes(c.kind);
    out.push({
      key: `reconciliation.open:${c.kind}`,
      check: 'reconciliation',
      severity: severe ? 'HIGH' : 'MEDIUM',
      title: `${c._count._all} open reconciliation case(s): ${c.kind}`,
      details: { kind: c.kind, count: c._count._all },
    });
  }

  // Ledger: every journal must balance; the whole ledger must balance.
  const unbalanced = await prisma.$queryRaw<{ journal_id: string }[]>`
    SELECT journal_id::text FROM ledger_entries GROUP BY journal_id
    HAVING SUM(debit_fils) <> SUM(credit_fils) LIMIT 20`;
  if (unbalanced.length)
    out.push({
      key: 'ledger.unbalanced',
      check: 'ledger',
      severity: 'CRITICAL',
      title: `${unbalanced.length} ledger journal(s) do not balance`,
      details: { journal_ids: unbalanced.map((r) => r.journal_id) },
    });

  const [infected, scanBacklog] = await Promise.all([
    prisma.file.count({ where: { scanState: 'INFECTED', createdAt: { gte: ago(24 * HOUR) } } }),
    prisma.file.count({ where: { scanState: 'PENDING', createdAt: { lt: ago(HOUR) } } }),
  ]);
  if (infected)
    out.push({
      key: 'files.infected',
      check: 'files',
      severity: 'MEDIUM',
      title: `${infected} uploaded file(s) flagged by the scanner in the last 24 hours`,
      details: { count: infected },
    });
  if (scanBacklog)
    out.push({
      key: 'files.scan_backlog',
      check: 'files',
      severity: 'MEDIUM',
      title: `${scanBacklog} uploaded file(s) waiting for a scan for more than an hour`,
      details: { count: scanBacklog },
    });

  if (opts.databaseCapacityBytes && opts.databaseCapacityBytes > 0) {
    const [row] = await prisma.$queryRaw<{ size: bigint }[]>`
      SELECT pg_database_size(current_database())::bigint AS size`;
    const size = Number(row?.size ?? 0n);
    const pct = Math.round((size / opts.databaseCapacityBytes) * 100);
    if (pct >= 80)
      out.push({
        key: 'database.capacity',
        check: 'database_capacity',
        severity: pct >= 95 ? 'CRITICAL' : 'HIGH',
        title: `Database is at ${pct}% of its ${Math.round(opts.databaseCapacityBytes / 1_048_576)} MB limit`,
        details: { size_bytes: size, limit_bytes: opts.databaseCapacityBytes, percent: pct },
      });
  }

  const threshold = opts.authFailuresPerHour ?? 50;
  const authFailures = await prisma.auditEvent.count({
    where: {
      action: { in: ['auth.login_failed', 'admin.login_failed'] },
      createdAt: { gte: ago(HOUR) },
    },
  });
  if (threshold > 0 && authFailures >= threshold)
    out.push({
      key: 'auth.failures',
      check: 'auth_failures',
      severity: authFailures >= threshold * 4 ? 'HIGH' : 'MEDIUM',
      title: `${authFailures} failed sign-ins in the last hour`,
      details: { count: authFailures, threshold },
    });

  const broken = await prisma.auditEvent.count({
    where: { action: 'audit.chain_broken', createdAt: { gte: ago(7 * 24 * HOUR) } },
  });
  if (broken)
    out.push({
      key: 'audit.chain_broken',
      check: 'audit_chain',
      severity: 'CRITICAL',
      title: 'The audit log hash chain failed verification',
      details: { events: broken },
    });

  return out;
}

/** Evaluate every check and reconcile live alerts. Returns what was opened and auto-resolved. */
export async function runHealthChecks(prisma: PrismaClient, opts: HealthCheckOptions = {}) {
  const now = opts.now ?? new Date();
  const findings = await evaluateHealth(prisma, { ...opts, now });
  let opened = 0;
  let refreshed = 0;
  let resolved = 0;
  for (const f of findings) {
    const live = await prisma.opsAlert.findFirst({
      where: { key: f.key, state: { not: 'RESOLVED' } },
    });
    if (!live) {
      try {
        await prisma.opsAlert.create({
          data: {
            key: f.key,
            check: f.check,
            severity: f.severity,
            title: f.title,
            details: f.details as Prisma.InputJsonValue,
            firstSeenAt: now,
            lastSeenAt: now,
          },
        });
        opened++;
      } catch (e) {
        // A parallel run opened it first (partial unique index); the next run refreshes it.
        if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
      }
    } else {
      await prisma.opsAlert.update({
        where: { id: live.id },
        data: {
          title: f.title,
          details: f.details as Prisma.InputJsonValue,
          lastSeenAt: now,
          occurrences: { increment: 1 },
          ...(RANK[f.severity] > RANK[live.severity] && { severity: f.severity }),
        },
      });
      refreshed++;
    }
  }
  const keys = findings.map((f) => f.key);
  const cleared = await prisma.opsAlert.updateMany({
    where: { state: { not: 'RESOLVED' }, key: { notIn: keys.length ? keys : ['-'] } },
    data: { state: 'RESOLVED', resolvedAt: now, autoResolved: true },
  });
  resolved = cleared.count;
  return { findings: findings.length, opened, refreshed, resolved };
}
