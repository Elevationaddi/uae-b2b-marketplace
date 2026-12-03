# Monitoring and alerting under the platform restriction (Phase 9K)

**Question from the founder (2026-12-03, section 12):** can operational alerts be detected when the main application or its database is unavailable? **Answer:** the in-app alerts cannot (they live in the same application and database). A check from outside is now prepared on GitHub, an approved platform, and is off until you turn it on. Nothing has been deployed, connected or switched on.

## 1. Layers

| Layer | Where it runs | Detects | Who is told, how | State |
| --- | --- | --- | --- | --- |
| In-app operational alerts (P9-16) | Inside the API and scheduler | 12 checks: scheduler heartbeat and overdue tasks, task failures, email delivery, payment events, refunds, payouts, reconciliation, ledger balance, files, database capacity, sign-in failures, audit chain | Staff see them on the admin Alerts page | Built and tested |
| Outside uptime monitor | **GitHub Actions**, hourly (`.github/workflows/uptime-monitor.yml`) | API down (liveness), database or rate-limit store down (readiness 503), any CRITICAL in-app check failing, such as the scheduler heartbeat (`/api/v1/health/monitor`) | GitHub notifies workflow watchers by email and in the GitHub mobile app when a run fails | Built, **off** until `MONITOR_URL` is set |
| Hosting provider notices | Vercel and Render | Failed deployments; Render database and service events | Their own account emails | Account settings, outside this code |

## 2. What the outside monitor checks

1. `GET /api/v1/health` must answer 200 (the API process is reachable).
2. `GET /api/v1/health/ready` must answer 200 (PostgreSQL and the rate-limit store answer).
3. `GET /api/v1/health/monitor` with the `X-Monitor-Token` header must answer 200. It returns 503 with only area names (for example `["database"]` or `["scheduler"]`) when the database is down or any CRITICAL health check is live. Without the token, or when `MONITOR_TOKEN` is not configured, it answers 404, so it reveals nothing to the public.

Each check is tried three times one minute apart, so a single cold start is not reported as an outage.

Tests: `apps/api/test/health.int.test.ts` (endpoint hidden without the token; answers with area names only; reports `database` while PostgreSQL is unreachable).

## 3. How to turn it on (after staging is authorised)

In the GitHub repository settings, never in chat or in a file:

1. Variable `MONITOR_URL`: the API origin (staging first).
2. Secret `MONITOR_TOKEN`: a random value of at least 32 characters, also entered in Vercel as the API's `MONITOR_TOKEN`.
3. Staging only: secrets `STAGING_BASIC_USER` and `STAGING_BASIC_PASSWORD` (the staging access password).
4. In your GitHub notification settings, keep "Actions: notify on failed workflows" on (email and mobile).

Cost: hourly runs use about 720 GitHub Actions minutes a month from the plan's included minutes; no purchase. A 15-minute schedule would use about 2,900 minutes and could exceed a free plan's allowance, so it is not proposed.

## 4. Limits that remain under the approved platforms

| Limit | Effect | Possible later step (needs approval) |
| --- | --- | --- |
| GitHub scheduled runs are hourly here and GitHub may delay them at busy times (often 5 to 15 minutes, sometimes more) | An outage can go unnoticed for up to about 75 minutes | Shorter interval within included minutes; Render's own health checks for services hosted there |
| GitHub disables scheduled workflows in a repository with no activity for 60 days | Monitoring stops silently on a dormant repository | Any commit re-enables it; check monthly |
| Failure notices go by email and the GitHub app only; no SMS, phone call or chat | Off-hours response depends on someone reading email or the app | A paging service would be a new platform and is not proposed |
| The in-app checks run only when the scheduler runs; on Vercel Hobby the scheduler runs once a day | Most in-app alerts can be up to a day late until a plan with minute scheduling (Q6) | Q6 decision |
| Production email is not connected (Q2) | Alerts cannot be emailed from the application itself; only GitHub's own notices reach you | Approve the mailbox method (Q2), then in-app CRITICAL alerts can email the on-call address |
| Vercel and Render log retention is short on the current plans | Investigation after the fact is limited | Paid plans or a log store (not proposed) |
| No synthetic user journeys from outside | A broken screen with healthy endpoints is not detected | Scheduled browser smoke test on GitHub Actions (more minutes) |

**Not verified:** none of this has run against a hosted environment. The monitor, GitHub notifications and provider notices must be checked on staging before the pilot (production checklist).
