# Incident response and operational alerts (Phase 9G)

> **Status.** Written for the sandbox and staging build. No operational staff, on-call rota or external notification channel has been appointed or connected. Alerts are shown only in the admin portal. Before a pilot, the founder must name who watches alerts and when (questionnaire item in the Phase 9 report).

## 1. How alerts work

- The background task `ops.health_checks` runs the health checks every minute on a scheduler that can run that often. On Vercel Hobby, cron runs at most once a day, so staff can press **Run checks now** on **Alerts** in the admin portal (`admin.alerts.manage`; audited as `alerts.checks_run`).
- Each finding has a stable key (for example `payments.events_stuck`). There is at most one live alert per key (a partial unique index). A check that keeps finding the condition refreshes the live alert: last seen time, number of checks, details, and the severity if it rises. Severity never drops on a live alert.
- When the condition clears, the alert closes by itself (`auto_resolved`). If staff resolve an alert while the condition is still there, the next check opens a new alert, so nothing is hidden by resolving.
- Checks only read data. They never change orders, payments, payouts or users.
- The admin overview shows a banner with the number of live alerts by severity.

| Role | See alerts | Acknowledge and resolve |
| --- | --- | --- |
| Compliance | yes | no |
| Support | yes | yes (first line: email, files, sign-ins) |
| Finance | yes | no |
| Finance approver | yes | yes (payments, refunds, payouts, reconciliation, ledger) |
| Super-admin | yes | yes (scheduler, capacity, audit chain) |

## 2. Severity

| Severity | Meaning | Target first response (proposal, founder to confirm) |
| --- | --- | --- |
| CRITICAL | Money records or audit evidence may be wrong, or nothing in the background is running | Within 1 hour, any time |
| HIGH | A customer or supplier is affected now, or money movement is blocked | Within 4 working hours |
| MEDIUM | Degraded service that customers may notice | Within 1 working day |
| LOW | For information | Next review |

## 3. General procedure

1. **Acknowledge** the alert so others know someone is on it.
2. Read the alert details and follow the procedure for its check below.
3. If money may be affected, consider the emergency controls (Phase 9B, super-admin with a fresh authenticator code): pause checkout, payouts or refunds. Record the reason.
4. Fix the cause, or record why no action is needed.
5. **Resolve** with a note of what was done (at least 5 characters, audited as `alert.resolved`). If the condition persists, a new alert opens on the next check.
6. For CRITICAL alerts, write a short incident record: what happened, when it started and ended, who was affected, what was done, and what will prevent it. Keep it with the operations records.
7. If personal data may have been exposed, follow the data protection steps in the privacy policy draft and tell the founder at once: legal notification duties are for the legal adviser.

## 4. Procedures by check

### scheduler

**Alert:** `task.overdue:<task>`. A background task has not run on time. `system.heartbeat` overdue is CRITICAL: nothing in the background is running.

1. Open the admin overview and check the background task table (last run, next run, last error).
2. Check the worker or Vercel Cron deployment and its logs. On Vercel, check that `CRON_SECRET` is set and the cron schedule exists.
3. If the database is unreachable, see `database-capacity` and the database runbook (`docs/phase-8/staging-database.md`).
4. When the worker runs again, the alert closes by itself.

### task-failures

**Alert:** `task.failing:<task>`. A task failed 3 or more times in a row.

1. Read the last error on the overview's task table and the worker logs.
2. Fix the cause (configuration, a provider sandbox outage, a data problem). Do not edit financial rows by hand.
3. The alert closes after the next successful run.

### email-delivery

**Alerts:** `email.dead` (emails that gave up in the last 24 hours) and `email.backlog` (emails waiting more than an hour).

1. Check the email adapter configuration. No production email is connected; in development and staging, mail goes to the local or sandbox catcher.
2. Look at the failed outbox rows' last error.
3. Tell affected users by another route if the email mattered (verification, password reset).

### payment-events

**Alerts:** `payments.events_stuck` (payment provider events not processed after 15 minutes) and `payments.events_quarantined` (events set aside after 5 failed attempts).

1. Finance approver: open **Payments** and the reconciliation cases. Quarantined events need a person to look at the payload and the error.
2. Never mark a payment as paid by hand. Payment state comes only from verified provider events.
3. If many events are failing, pause checkout with the emergency control while investigating.

### refunds

**Alert:** `refunds.failed`. The provider rejected a refund.

1. Finance: open the refund, read the provider error, and request a new refund if appropriate (dual control applies).
2. Tell the buyer through support.

### payouts

**Alert:** `payouts.failed`. The provider rejected a payout. The supplier stays on hold until the related reconciliation case is resolved (P9-8).

1. Finance approver: check the supplier's payout details and the reconciliation case.
2. Resolve the case with a reason once the cause is fixed; the next weekly run includes the supplier again.

### reconciliation

**Alert:** `reconciliation.open:<kind>`. Open reconciliation cases. Stuck operations and amount differences are HIGH.

1. Finance approver: open **Reconciliation**, work through each case and resolve it with a reason (`admin.reconciliation.resolve`).
2. An amount difference between the provider report and the ledger must be explained before the next payout run.

### ledger

**Alert:** `ledger.unbalanced`. One or more journals do not balance. CRITICAL.

1. Pause payouts and refunds with the emergency controls.
2. Finance approver and super-admin: list the journal ids from the alert details and compare with the source records (orders, refunds, payouts, commission).
3. Corrections are made only by new balancing journals through the application, never by editing or deleting ledger rows. Tell the founder.

### files

**Alerts:** `files.infected` (uploads flagged by the scanner in the last 24 hours) and `files.scan_backlog` (uploads waiting more than an hour for a scan).

1. Infected files are never served. Check who uploaded them and whether the account needs review.
2. A backlog means the scanner is not running. Real confidential uploads stay disabled until a scanner is approved (C-22).

### database-capacity

**Alert:** `database.capacity`. The database is at 80% (HIGH) or 95% (CRITICAL) of `DATABASE_CAPACITY_MB`.

1. Check the hosting plan's storage limit; set `DATABASE_CAPACITY_MB` to match it.
2. Run the retention tasks and remove old development data. Never delete financial or audit records.
3. Any plan upgrade needs the founder's approval.

### auth-failures

**Alert:** `auth.failures`. Failed sign-ins (company and admin) in the last hour reached `AUTH_FAILURE_ALERT_PER_HOUR` (HIGH at four times the threshold).

1. Check the audit log for `auth.login_failed` and `admin.login_failed`: one account, one IP address, or many.
2. Rate limits and lockouts already apply. Revoke sessions for affected accounts if a password may be known, and ask the user to reset it.
3. Admin sign-in failures: confirm with the staff member directly.

### audit-chain

**Alert:** `audit.chain_broken`. The audit log hash chain failed verification in the last 7 days. CRITICAL.

1. Super-admin: read the `audit.chain_broken` event for the first bad position.
2. Treat as possible tampering: keep the database as it is, take a backup, restrict admin access and tell the founder.
3. Do not try to "repair" the chain. Investigation may need the security adviser.

## 5. Not connected

- No email, SMS or chat notifications for alerts (no approved provider; the founder must approve any channel).
- No external uptime monitoring (would need an approved platform).
- No on-call rota: the founder must name who watches alerts.
