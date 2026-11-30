# Testing and quality assurance audit

**Audit date:** 2026-11-30 (UTC). **Commit tested:** `194410a` (`main`). **Environment:** cloud container, Node 22.23.5, pnpm 10.28.0, PostgreSQL 16.10 (Docker), Mailpit 1.27, SeaweedFS 3.97, no Redis (the Redis-free configuration CI uses), environment values identical to `.github/workflows/ci.yml`.

## 1. What was run, with results

| # | Command | Started (UTC) | Result |
|---|---|---|---|
| 1 | `pnpm install --frozen-lockfile` | 08:50 | OK |
| 2 | `pnpm lint` | 08:51:27 | Pass (exit 0) |
| 3 | `pnpm format:check` | 08:51:33 | Pass |
| 4 | `pnpm typecheck` | 08:51:40 | Pass |
| 5 | `pnpm db:migrate` | 08:52:06 | 24 migrations applied to an empty database |
| 6 | `pnpm test` | 08:52:08 | **317 passed, 0 failed, 0 skipped** (1 min 42 s) |
| 7 | `pnpm audit --prod --audit-level high` | 08:53:50 | No known vulnerabilities |
| 8 | `NODE_ENV=production pnpm build` | 08:54:22 | Pass |
| 9 | `pnpm check:production-refusal` | 08:55 | 8 of 8 cases refused as expected |
| 10 | `pnpm --filter @app/contracts openapi` + `git diff --exit-code docs/api/openapi.json` | 08:55 | OpenAPI document up to date |
| 11 | `pnpm db:seed` | 08:55 | Fictional seed loaded |
| 12 | `pnpm test:e2e --project=chromium --project=mobile-360` | 08:55:34 | **76 passed, 8 skipped, 0 failed** (1 min 52 s) |
| 13 | `pnpm perf:check` (50 clients, 20 s, anonymous reads, test profile, one machine) | ~09:20 | 6,936 requests, 0 errors, p50 144 ms, p95 218 ms, p99 295 ms |

Also observed: starting the built API with `NODE_ENV=production` and sandbox settings was refused with 13 listed problems (correct).

### Unit and integration breakdown (run 6)

| Package | Files | Tests |
|---|---|---|
| `packages/config` | 1 | 26 |
| `packages/contracts` | 5 | 63 |
| `apps/api` (5 unit files, 18 integration files against PostgreSQL) | 23 | 198 |
| `apps/web` | 5 | 15 |
| `apps/worker` | 6 | 15 |
| **Total** | **40** | **317** |

`packages/db` (settlement, payout schedule, scheduler, ledger helpers) has no test files of its own; it is exercised through the API and worker integration tests.

### The previously reported numbers

- **317 unit and integration tests:** confirmed. Same count locally today and in the last `main` CI run (GitHub Actions run 46237394182 on `194410a`, 2026-11-29 07:18 UTC).
- **146 browser tests:** this figure is real but easy to misread. The suite has **42 distinct browser tests** (excluding screenshot capture). CI runs each in four browser profiles (Chromium, 360 px phone, WebKit, iPhone 13), giving 168 executions: **146 passed and 22 were skipped by design** in run 46237394182. It is 42 tests run four times, not 146 different tests. Locally only Chromium and the phone profile could run (WebKit is not downloadable in this container): 84 executions, 76 passed, 8 skipped.

### Skipped browser tests (all intentional)

`accessibility.spec.ts` (3 tests) and `operations.spec.ts` T41, `checkout.spec.ts` (2 tests), `marketplace.spec.ts:55` and `rfq.spec.ts:17` run on desktop Chromium only, because they share seeded state or need only one pass. On the phone profile they are skipped. So the accessibility scan, the full purchase journey and the RFQ journey are **never exercised at phone width or in Safari**.

## 2. Coverage by feature

| Coverage | Features |
|---|---|
| **Complete** (API integration including negative authorisation, plus browser journey) | Registration, verification email, password reset, sessions, admin MFA and recovery codes, company verification, team invitations and roles, tenant isolation, catalogue listing and moderation, guest browsing without prices, save and compare, RFQ to quote to acceptance, sandbox checkout (decline, retry, success), fulfilment to review, dispute, refund and payout (one Phase 5 journey), support tickets, finance exports with step-up |
| **Partial** (API integration only, no browser test) | Counteroffers, sample requests and free-sample fulfilment, buyer cancellation, supplier cancellation, delivery options and collection, proof of dispatch, proof review, commission policy, holds, scheduled payout runs and holidays, credit-note drafts, buyer spend page, compliance exports, data rights and closure, legal holds, licence expiry, staging profile |
| **No meaningful coverage** | Vercel and Render behaviour (cold starts, cron, Blob, connection limits, client IP), real email delivery, real scanning, real payments, restore on the real host, load beyond the small seed, Arabic content quality, screen readers |

## 3. Mocks and realism

- Only one test file uses mocks (`apps/api/src/files/storage.test.ts`). Integration tests run against real PostgreSQL and real HTTP, which is good.
- **Not representative of commercial behaviour:** every payment, refund and payout test uses the sandbox payment provider written for this project; it signs webhooks the way a provider would, but the real provider's formats, timings, failure codes and reports are untested. Email tests use the mail catcher. Scanning tests use the EICAR test string, not a scanner.
- Time-dependent behaviour (dispute window, payout weekday, licence expiry) is tested with injected clocks or the `sandbox:end-dispute-window` command, not elapsed time.

## 4. Edge cases, concurrency and failure scenarios

| Category | Tested | Untested |
|---|---|---|
| Concurrency | Last unit of stock with two buyers (`commerce.int.test.ts:209`); concurrent quote acceptance (`rfq.int.test.ts:446`); concurrent company creation; scheduler lease claims (`scheduler.int.test.ts:38`); concurrent tenant probes | Two finance approvers approving the same payout simultaneously; concurrent refunds on one order; webhook arriving during checkout expiry under load |
| Financial failure | Declined payment, failed refund, failed payout, amount mismatch, unknown reference, invalid signature, late capture | Chargeback (not built), refund after payout, partial provider outage, duplicate payout at provider level |
| Infrastructure | Redis-free mode; readiness when dependencies are down (`health.int.test.ts`) | Database failover or restore on Render, function timeouts, cold starts, cron missed runs, Blob outage |
| Security | Negative authorisation across tenants and roles, CSRF, rate limits, TOTP replay | Independent penetration test, client IP behind Vercel proxy, fuzzing |

## 5. Browser and device coverage

| Combination | Status |
|---|---|
| Desktop Chromium | Run 2026-11-30 locally and in CI |
| 360 px phone layout (Chromium engine) | Run locally and in CI |
| Desktop WebKit (Safari engine), iPhone 13 emulation | CI only (last on `194410a`) |
| Firefox | **Never run** |
| Real iPhone / Android devices | **Never run** |
| Arabic right-to-left | Layout checks and selected journeys; no native-speaker review |
| Screen readers, keyboard-only full journeys | Automated axe scan on desktop only; no manual audit |

## 6. Remaining testing requirements

### Before private staging
1. First deployment smoke test on Vercel and Render with the staging password: every surface reachable, tenant probes repeated, sandbox purchase journey, scheduler runs.
2. Verify client IP handling (SEC-05) and connection limits.
3. Restore drill on the Render staging database (export, restore, `pnpm db:restore-check`).
4. Founder acceptance testing with the founder testing guide (15 scenarios, 45 checklist lines).

### Before a closed pilot
5. Browser tests for every API-only feature listed in section 2 (P1-17).
6. Production-like restore drill proving RPO 15 minutes and RTO 4 hours on the paid database.
7. Scanner, email and (if used) payment provider tests in test mode.
8. Native Arabic review of all screens, emails and legal pages.
9. Manual accessibility review (keyboard, screen reader, contrast) on key journeys.
10. Real-device checks: at least one iPhone (Safari) and one Android (Chrome).
11. Staff acceptance testing for compliance, support and finance roles.

### Before public commercial launch
12. Independent penetration test with findings fixed or accepted.
13. Load test at the target pilot-plus volume on the production configuration (see scalability assessment).
14. Payment provider certification tests: payments, refunds, payouts, chargebacks, reconciliation reports.
15. Firefox run added to CI.
