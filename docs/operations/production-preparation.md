# Production preparation: database, storage, backups, rollback, malware scanning, startup safeguards

**Phase 9H, founder Phase 9 message section 14. Date: 2026-12-03 (UTC).**
**Status: prepared, nothing provisioned.** No production database, scanner service, storage store,
domain or deployment exists. Every paid item below needs the founder's written spending approval,
and production deployment needs separate authorisation. Prices are those recorded in the market
readiness audit on 2026-11-30 (`docs/market-readiness-audit/COST_AND_EXPENSE_BREAKDOWN.md`, PR #30)
and must be re-checked on the day of any decision.

## 1. Target layout on the approved platforms

| Part | Where | Plan needed | Why |
| --- | --- | --- | --- |
| Web, API, scheduler entry | Vercel (founder's existing account) | Plan that permits commercial use and the cron frequency needed (to confirm; see `docs/phase-8/vercel-architecture.md`) | Already designed and documented in Phase 8 |
| PostgreSQL 16 | Render PostgreSQL, **paid instance** (recommended pilot size 0.5 CPU, 1 GB, about USD 19 per month) | Paid: the free plan has no backups or recovery and is deleted after 30 days | Point-in-time recovery (section 3) |
| Malware scanner | Render Docker web service running `packages/scanner` (1 CPU, 2 GB, USD 25 per month, plus an optional 1 GB signature disk at USD 0.25) | Paid | ClamAV needs about 1 GB of memory (measured: 1.04 GiB at idle with signatures loaded, section 6) |
| Files | Vercel Blob, private store (as in staging) | Within the Vercel plan; confirm limits and storage location | Already implemented (`STORAGE_DRIVER=vercel-blob`) |
| Email | Existing business mailbox (decision P9-21, `docs/phase-9/email-mailbox.md`) | No new platform | Prepared, not sending |

Region: Render offers no UAE region; Frankfurt is the documented choice for staging. Do not claim
that data is stored in the UAE.

## 2. Production database

1. **Create** (after approval) a paid Render PostgreSQL 16 instance in the same region as staging.
   Do not touch existing Render databases.
2. **Two roles.** The owner role (created by Render) runs migrations only. The API and scheduler
   connect as `marketplace_app`, created by `scripts/sql/least-privilege-roles.sql` (P9-2): it can
   read and write rows but cannot alter tables, disable the append-only audit triggers, or update or
   delete audit rows. Check first that the plan lets the owner `CREATE ROLE`.
3. **Connections.** Vercel functions use the external URL with `sslmode=require` and a small
   `connection_limit` (3 per function instance, as in staging). Watch the connection count on the
   admin overview and the `database.capacity` alert (P9-16) with `DATABASE_CAPACITY_MB` set to the
   plan's storage.
4. **Migrations** run only through `prisma migrate deploy` (the GitHub workflow pattern from
   staging, with a `production` environment that requires the founder as reviewer). Migrations are
   additive (expand, then contract in a later release), never destructive without written approval,
   and never `migrate reset`.
5. **Secrets** (connection strings, tokens) are pasted by the founder directly into GitHub and
   Vercel settings. Never in chat, email or git.

## 3. Backups and recovery (RPO 15 minutes, RTO 4 hours)

**What Render provides (to confirm on the chosen plan):** paid Render PostgreSQL is backed up
continuously with point-in-time recovery; the audit recorded a recovery window of 3 days on a Hobby
workspace and 7 days on a Pro workspace (USD 25 per month). Render does not publish an RPO, so the
15-minute RPO must be **measured**, not assumed.

**Our layers:**

| Layer | What | Frequency | Kept | Protects against |
| --- | --- | --- | --- | --- |
| 1 | Render point-in-time recovery | Continuous | 3 or 7 days (plan) | Bad deploy, accidental deletion, corruption noticed quickly |
| 2 | Logical export (`pg_dump` via the database workflow) to a second private Vercel Blob store the founder controls | Weekly, and before every migration | 12 weeks | Loss of the Render account or a problem noticed after the recovery window |
| 3 | Consistency checks (`pnpm db:restore-check`, `scripts/lib/db-checks.mjs`) | After every restore and monthly | Evidence in the status file | Restored data that is incomplete or unbalanced |

GitHub artifacts are **not** suitable for exports that contain personal data.

**Proving RPO and RTO (first drill before any real data, then quarterly and after major
migrations):**

1. Confirm the scheduler is writing `system.heartbeat` every minute (needs minute scheduling; on a
   plan with daily cron only, use a temporary manual writer during the drill).
2. Choose a target time T. Start a stopwatch: this is the incident declaration.
3. In Render, restore to T into a **new** instance (the original is not overwritten).
4. Run `pnpm db:restore-check` against the new instance. All must-be-zero checks must pass.
5. Check the latest heartbeat in the restore is no earlier than T minus 15 minutes (RPO).
6. Turn on emergency controls (P9-4) to pause checkout, payouts and refunds; change `DATABASE_URL`
   in Vercel to the new instance; redeploy; confirm `/health/ready`.
7. Stop the stopwatch. It must be under 4 hours (RTO). Record times and check output in
   `docs/IMPLEMENTATION_STATUS.md`.
8. Reconcile anything that happened at the payment provider after T (settlement reports, P9-7)
   before lifting the emergency controls. Payments or payouts recorded at the provider but missing
   from the restored database are re-imported from provider events, never re-created by hand.

No real financial transaction is allowed until this drill has passed (founder decision,
2026-11-28).

## 4. Files

- Private Vercel Blob store; the API streams files after a permission check; no public URLs.
- Vercel Blob has no point-in-time recovery of its own. **Open decision:** whether to copy files
  weekly into the second store used for database exports. Until decided, a deleted or overwritten
  object cannot be recovered. The retention job is report-only (it counts documents due for deletion
  and deletes nothing), which limits the risk.
- Storage location: confirm the Blob region on the founder's plan before any real document is
  uploaded.

## 5. Rollback

| What went wrong | Action | Data loss |
| --- | --- | --- |
| Bad application release | Vercel instant rollback to the previous deployment (web, API and scheduler projects separately) | None: migrations are additive, so the previous release still works against the newer schema |
| Bad migration that has not yet been relied on | Ship a new additive migration that corrects it; never edit or delete an applied migration | None |
| Data damaged by a bug or an operator | Pause affected functions (P9-4); fix forward with an audited correction where possible (finance corrections go through ledger reversals, never row edits) | None |
| Database unusable | Point-in-time restore to a new instance (section 3) | Up to the measured RPO; reconcile with the payment provider |
| Scanner broken | Uploads are refused (503 `file.scanning_unavailable`), nothing unscanned is stored; roll the scanner service back in Render | None |

## 6. Malware scanning (decision P9-22, closes the code part of C-22)

**Code:** `packages/scanner`.

- `clamd.ts`: ClamAV daemon client (INSTREAM and PING), fail-closed on any error, timeout or
  size-limit reply.
- `gateway.ts` and `main.ts`: a small HTTP service in the same container as clamd. `POST /scan`
  requires `Authorization: Bearer <SCANNER_TOKEN>` (compared in constant time) and returns
  `clean` or `infected` with the signature. `GET /healthz` reports whether clamd answers. Files stay
  in memory and are never written to disk or logged. Maximum 20 MB by default.
- `Dockerfile`: the official `clamav/clamav:1.4` image (freshclam keeps signatures updated) plus the
  gateway. clamd listens on 127.0.0.1 only; the gateway port is the only way in. Render terminates
  HTTPS in front of it.
- API: `FILE_SCANNER=live` with `CLAMAV_URL=https://<gateway>` and `CLAMAV_TOKEN`. Configuration
  refuses live without a protected endpoint (https gateway with a 32+ character token, `tls://`, or
  `tcp://` only with `CLAMAV_PRIVATE_NETWORK=true`). A scan that cannot complete refuses the upload
  with 503, so an unscanned file is never stored.

**Verified locally on 2026-12-03** (no hosting involved):

- The client against a real ClamAV 1.4 daemon detected the EICAR test file as
  `Eicar-Test-Signature`, passed a clean PDF, and passed a 3 MB file.
- The gateway image ran with clamd bound to 127.0.0.1:3310 and the gateway on 10000. `/healthz`
  answered `ok` once signatures loaded. EICAR was reported infected, a clean file clean, and a
  wrong token got 401. Memory at idle was 1.04 GiB.
- Signature reload (Phase 9K check): ClamAV's default concurrent reload peaked at 2.06 GiB, above a
  2 GB instance. The image now sets `ConcurrentDatabaseReload no`; the reload then stayed at
  1.03 GiB and paused scans for about 12 seconds (inside the 30-second scan timeout, fail-closed).
  Costs and sizes: `docs/phase-9/final/infrastructure-plan.md`.
- Automated tests: `packages/scanner` (8, plus 2 that run only when `CLAMAV_TEST_URL` points at a
  real clamd) and `apps/api/src/files/scanner.service.test.ts` (3).

**Setup once approved (founder does the account and secret steps):**

1. Generate a token of at least 32 random characters (a password manager can do this).
2. In Render, create a **Docker web service** from this repository with Dockerfile path
   `packages/scanner/Dockerfile`, 2 GB memory, optionally a 1 GB disk mounted at `/var/lib/clamav`
   (keeps signatures across restarts; signatures measured at 108 MB), health check path `/healthz`, and the secret `SCANNER_TOKEN`.
   First start downloads signatures and can take several minutes.
3. In Vercel (API project, production only), set `FILE_SCANNER=live`,
   `CLAMAV_URL=https://<service>.onrender.com` and `CLAMAV_TOKEN` (same value).
4. Upload the EICAR test file through the app: it must be refused as infected. Upload a clean PDF:
   it must be accepted.
5. Rotate the token yearly or after any suspected exposure: set the new value in both places, then
   redeploy.

The scanner sees file contents in memory only. It is the operator's own service on an approved
platform; no third-party scanning provider receives files.

## 7. Startup safeguards

The API and scheduler refuse to start in production when anything below is missing or unsafe. The
rules live in `packages/config/src/env.ts`. CI runs `pnpm check:production-refusal`
(`scripts/production-refusal-check.mjs`), which starts the built API and worker with bad
configurations and expects each refusal.

| Area | Production refuses |
| --- | --- |
| Payments | `PAYMENT_MODE=mock`; `live` without provider keys and `FEATURE_REAL_PAYMENTS=true`; trading on without live payments; sourcing-only mode with payments on |
| Email | No `mailbox` or `live` provider; a mail catcher; a mailbox without URL, sender or approval flag |
| Files | Any scanner other than `live`; `live` without a protected endpoint; storage not configured |
| Tax and commission | `TAX_STANDARD_BPS`, `COMMISSION_BPS` unset; `TAX_TREATMENT` other than `supplier_status`; no `TAX_APPROVAL_REFERENCE` |
| Security | Weak or placeholder `SESSION_SECRET`, `MFA_ENCRYPTION_KEY`, `CRON_SECRET`; admin origin on the same host as the web origin; origins without https |
| Profile | `APP_ENV=production` without `NODE_ENV=production`. Staging separately refuses live payments and any real email |

## 8. Decisions and approvals needed

1. Paid Render PostgreSQL (recommended 0.5 CPU, 1 GB, about USD 19 per month), and whether a Render
   Pro workspace (USD 25 per month, 7-day recovery window) is needed.
2. Scanner service on Render (about USD 25.50 per month).
3. A second private Vercel Blob store for exports, and whether files are copied weekly too.
4. Vercel plan check: commercial use and minute-level scheduling.
5. Authorisation to run the first recovery drill (needs the paid database).
