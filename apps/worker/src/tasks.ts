import type { AppEnv } from '@app/config';
import {
  createSandboxPsp,
  expireCheckouts,
  expireExports,
  pingDatabase,
  processPendingPaymentEvents,
  proposeWeeklyPayouts,
  autoCloseResolvedTickets,
  runSettlementSweep,
  submitApprovedSettlements,
  type PrismaClient,
  type TaskDef,
  runAuditCheckpoint,
  runDailyReconciliation,
  checkStuckOperations,
  runHealthChecks,
  sendCertificateReminders,
} from '@app/db';
import type { Logger } from 'pino';
import {
  createMailer,
  deliverSandboxWebhooks,
  dispatchOutbox,
  runLicenceExpiry,
  runRetentionReport,
  runRfqExpiry,
} from './jobs';

/**
 * Background tasks (docs/11-integrations.md), run by the PostgreSQL scheduler
 * (`@app/db` background-tasks): by the long-running worker loop or by a scheduled function.
 *
 * - system.heartbeat: proves the scheduler loop and DB connectivity (readiness).
 * - outbox.dispatch: delivers transactional emails from the outbox table.
 * - licence.expiry: licence reminders and expiry restriction (idempotent).
 * - audit.checkpoint: SEC-08 tamper-evident audit log; records a hash-chain checkpoint and
 *   re-verifies the whole chain (a mismatch is written as audit.chain_broken).
 * - retention.report: report-only count of documents past the provisional retention schedule
 *   (A13); writes an audit event, deletes nothing.
 * - rfq.expiry: expires lapsed quotes and RFQs past their deadline.
 * - payments.process: processes stored, verified PSP webhook events exactly once.
 * - checkout.expiry: asks the provider, then releases stock of unpaid checkouts past pay_by (T17).
 * - settlement.submit: sends dual-approved refunds and payouts to the provider adapter
 *   (idempotency key per refund/payout, so a retry never pays twice).
 * - settlement.sweep: auto-completion and payout eligibility (C-01, C-03).
 * - payouts.weekly_proposal: once the weekly run is due (Monday 10:00 Dubai by default, moved past
 *   weekends and recorded holidays), proposes a payout per supplier with eligible orders. Finance
 *   must confirm and a different approver approve each one; nothing is paid here (Q9).
 * - export.cleanup: deletes the bytes of report exports past their 24 h retention, and staging
 *   mail-catcher emails older than 7 days.
 * - support.auto_close: closes resolved tickets after 7 days without a customer response (C-16).
 * - settlement.watchdog: refunds and payouts with the provider for over 24 hours without an
 *   outcome open one OPERATION_STUCK case each, with the provider's own state (Phase 9C).
 * - reconciliation.daily: PAYMENT_MODE=mock only; imports the sandbox provider's settlement report
 *   for yesterday (Dubai) once and matches it against the platform's records (Phase 9C).
 * - sandbox.webhooks: PAYMENT_MODE=mock only; posts signed sandbox PSP events to the API.
 * - ops.health_checks: evaluates the operational health checks and opens or auto-resolves alerts
 *   for the admin portal (Phase 9G). Reads only.
 */
export const TASK = {
  heartbeat: 'system.heartbeat',
  outbox: 'outbox.dispatch',
  licence: 'licence.expiry',
  retention: 'retention.report',
  rfqExpiry: 'rfq.expiry',
  payments: 'payments.process',
  checkoutExpiry: 'checkout.expiry',
  settlementSubmit: 'settlement.submit',
  settlementSweep: 'settlement.sweep',
  payoutProposal: 'payouts.weekly_proposal',
  exportCleanup: 'export.cleanup',
  supportAutoClose: 'support.auto_close',
  auditCheckpoint: 'audit.checkpoint',
  sandboxWebhooks: 'sandbox.webhooks',
  reconciliationDaily: 'reconciliation.daily',
  settlementWatchdog: 'settlement.watchdog',
  healthChecks: 'ops.health_checks',
  certificateReminders: 'certificates.expiry_reminders',
} as const;

export function buildTasks(
  env: AppEnv,
  prisma: PrismaClient,
  log: Logger,
  opts: { heartbeatEverySeconds?: number; onHeartbeat?: (at: Date) => void } = {},
): TaskDef[] {
  if (env.PAYMENT_MODE === 'live')
    throw new Error('PAYMENT_MODE=live: no live payment adapter is implemented (Phase 8 gate)');
  const psp = env.PAYMENT_MODE === 'mock' ? createSandboxPsp(prisma, env) : null;
  const mailer = createMailer(env, prisma);
  const tasks: TaskDef[] = [
    {
      name: TASK.heartbeat,
      everySeconds: opts.heartbeatEverySeconds ?? 60,
      run: async () => {
        await pingDatabase(prisma);
        const at = new Date();
        opts.onHeartbeat?.(at);
        return { at: at.toISOString() };
      },
    },
    {
      name: TASK.outbox,
      everySeconds: 2,
      leaseSeconds: 120,
      run: async () => {
        // Drain several batches per run (bounded) so a backlog cannot delay fresh one-time links.
        const started = Date.now();
        let delivered = 0;
        for (let i = 0; i < 10; i++) {
          const n = await dispatchOutbox(prisma, mailer, env, log);
          delivered += n;
          if (n < 20 || Date.now() - started > 1_500) break;
        }
        return { delivered };
      },
    },
    {
      name: TASK.payments,
      everySeconds: 2,
      leaseSeconds: 120,
      run: async () => {
        const res = await processPendingPaymentEvents(prisma);
        if (Object.keys(res).length) log.info(res, 'payment events processed');
        return res;
      },
    },
    {
      name: TASK.settlementSubmit,
      everySeconds: 2,
      leaseSeconds: 120,
      run: async () => {
        const res = await submitApprovedSettlements(prisma, psp);
        if (res.refunds || res.payouts) log.info(res, 'settlements submitted');
        return res;
      },
    },
    {
      name: TASK.checkoutExpiry,
      everySeconds: 30,
      run: async () => {
        const res = await expireCheckouts(prisma, psp);
        if (res.expired || res.awaitingProvider) log.info(res, 'checkout expiry run');
        return res;
      },
    },
    {
      name: TASK.rfqExpiry,
      everySeconds: 60,
      run: async () => {
        const res = await runRfqExpiry(prisma);
        if (res.quotes_expired || res.rfqs_expired) log.info(res, 'rfq expiry run');
        return res;
      },
    },
    {
      name: TASK.settlementSweep,
      everySeconds: 300,
      run: async () => {
        const res = await runSettlementSweep(prisma);
        if (res.auto_completed || res.recomputed) log.info(res, 'settlement sweep');
        return res;
      },
    },
    {
      name: TASK.payoutProposal,
      everySeconds: 300,
      leaseSeconds: 300,
      run: async () => {
        const res = await proposeWeeklyPayouts(prisma, {
          weekday: env.PAYOUT_WEEKDAY,
          time: env.PAYOUT_TIME,
        });
        if (res.week_start) log.info(res, 'weekly payouts proposed');
        return res;
      },
    },
    {
      name: TASK.exportCleanup,
      everySeconds: 600,
      run: async () => {
        const expired = await expireExports(prisma);
        // Staging mail catcher keeps emails for 7 days only (they can hold one-time links).
        const caught = await prisma.caughtEmail.deleteMany({
          where: { createdAt: { lt: new Date(Date.now() - 7 * 86_400_000) } },
        });
        if (caught.count) log.info({ deleted: caught.count }, 'caught staging emails deleted');
        if (expired) log.info({ expired }, 'report exports expired');
        return { expired };
      },
    },
    {
      // Founder Phase 9 section 7: certificate renewal reminders (in-app; once per stage).
      name: TASK.certificateReminders,
      everySeconds: 6 * 3600,
      leaseSeconds: 300,
      run: async () => {
        const res = await sendCertificateReminders(prisma);
        if (res.expiring || res.expired) log.info(res, 'certificate reminders sent');
        return res;
      },
    },
    {
      name: TASK.healthChecks,
      everySeconds: 60,
      leaseSeconds: 120,
      run: async () => {
        const res = await runHealthChecks(prisma, {
          databaseCapacityBytes: env.DATABASE_CAPACITY_MB * 1_048_576,
          authFailuresPerHour: env.AUTH_FAILURE_ALERT_PER_HOUR,
        });
        if (res.opened || res.resolved) log.warn(res, 'operational alerts changed');
        return res;
      },
    },
    {
      name: TASK.supportAutoClose,
      everySeconds: 3600,
      run: async () => {
        const closed = await autoCloseResolvedTickets(prisma);
        if (closed) log.info({ closed }, 'resolved support tickets closed after 7 days');
        return { closed };
      },
    },
    {
      name: TASK.licence,
      everySeconds: 3600,
      run: async () => {
        const res = await runLicenceExpiry(prisma, env);
        if (res.reminded || res.restricted) log.info(res, 'licence expiry run');
        return res;
      },
    },
    {
      name: TASK.retention,
      everySeconds: 86_400,
      run: async () => {
        const res = await runRetentionReport(prisma, env);
        log.info(res, 'retention report (no deletion)');
        return res;
      },
    },
    {
      name: TASK.auditCheckpoint,
      everySeconds: 3_600,
      run: async () => {
        const res = await runAuditCheckpoint(prisma);
        if (!res.verified) log.error(res, 'audit chain verification failed');
        return res;
      },
    },
  ];
  if (psp)
    tasks.push({
      name: TASK.sandboxWebhooks,
      everySeconds: 2,
      leaseSeconds: 120,
      run: async () => ({ delivered: await deliverSandboxWebhooks(prisma, env, log) }),
    });
  if (psp)
    tasks.push({
      name: TASK.settlementWatchdog,
      everySeconds: 3600,
      leaseSeconds: 300,
      run: async () => {
        const res = await checkStuckOperations(prisma, psp);
        if (res.cases_opened) log.warn(res, 'refunds or payouts stuck with the provider');
        return res;
      },
    });
  if (env.PAYMENT_MODE === 'mock')
    tasks.push({
      name: TASK.reconciliationDaily,
      everySeconds: 3600,
      leaseSeconds: 300,
      run: async () => {
        const res = await runDailyReconciliation(prisma);
        if (res.imported) log.info(res, 'sandbox settlement report reconciled');
        return res;
      },
    });
  return tasks;
}
