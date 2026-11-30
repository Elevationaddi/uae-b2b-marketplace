# Administrator gap analysis

**Audit date:** 2026-11-30, `main` at `194410a`. Status codes are defined in [FUNCTIONALITY_AUDIT.md](FUNCTIONALITY_AUDIT.md).

## Verdict: can the team run the marketplace without editing the database or code?

**Day-to-day operations, yes.** The admin portal (35 pages under `apps/web/src/app/[locale]/admin`) covers verification, catalogue moderation, categories, restricted terms, featured items, RFQ oversight, orders (read-only), disputes, refunds, payouts, holds, commission, support, exports, audit log, company data rights and legal holds. Every action goes through a server-side permission check by admin role (`COMPLIANCE`, `SUPPORT`, `FINANCE`, `FINANCE_APPROVER`, `SUPER_ADMIN`) and is written to the append-only audit log.

**Several operations still need a developer**, listed below. None needs direct database edits, which is good, but some need a terminal with production credentials or a redeploy, which is not acceptable for a commercial operation.

## Operations that need developer intervention today

| # | Operation | How it is done today | Why it matters | Fix | Effort | Roadmap |
|---|---|---|---|---|---|---|
| 1 | Create a new staff member | Developer runs `pnpm --filter @app/api admin:create <email> <ROLE>` with production database access (`apps/api/src/cli/create-admin.ts`) | Every new hire needs a developer with production credentials | Super-admin "invite staff" with forced TOTP enrolment, audited | 2 | P1-10 |
| 2 | Reset a staff member's MFA after a lost phone | No path at all (recovery codes only) | A staff member who loses phone and codes is locked out permanently | Super-admin reset with second super-admin approval, audited | 1 | P1-10 |
| 3 | Deactivate a staff member who leaves | Roles can be removed in the portal; the account itself and its sessions stay | Offboarding hygiene | Deactivate and revoke sessions | 0.5 | P1-10 |
| 4 | Suspend an individual company user (not the whole company) | Not possible; only revoke sessions | Compromised or abusive user | User lock with reason | 1 | P1-10 |
| 5 | Pause checkout, payouts or registrations in an emergency | Change environment variables and redeploy (`TRADING_ENABLED`) | Incidents need a switch in minutes | Database-backed operational switches with audit and dual control for unpausing payouts | 2-3 | P1-11 |
| 6 | Change tax settings, payout weekday or time, dispute window, reservation minutes | Environment variables (`packages/config/src/env.ts`) and redeploy | Policy changes should be audited business actions | Settings page for non-secret policy values, with history | 3 | P2-01 |
| 7 | Feature flags | Environment variables only | Gradual rollout and kill switches | Same settings store | in P2-01 | P2-01 |
| 8 | Run a database restore | Developer with `scripts/staging-db.mjs` or the provider console | Recovery is inherently technical; acceptable with a runbook | Runbook and drills, not a portal page | 2 | P0-15 |
| 9 | Record a card chargeback | Impossible: not modelled | Card disputes will happen once cards are live | Chargeback case type, automatic hold, clawback | 4-6 | P0-06 |
| 10 | Reconcile provider settlement reports | Not possible (no provider) | Finance must prove the ledger matches the bank | Import provider reports and match | 3-5 | in P0-05 |
| 11 | Execute retention deletions | Refused in code until legal approval (A13) | Privacy law | After legal approval | 3 | P2-03 |

## Area-by-area review

| Area | Status | Notes |
|---|---|---|
| Authentication and mandatory MFA | FV | TOTP, recovery codes, 30-minute idle and 8-hour absolute admin sessions (`apps/api/src/auth/session.service.ts:10`), separate origin with `SameSite=Strict` admin cookie |
| Roles and permissions | FV | Server-side checks; tested in `admin-security.int.test.ts` and `access-control.spec.ts` (support cannot open verification) |
| Staff management | PF | See items 1 to 3 |
| Business verification, licence approval and renewal | FV (sandbox documents) | Needs scanner for real documents |
| Suspension and reactivation | PF | **Defect: suspension does not hold payouts** (see supplier analysis; P0-01) |
| User management | PF | Item 4 |
| Product moderation, storefronts, categories, restricted products, featured | FV | Restricted-product policy needs legal approval (D14) |
| RFQ oversight | FV | |
| Order management | PF | Read-only by design; actions via refunds, disputes, holds |
| Transaction monitoring | PF | Finance summary and payments list; no alerts or thresholds |
| Financial ledger | SB | Balanced, append-only, deduplicated journals; enforced in the database |
| Commission configuration | IT | Versioned, TOTP, 30-day notice; no browser test |
| Refunds and payouts with dual approval | SB | Tested in API and in the Phase 5 browser journey |
| Reconciliation | PF | Cases for late capture, mismatch, unknown reference, invalid signature, failed refund or payout; no provider report import |
| Fraud detection | MI | Manual fraud holds only |
| Settlement holds | IT | Five hold kinds |
| Disputes | SB | Assignment, evidence requests, proposals, proof review |
| Support | FV | |
| Tax configuration | PF | Environment only; company VAT status confirmed by compliance |
| Financial reporting | PF | Exports; no VAT return support, no monthly close |
| Compliance reporting | IT | C-18 exports |
| Data exports | IT | Step-up TOTP, scoped by role, 24-hour retention; finance path browser-tested (T41) |
| Audit logs | FV | Append-only via triggers; not tamper-evident against the database owner role |
| Data retention | PF | Report-only |
| Legal holds | IT | |
| Account closure, privacy requests | IT | Company-level closure and export; no individual data-subject request queue for a single person's data |
| System settings, feature flags | MI | Items 5 to 7 |
| Platform monitoring | PF | Task health on the overview; no alerting |
| Emergency controls | MI | Item 5 |

## Minimum admin tooling before a pilot with real businesses

P0-01 (suspension holds payouts), P1-10 (staff lifecycle and MFA reset), P1-11 (emergency switches), plus alerting from P0-10. Chargebacks (P0-06) and provider reconciliation (inside P0-05) before any card payment.
