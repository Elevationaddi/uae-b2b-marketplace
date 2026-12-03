# Infrastructure configuration and estimated costs requiring approval (deliverable 11, Q1 to Q7)

**Date:** 2026-12-03. **Nothing has been created, provisioned, bought, upgraded or connected.** Approved platforms only: Vercel, Render, GitHub (plus Claude and ChatGPT for work). Prices are public list prices in USD, read on Render's pricing page and articles on 2026-12-03 (Vercel figures from `docs/phase-8/vercel-architecture.md`), converted at AED 3.6725, excluding VAT. Confirm on each pricing page before approving. Your existing Vercel plan and Render workspace are still unknown (setup form D and E), so lines that depend on them are marked.

## 1. What each stage needs

| Component | Private staging | Sourcing pilot | Payments pilot | Full launch |
| --- | --- | --- | --- | --- |
| Web, API, admin, scheduler | Vercel, your existing plan, Frankfurt functions | Vercel plan that permits commercial use | Same, with minute-level cron | Same |
| Scheduler frequency | Daily cron is acceptable (staging) | Daily acceptable; minute preferred | **Minute-level needed** (payment deadlines, reservations, payout runs, alerts) | Minute-level |
| PostgreSQL | Render **Free** (no backups, deleted after 30 days, fictional data) | Render paid 0.5 CPU / 1 GB, 10 GB storage, point-in-time recovery | Same size; restore drill passed | Size from load test (estimate 1 CPU / 2 GB, 20 GB) |
| Recovery window | None (free plan has no recovery) | 3 days on a Hobby workspace | **7 days recommended** (Pro workspace) | 7 days (Pro workspace) |
| Logical backups | Export before day 30 | Weekly `pg_dump` and before each migration, to a second private Vercel Blob store, kept 12 weeks | Same | Same |
| Files | Private Vercel Blob | Private Vercel Blob | Same | Same |
| Malware scanning | Off (fictional uploads only; real confidential uploads disabled) | **Render Docker service, 1 CPU / 2 GB, 1 GB disk** | Same | Same, second instance if load needs it |
| Email | Staging mailbox catcher | Your existing business mailbox (after the checks in section 5) | Same | Same |
| Monitoring | GitHub hourly check (AED 0) | Same | Same | Same |
| Payments | Sandbox | Off (sourcing only) | Licensed provider test mode, then live | Live |

## 2. Costs: covered by existing subscriptions vs additional

| Item | Covered by what you already pay | Additional per month (USD) | Additional (AED) | Stage first needed |
| --- | --- | --- | --- | --- |
| Vercel hosting, functions, Blob within plan allowances | Yes, your existing Vercel subscription | 0 within allowances | 0 | Staging |
| Vercel Pro seat, **only if your plan is Hobby** (Hobby is for non-commercial use and runs cron once a day) | No | 20 per seat | about 73 | Sourcing pilot |
| GitHub repository, CI and hourly monitor (about 720 Actions minutes a month for the monitor; CI uses more) | Yes, if your GitHub plan's included minutes suffice; check usage after the first month | 0 within allowance | 0 | Staging |
| Render free PostgreSQL | Free | 0 | 0 | Staging |
| Render PostgreSQL 0.5 CPU / 1 GB | No | 19 | about 70 | Sourcing pilot |
| Render database storage, 10 GB at USD 0.30 per GB | No | 3 | about 11 | Sourcing pilot |
| Render web service 1 CPU / 2 GB for the scanner | No | 25 | about 92 | Sourcing pilot |
| Scanner signature disk, 1 GB at USD 0.25 per GB (optional; keeps signatures across restarts) | No | 0.25 | about 1 | Sourcing pilot |
| Render Pro workspace (7-day recovery instead of 3; applies to the whole workspace) | No | 25 | about 92 | Payments pilot (recommended) |
| Larger database for launch, 1 CPU / 2 GB and 20 GB storage (replaces the 0.5 CPU line) | No | 40 + 6 (instead of 19 + 3) | about 169 (instead of 81) | Launch, if the load test needs it |
| Business mailbox | Yes, if it already exists | 0 | 0 | Sourcing pilot |

| Total additional per month | USD | AED |
| --- | --- | --- |
| Private staging | 0 | **0** |
| Sourcing pilot (database, storage, scanner, disk; plus one Vercel Pro seat only if on Hobby) | 47.25 (67.25 with a Pro seat) | **about 174 (about 247 with a Pro seat)** |
| Payments pilot (adds Render Pro workspace) | 72.25 (92.25) | **about 265 (about 339)** |
| Full launch (larger database) | 96.25 (116.25) | **about 353 (about 427)** |

Not included: provider transaction fees (see `payment-provider-questions.md` section 3), professional fees (quotes to be requested), certified translation, usage above plan allowances. This corrects the Phase 9 estimate (about AED 237 for the pilot), which left out database storage and assumed a 2 GB scanner disk.

**Render workspace (your Q3 to Q7 instruction to avoid interfering with other applications):** upgrading the existing workspace to Pro changes billing for the whole workspace but does not stop or change other services. A separate Render workspace for this project would keep billing and access apart; it is still Render, but you decide (setup form E5). Nothing is changed in either case without your approval. Existing databases and services are never touched.

## 3. Can the database meet RPO 15 minutes and RTO 4 hours?

What Render states (articles read 2026-12-03):

- Point-in-time recovery is automatic for **paid** databases, to any second within the window; free databases have no recovery.
- Window: **3 days on Hobby workspaces, 7 days on Pro or higher.** Upgrading does not backfill the window.
- WAL is archived continuously ("can reduce RPO to seconds"), but **a restore target cannot be within 10 minutes of the current time.** After a sudden failure the newest restorable point is therefore at least about 10 minutes old.
- A restore creates a **new** instance; the current one is untouched. The application is then pointed at it.
- Dashboard logical exports are kept 7 days regardless of plan.

Assessment:

| Target | Can it be met? | Evidence still needed |
| --- | --- | --- |
| RPO 15 minutes | **Likely**, by Render's description (newest point about 10 minutes back, finer for corruption noticed later). Not published as a guarantee. | Timed drill: the restored heartbeat must be no older than T minus 15 minutes |
| RTO 4 hours | **Likely** for a database of a few GB (restore time grows with size; plus switching `DATABASE_URL` and redeploying, minutes). | Timed drill with production-sized data |
| Retention | 3 days (Hobby) is short for errors noticed late; 7 days (Pro) plus our weekly 12-week logical exports is adequate for a pilot with money | Lawyer's retention schedule may require longer archives |

**Not verified.** The drill (procedure in `docs/operations/production-preparation.md` section 3) must pass on the paid database before any real financial operation, as you required.

## 4. Scanner requirements, measured

Measured locally on 2026-12-03 with the official ClamAV 1.4 image and the project's scanner image (no hosting involved):

| Need | Measured | Configuration |
| --- | --- | --- |
| Memory at idle with signatures loaded | 1.03 to 1.14 GiB | 2 GB instance |
| Memory during a signature reload (after each update) | **2.06 GiB with ClamAV's default concurrent reload**, which exceeds a 2 GB instance and could crash it; **1.03 GiB with blocking reload** | The image now sets `ConcurrentDatabaseReload no` (changed in this check) |
| Effect of blocking reload | Scans pause for about 12 seconds per reload (local machine; may be longer on 1 CPU); uploads wait, they are not let through unscanned (30-second scan timeout, fail-closed) | Acceptable; a 4 GB instance (USD 85) would avoid the pause, not proposed |
| Signature storage | 108 MB of signature files | 1 GB disk is ample (optional) |
| Signature updates | freshclam in the same container checks for updates (default every 2 hours) and downloads only differences | Outbound HTTPS from Render to ClamAV's update servers (allowed by default) |
| CPU | Scans of normal documents take milliseconds; first start loads signatures in under a minute locally | 1 CPU |
| Detection check | EICAR test file reported infected; a clean file reported clean; with the new setting | – |

**Not verified on hosting.** On Render: deploy, confirm the health check, EICAR refused through the app, clean PDF accepted, memory during a real update.

## 5. Production email checks before activation (Q2)

| Check | How we verify | State |
| --- | --- | --- |
| Provider permits automated transactional sending | Provider terms and admin documentation (setup form F1) | Waiting for your mailbox details |
| Secure SMTP (587 STARTTLS or 465 TLS) or API | Admin console; adapter refuses plain connections (`docs/phase-9/email-mailbox.md`) | Code ready |
| Hosts can reach the mailbox | Vercel functions allow outbound SMTP on 587 and 465; test from staging only after authorisation | Not tested |
| Sending limits | Provider's per-day and per-minute limits vs expected volume (verification, reset, invitations, order notices) | Waiting |
| SPF, DKIM, DMARC | DNS records at your DNS host; check with a test message's headers | Not configured |
| Failures and retries | Outbox retries and marks messages that keep failing as dead; dead messages raise the email-delivery alert (`email.dead`) | Built and tested in sandbox |
| Security emails delivered reliably | Staging test to your own address: verification, password reset, invitation, two-step change notice | Not tested |

No mailbox is connected and no real email is sent until you authorise it.
