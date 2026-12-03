# Test results (Phase 9I, updated for Phase 9K)

## Phase 9K: CI run for PR #45 (company two-step sign-in, outside monitor)

Run 47071421021 on commit c964725 (2026-12-03, 08:58 to 09:13 UTC): **passed**. Merged as 6e9e1d2.

| Suite | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Configuration rules (unit) | 31 | 0 | 0 |
| Shared contracts (unit) | 75 | 0 | 0 |
| Malware scanning gateway (unit) | 8 | 0 | 2 (need a real ClamAV) |
| API unit and PostgreSQL integration | 308 | 0 | 0 |
| API platform-wide integration (serial) | 11 | 0 | 0 |
| Web unit | 16 | 0 | 0 |
| Scheduler and email worker | 18 | 0 | 0 |
| **Unit and integration total** | **467** | **0** | **2** |
| Browser end to end: 65 distinct scenarios (63 plus 2 for two-step sign-in), on chromium, mobile-360, webkit and mobile-safari, after a one-time sign-in setup project | 215 executions | 0 | 46 executions (by design: desktop-only or run-once journeys) |

**Local runs before the PR (2026-12-03):** API integration suite 293 of 294 passed on the first run (the OpenAPI coverage test failed until the new routes were documented; fixed, then passed); `company-mfa.int.test.ts` 11 of 11 passed after one flaky replay assertion was made deterministic; targeted browser files on chromium 11 of 11 passed. Full local chromium run: 63 passed, 1 failed, 2 not run; mobile-360: 49 passed, 16 skipped, 1 failed. Both local failures came from data left over by earlier local runs ("This supplier already has a payout in this week's run" and "maximum number of addresses"), not from the change; the same tests passed in CI on a fresh database.

**Phase 9 verification (PR #46):** one integration test added, "a damaged first part can be disputed before the rest leaves; the order is then held"; `partial-shipments.int.test.ts` 5 of 5 passed locally. Unit and integration total in the inventory is now 468. CI result of PR #46: recorded in `docs/IMPLEMENTATION_STATUS.md` once it has run.

**Scanner measurement (no automated test, local Docker):** ClamAV 1.4 idle 1.03 to 1.14 GiB; default concurrent signature reload peaked at 2.06 GiB; with `ConcurrentDatabaseReload no` the reload stayed at 1.03 GiB and took about 12 seconds; EICAR reported infected and a clean file clean through the gateway.

**Not tested anywhere (needs hosting or a provider):** live payments, email delivery from the mailbox, hosted scanning, production backups and restore drill, minute scheduling, the GitHub monitor and its notifications.


**Date:** 2026-12-03. Counts below come from real runs only. The list of every test is in [test-inventory.md](test-inventory.md). A browser scenario that runs on four browser profiles is **one** functional scenario; its four runs are reported separately as executions.

## 1. CI run for PR #44 (single check "verify")

Run 47012443735 on commit 92e5eaf (2026-12-03, about 01:38 to 01:48 UTC): **passed**.

| Suite | Passed | Failed | Skipped |
| --- | --- | --- | --- |
| Configuration rules (unit) | 31 | 0 | 0 |
| Shared contracts (unit) | 75 | 0 | 0 |
| Malware scanning gateway (unit) | 8 | 0 | 2 (need a real ClamAV) |
| API unit and PostgreSQL integration | 294 | 0 | 0 |
| API platform-wide integration (serial) | 11 | 0 | 0 |
| Web unit | 16 | 0 | 0 |
| Scheduler and email worker | 18 | 0 | 0 |
| **Unit and integration total** | **453** | **0** | **2** |
| Browser end to end: 63 distinct scenarios, 252 browser-project executions on chromium, mobile-360, webkit and mobile-safari | 209 executions | 0 | 43 executions (by design, for example desktop-only or run-once journeys) |

Screenshot captures are a separate project and were not run in CI.

**The first CI run of this PR (run 47010096848, commit 6f34e36) failed** with 2 browser failures, 205 passed, 43 skipped and 2 not run: (1) the existing Phase 5 journey looked for its refund in the first row of the refunds list, and the new cancellation journeys create refunds in parallel; it now finds its own order's row; (2) the new alerts journey acknowledged a live scheduler alert that the scheduler closed at the same moment; it no longer acknowledges live alerts. Both were defects in the tests, not in the application.

## 2. Local runs during Phase 9I (2026-12-03)

| Run | Result |
| --- | --- |
| New and changed browser files (counteroffers, samples, order-options, data-rights, alerts, staff) on chromium and mobile-360 | 16 passed, 6 skipped by design (desktop-Chromium-only journeys on mobile-360), 0 failed |
| Sandbox chargeback scenario (added afterwards), chromium | 1 passed |
| Data rights scenario, chromium | First run passed; a repeat run failed on leftovers from the first (a race with the data-file request and the 3-a-day limit); fixed, then passed twice in a row |
| `apps/api/test/health.int.test.ts` with the new database-outage tests | First run 11 passed, 1 failed (the test hit the CSRF check, not the database); test corrected, the 3 outage tests then passed |
| `pnpm lint`, `prettier --check .`, e2e typecheck | Clean |

Local runs used PostgreSQL 16 in Docker, no Redis, the sandbox payment provider and the local mail catcher.

## 3. Section 16 browser journeys: where each is tested

| Journey (founder section 16) | Browser test | Profiles |
| --- | --- | --- |
| Structured counteroffers | `e2e/tests/counteroffers.spec.ts` | All four |
| Free and paid sample requests; sample fulfilment | `e2e/tests/samples.spec.ts` (free: dispatch and receipt; paid: checkout awaiting payment) | All four |
| Buyer cancellation | `e2e/tests/order-options.spec.ts` | Desktop Chromium only (shared buyer cart) |
| Supplier cancellation | `e2e/tests/order-options.spec.ts` | Desktop Chromium only |
| Per-emirate delivery options and buyer collection | `e2e/tests/order-options.spec.ts` | Desktop Chromium only |
| Partial shipments and manufacturing progress | `e2e/tests/partial-shipments.spec.ts` | See inventory |
| Bulk product uploads | `e2e/tests/product-import.spec.ts`; bulk stock update in `supplier-tools.spec.ts` | See inventory |
| Repeat orders | `e2e/tests/checkout.spec.ts` (Buy again) | See inventory |
| Company data access, account closure, legal holds | `e2e/tests/data-rights.spec.ts` | Desktop Chromium only (one company) |
| Staff onboarding | `e2e/tests/staff.spec.ts` | All four |
| MFA recovery | `e2e/tests/auth.spec.ts` (recovery code works once); `e2e/tests/staff.spec.ts` (lost authenticator, two super-admins) | All four |
| Emergency controls | `e2e/tests/platform.spec.ts` (viewing and the pause dialog; actually pausing would disturb parallel tests, so pausing and resuming are tested in `apps/api/test/platform-switches.serial.test.ts`) | See inventory |
| Operational alerts | `e2e/tests/alerts.spec.ts` (support runs the checks on demand and sees the real result; compliance read-only); acknowledge, resolve and reopen in `apps/api/test/alerts.serial.test.ts` | Desktop Chromium only |
| Chargeback management | `e2e/tests/order-options.spec.ts` (sandbox chargeback recorded, evidenced and won); `e2e/tests/chargebacks.spec.ts` (screen and labels) | Desktop Chromium only / all four |
| Financial statements | `e2e/tests/order-options.spec.ts` (sale on the monthly statement and CSV); `e2e/tests/settlement-reports.spec.ts` (finance report errors) | Desktop Chromium only / see inventory |
| Policy acceptance | `e2e/tests/legal-policies.spec.ts` (registration); `e2e/tests/order-options.spec.ts` (checkout) | See inventory |

**Honest limits.** Journeys that change shared data (orders from one dedicated buyer, one company's closure, platform alerts) run once, on desktop Chromium, and are counted as skipped on the other profiles. The alerts journey does not acknowledge or resolve alerts: the first CI run showed that the running scheduler can close a live alert at any moment, so acknowledging one in a shared database is a race. Those steps are tested deterministically in `apps/api/test/alerts.serial.test.ts`.

## 4. Section 16 integration tests: where each is tested (PostgreSQL)

| Area | Tests |
| --- | --- |
| Financial concurrency | `supplier-suspension.int.test.ts` (7: concurrent suspension and payout); `commerce.int.test.ts` (one of two concurrent checkouts reserves the last units) |
| Duplicate provider events | `commerce.int.test.ts` (captures once); `fulfilment.int.test.ts` T30 (duplicate and out-of-order refund webhooks) |
| Interrupted background jobs | `apps/worker/test/scheduler.int.test.ts` (expired lease re-run, one runner per task, backoff, deadline) |
| Suspension during payout processing | `supplier-suspension.int.test.ts` (cases 1 to 8, licence expiry) |
| Simultaneous inventory reservations | `commerce.int.test.ts` |
| Partial shipment quantities | `partial-shipments.int.test.ts` (exceeds remaining, exceeds shipped) |
| Partial refund allocation | `fulfilment.int.test.ts` (T29, delivery refund, splits); `chargebacks.int.test.ts` (largest-remainder split) |
| Failed payment recovery | `commerce.int.test.ts` (failed payment retried; expired sessions release stock) |
| Failed payout recovery | `failure-recovery.int.test.ts` |
| Cross-company access | `team-isolation.int.test.ts`, `commerce.int.test.ts`, `order-messaging.int.test.ts`, `chargebacks.int.test.ts` and others (404 for other companies) |
| Unauthorised administrative actions | `admin-security.int.test.ts`, `staff-lifecycle.int.test.ts`, `supplier-suspension.int.test.ts` (8), `platform-switches.serial.test.ts` |
| Database outages | `health.int.test.ts` (new: liveness stays up, readiness 503, requests fail with an error envelope and no internals, webhooks not acknowledged so the provider retries) |
| Recovery after interrupted processing | `failure-recovery.int.test.ts` (poison events quarantined, stuck operations flagged); worker scheduler lease tests |

## 5. Mock-dependent tests and what needs hosted verification

- **Mock-dependent (sandbox):** every payment, refund, payout and chargeback test uses the labelled sandbox provider; email tests use the local mail catcher or the staging mailbox; file tests use the sandbox EICAR scanner (the real ClamAV tests in `packages/scanner` run only when `CLAMAV_TEST_URL` is set, and were run locally against ClamAV 1.4).
- **Needs hosted verification:** Vercel Cron scheduling, client IP header behind Vercel, Vercel Blob storage, Render database backups and the restore drill (RPO 15 minutes, RTO 4 hours), the ClamAV gateway on Render, the business mailbox, a real provider's test mode, load at pilot scale, and real devices beyond the emulated phone profiles.
