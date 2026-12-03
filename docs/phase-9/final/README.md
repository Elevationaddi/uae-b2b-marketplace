# Phase 9 completion report (Phase 9J, updated by Phase 9K)

## Phase 9K (founder message of 2026-12-03 08:28 UTC): the 12 deliverables

| # | Deliverable | Where |
| --- | --- | --- |
| 1 | Company-user two-step sign-in report | [mfa-report.md](mfa-report.md) and `docs/security/company-mfa.md` |
| 2 | Pull requests and CI evidence | [mfa-report.md](mfa-report.md) section 4 and `docs/testing/test-results.md` |
| 3 | Security and permission documentation | `docs/security/company-mfa.md`, `docs/10-security.md` (role matrix and two-step rules; the code matrix is `packages/contracts/src/permissions.ts`), [section 6 below](#6-remaining-security-findings) |
| 4 | Test coverage and results | `docs/testing/test-results.md`, `docs/testing/test-inventory.md`, [phase-9-verification.md](phase-9-verification.md) |
| 5 | Feature completeness matrix | [feature-matrix.md](feature-matrix.md) |
| 6 | Decision register | `docs/00-decisions.md` (P9-23, P9-24, founder decisions of 3 December) |
| 7 | Founder testing guide | Claude Doc (scenarios 23 to 25 added for two-step sign-in) |
| 8 | Production readiness checklist | [checklists-and-paths.md](checklists-and-paths.md) section 15 |
| 9 | Founder setup form | [founder-setup-form.md](founder-setup-form.md) |
| 10 | Genuine external launch blockers | [external-blockers.md](external-blockers.md) |
| 11 | Infrastructure configuration and costs | [infrastructure-plan.md](infrastructure-plan.md); provider fees in [payment-provider-questions.md](payment-provider-questions.md); professional scopes in [briefings/05-scopes-and-quotation-requests.md](briefings/05-scopes-and-quotation-requests.md) |
| 12 | Code work still possible without approvals | [remaining-code-work.md](remaining-code-work.md) |

---


**Date:** 2026-12-03. **Authorised by:** founder message of 2026-11-30 10:23 UTC (all essential code-only work). Nothing was deployed, provisioned, bought, subscribed, connected or sent. No external professional or provider was contacted. Live payments, production email, public registration and real customer data remain disabled.

## The 21 deliverables

| # | Deliverable | Where |
| --- | --- | --- |
| 1 | Consolidated completion report | This file |
| 2 | New functionality | [Section 2 below](#2-new-functionality) and `docs/phase-9/README.md` |
| 3 | Corrected defects | [Section 3 below](#3-corrected-defects) |
| 4 | Pull requests and CI | [Section 4 below](#4-pull-requests-and-ci) |
| 5 | Test counts | `docs/testing/test-results.md` and `docs/testing/test-inventory.md` |
| 6 | Remaining security findings | [Section 6 below](#6-remaining-security-findings) |
| 7 | Feature completeness matrix | [feature-matrix.md](feature-matrix.md) |
| 8 | Market-readiness scorecard | [scorecard.md](scorecard.md) |
| 9 to 13 | Outstanding commercial, infrastructure, provider, legal and tax work; exact costs | [remaining-work.md](remaining-work.md) |
| 14, 15 | Founder action checklist; production launch checklist | [checklists-and-paths.md](checklists-and-paths.md) |
| 16 | Professional briefing packages | [briefings/](briefings/) (lawyer, tax adviser, payment provider, penetration tester) |
| 17 | Twelve draft legal documents | `docs/legal/drafts/` and `docs/legal/README.md` |
| 18 | Founder questionnaire | [questionnaire.md](questionnaire.md) |
| 19 to 21 | Shortest paths to private staging, sourcing pilot and full launch | [checklists-and-paths.md](checklists-and-paths.md) |

## 1. Summary

All code-only work in the audit roadmap that is essential for launch has been built, except three items that each need a decision first: the live payment provider adapter (needs a provider), binding tax documents (need the tax adviser) and two-factor sign-in for company users (needs your choice, question Q8). The application now waits mainly on infrastructure approvals, a payment provider, legal and tax approvals, a penetration test and staff.

## 2. New functionality

| Area | What was built | Decision |
| --- | --- | --- |
| Financial integrity | Suspended or restricted suppliers are never paid (checked at every payout step); sandbox chargebacks with holds, evidence, won/lost, supplier recoveries; daily settlement report import and reconciliation; poison-event quarantine; failed-payout holds; stuck-operation watchdog; monthly supplier statements from the ledger with CSV | P9-1, P9-6 to P9-9 |
| Security | Offline weak-password check; sign-in limits per account and IP with owner alert; webhook noise control; trusted client IP header; hash-chained audit log with checkpoints; least-privilege DB role script; Dependabot configuration | P9-2 |
| Administration | Staff invitations, suspension, dual-controlled authenticator reset, recovery codes, activity; nine emergency controls; bounded operational settings | P9-3 to P9-5 |
| Buyers | PO references everywhere; Buy again; buyer dashboard; order-linked messaging | P9-10, P9-19 |
| Suppliers | Bulk import (CSV/XLSX, preview, row errors); bulk stock and price updates and catalogue export; sales analytics; verified certificates with issue dates, product links and renewal reminders | P9-11, P9-12, P9-17, P9-18 |
| Fulfilment | Partial shipments (up to 20) with quantities; production stages, delays and estimated completion; returns inside disputes | P9-13, P9-14 |
| Legal and tax | Versioned policies with approval, acceptance at registration, company submission and checkout, re-acceptance; twelve legal drafts; historical tax snapshot; credit-note drafts from recorded refund parts | P9-15 |
| Operations | In-app operational alerts (12 health checks, severities, acknowledge and resolve) and incident-response procedures | P9-16 |
| Pilot and production preparation | Sourcing-only pilot mode; business mailbox email adapter (not sending); ClamAV scanning gateway (verified locally); production preparation guide | P9-20 to P9-22 |
| Testing | 21 section-16 journeys covered by browser tests; database-outage integration test; honest test inventory | – |

## 3. Corrected defects

| Defect | Fix | PR |
| --- | --- | --- |
| Suspended or compliance-restricted suppliers stayed payout-eligible (audit P0-01, SEC-02) | Company status is a settlement blocker at proposal, request, confirmation, approval, submission and retries; holds survive reactivation | #31 |
| Credit-note drafts recalculated VAT pro rata and could disagree with the refund actually recorded | Drafts show the recorded merchandise, delivery and VAT parts | #41 |
| Invoice drafts for old orders showed parties' current names and TRN | Order snapshot keeps legal names, buyer TRN and supplier VAT confirmation at order time | #41 |
| Notifications page crashed on notification types without web text | Fallback text plus an i18n completeness test | #40 |
| Account lockout by anyone knowing an email (SEC-07) | Limit per account and source IP; looser per-account cap | #32 |
| Every invalid webhook opened its own reconciliation case (SEC-12) | One case per IP per hour with an attempts count | #32 |
| Flaky browser test (team page) and a race in the chargeback integration test | Tests made deterministic | #41, #42 |

## 4. Pull requests and CI

Every Phase 9 PR was merged only after the single CI check "verify" passed (lint, typecheck, unit, PostgreSQL integration, browser tests on chromium, mobile-360, webkit and mobile-safari, production refusal check).

| PR | Title | Merged (UTC) | Commit |
| --- | --- | --- | --- |
| #31 | Suspended suppliers receive no payout (P0-01) | 2026-11-30 10:50 | ac632d2 |
| #32 | Security hardening | 2026-11-30 13:59 | eeff89b |
| #33 | Staff lifecycle | 2026-12-02 20:14 | 73d6b8a |
| #34 | Emergency controls and operational settings | 2026-12-02 20:51 | b54f492 |
| #35 | Sandbox chargebacks and supplier recoveries | 2026-12-02 21:17 | 9501c7c |
| #36 | Settlement reports and daily reconciliation | 2026-12-02 21:34 | 18f4e93 |
| #37 | Payment failure and recovery handling | 2026-12-02 22:03 | 410daab |
| #38 | Monthly supplier statements | 2026-12-02 22:23 | 5426817 |
| #39 | PO references, Buy again, bulk import, verified certificates | 2026-12-02 22:44 | 6a2aee9 |
| #40 | Partial shipments, production progress and returns | 2026-12-02 23:21 | 3186120 |
| #41 | Policies, acceptance, legal drafts, tax preparation | 2026-12-03 00:09 | 4e04cc0 |
| #42 | Operational alerts | 2026-12-03 00:43 | f7d9c4e |
| #43 | Supplier tools, certificates, order messaging, sourcing pilot, mailbox and scanner adapters, buyer dashboard | 2026-12-03 00:58 | c277e60 |
| #44 | Browser tests for the section 16 journeys, database-outage test, final documents | see `docs/IMPLEMENTATION_STATUS.md` | |

## 5. Test counts

See `docs/testing/test-results.md` for the real run of PR #44 (passed, failed, skipped, per suite) and `docs/testing/test-inventory.md` for the list of every test. A browser scenario run on four browser profiles is counted as **one** scenario.

## 6. Remaining security findings

| ID | Severity (audit) | Finding | State |
| --- | --- | --- | --- |
| SEC-01 | High | No production malware scanner | Code built (P9-22); hosting needs approval Q5 |
| SEC-03 | High | No backups or PITR on the planned free database | Procedure ready; paid database needs approval Q3 |
| SEC-09 | Medium | Database reachable from the internet (Vercel has no fixed IP) | Architecture limit; TLS, strong credentials, least-privilege role |
| SEC-10 | Medium | No off-platform alerting; short provider log retention | Partly addressed (P9-24): outside GitHub monitor built, off until you turn it on; email alerts need Q2; log retention unchanged |
| SEC-05 | Medium | Client IP behind Vercel unverified | Code ready; verify on staging |
| SEC-08 | Medium | Runtime uses the migration owner role | Hash chain built; apply least-privilege role in production |
| SEC-14 | Low | Personal data deletion not implemented | By design until the legal retention schedule |
| SEC-15 | Low | No CI security scanning beyond `pnpm audit` | Dependabot config committed; you switch on alerts in GitHub |
| SEC-16 | Info | Backup encryption at rest not verified | Check provider documentation before the pilot |
| SEC-17 | Info | No independent penetration test | Briefing ready; needs staging and Q14 |

Fixed in Phase 9: SEC-02, SEC-04 (sandbox), SEC-07, SEC-11, SEC-12, SEC-13, and SEC-06 (company two-step sign-in, Phase 9K, PR #45).
