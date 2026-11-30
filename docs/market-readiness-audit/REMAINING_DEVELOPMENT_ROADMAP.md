# Remaining development roadmap

**Audit date:** 2026-11-30, `main` at `194410a`. Contains only work that genuinely remains, or defects found by this audit. Effort is developer days for one experienced full-stack developer including tests and documentation; estimates, not quotes. "Order" is the recommended implementation sequence across all priorities. Users: **B** buyer, **S** supplier, **A** admin, **All**.

**Nothing in this roadmap starts until you approve it.** Items marked "Founder: yes" also need your decision or spending approval before that item starts.

## P0: critical launch blockers

| ID | Feature or issue | Users | Current status | Required work | Depends on | Effort | Extra cost | Founder | Professional | Acceptance criteria | Order |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P0-01 | Suspended or compliance-restricted suppliers stay payout-eligible (defect) | A, S | Defect | Add company-status blocker to `settlementBlockers`, re-check at proposal, confirmation, approval and submission; admin message | None | 1 | 0 | No | No | Integration test: suspend supplier with eligible orders, orders become HELD, no payout proposal, approval refused; reactivation restores eligibility | 1 |
| P0-02 | Production email route | All | Blocked (no approved provider) | Generalise SMTP adapter for authenticated SMTP (or wire the chosen provider), per-event EN/AR templates in P1-12, SPF/DKIM/DMARC guide | Your decision Q1; a sending domain | 1-2 | 0 to small (see costs) | **Yes** | No | Verification, reset and invitation emails delivered to real inboxes from staging-test addresses; bounces logged; production refusal satisfied | 4 |
| P0-03 | Production malware scanning | All | Sandbox only | ClamAV container on a Render paid service with persistent signature disk, authenticated scan endpoint, `FILE_SCANNER=live` adapter, timeouts and quarantine, health check | Your spending approval Q3 | 4-5 | Render compute (see costs) | **Yes** | No | EICAR and a real malware sample set quarantined; clean PDF, PNG and JPEG accepted; scanner outage refuses uploads (fails closed); production refusal satisfied | 5 |
| P0-04 | Production database with PITR, least-privilege roles and proven recovery | All | Render Free planned (staging only) | Paid Render PostgreSQL; separate migration and runtime roles; restore runbook; drill proving RPO 15 min and RTO 4 h; weekly logical export to a second store | Your spending approval Q2 | 3-4 | Render database (see costs) | **Yes** | No | Timed drill recorded: restored data within 15 minutes of target, service restored within 4 hours, `pnpm db:restore-check` passes | 6 |
| P0-05 | Licensed payment provider integration and supplier payout onboarding | All | Sandbox only; no adapter | Provider adapter (payments, hosted checkout, webhooks, refunds, transfers/payouts), provider-hosted supplier onboarding with status per workspace, settlement report import and daily reconciliation | Provider approval of your entity; C-23 and C-24 answered | 15-25 | Transaction fees | **Yes** | Lawyer (provider agreement) | Provider test mode: full journey incl. multi-supplier checkout, partial refund, payout, failed payout; reconciliation matches the ledger to the fil | 12 |
| P0-06 | Chargebacks and clawbacks | A, S | Missing | Chargeback case type and payment state, automatic hold, supplier liability per agreement, negative balance or recovery from future payouts, finance UI | Supplier agreement terms; provider event model | 4-6 | 0 | Yes (liability policy Q9) | Lawyer (agreement) | Sandbox chargeback before and after payout handled; ledger balanced; supplier notified | 7 |
| P0-07 | Legal documents in the app and user consent records | All | Missing (placeholder `dev-1`) | Versioned EN/AR pages for terms, buyer and supplier agreements, privacy, cookies, policies; acceptance per user and company with version and time; re-acceptance on change | Lawyer-approved texts | 2-3 | Legal fees (one-time) | **Yes** | **Lawyer** | Registration and company submission blocked without acceptance; history exportable | 13 |
| P0-08 | Binding tax invoices, credit notes and platform commission invoices | All | Drafts only | Sequential numbering per issuer, mandatory fields incl. TRN and Arabic, PDF, immutable issued documents, VAT on commission, approved partial-refund VAT method | Tax adviser approval; your VAT registration status | 6-10 | Tax adviser (one-time) | **Yes** | **Tax adviser** | Documents match adviser-approved samples for registered and unregistered suppliers; credit notes link to invoices; cannot be edited after issue | 14 |
| P0-09 | Vercel plan permitting commercial use and minute-level scheduling | All | Plan unknown | Configuration only on Pro; if staying on Hobby, a GitHub Actions schedule (5-minute minimum) and documentation | Your plan screenshots and decision Q4 | 0.5-1 | Possibly Vercel Pro | **Yes** | No | Scheduler heartbeat every minute visible on admin overview for 24 h | 3 |
| P0-10 | Monitoring, alerting and error capture within approved platforms | A | Partial | In-app error log, alert emails to on-call staff, GitHub Actions uptime check, task-health thresholds, security event alerts (repeated MFA failures, invalid webhooks) | P0-02 | 3-4 | 0 (Actions minutes) | No | No | Simulated failures (database down, scheduler stalled, error spike) raise an alert within 5 minutes | 8 |
| P0-11 | Independent penetration test and fixes | All | Not done | Scope, staging access, fix findings | Staging deployed | 3-5 (fixes) | One-time test fee | **Yes** | **Independent tester** | Report received; all High and Critical fixed or accepted by you in writing | 16 |
| P0-12 | Operational runbooks | A | Missing | Incident response, rollback, restore, key and secret rotation, payout operations, reconciliation, scanner outage | P0-04, P0-05 | 2-3 | 0 | No | No | Each runbook rehearsed once on staging | 15 |
| P0-13 | Private staging deployment and founder acceptance test | All | Ready, not deployed | Deploy per `docs/phase-8/founder-setup-guide.md` after your authorisation; smoke tests; restore drill on Render | Your plan screenshots and written authorisation | 1-2 | 0 within plan | **Yes** | No | All 45 checklist lines of the testing guide pass or are logged as defects | 2 |

## P1: essential commercial functionality

IDs P1-02 (payout onboarding) and P1-15 (buyer approvals) were folded into P0-05 and P2-04 during the audit, so they are not used.

| ID | Feature or issue | Users | Status | Required work | Depends on | Effort | Cost | Founder | Prof. | Acceptance criteria | Order |
|---|---|---|---|---|---|---|---|---|---|---|---|
| P1-01 | Corporate bank transfer payments | B | Missing | Provider bank-transfer method with automatic matching, or virtual account references; longer payment window | P0-05; provider support (C-23) | 3-5 | Provider fees | Yes | No | Transfer matched to checkout; late or partial transfers handled | 17 |
| P1-03 | Purchase-order reference | B | Missing | Optional PO number on checkout and quote acceptance; on order, invoice, emails, exports | None | 1-2 | 0 | No | No | PO visible to buyer, supplier and on documents | 9 |
| P1-04 | Partial shipments | B, S | Missing | Multiple shipments per order with item quantities; delivery verified when all delivered; dispute window from last delivery | None | 4-6 | 0 | Yes (window rule Q8) | No | Two-part delivery tested end to end incl. dispute on part | 18 |
| P1-05 | Production progress for made-to-order | B, S | Missing | Progress updates (stage, date, note, optional photo) on PROCESSING orders; notifications | Scanner for photos | 2-3 | 0 | No | No | Buyer sees timeline; updates audited | 19 |
| P1-06 | Repeat order | B | Missing | "Buy again" re-adds available SKUs at current prices | None | 1-2 | 0 | No | No | Unavailable items reported; prices re-quoted by server | 20 |
| P1-07 | Supplier statements | S | Missing | Monthly statement (sales, commission, VAT on commission, refunds, payouts), CSV and PDF | P0-08 for VAT lines | 3-4 | 0 | No | Tax adviser (format) | Statement totals reconcile to ledger | 21 |
| P1-08 | Supplier sales analytics | S | Missing | Views, RFQs received, quote win rate, revenue by month and product | None | 2-3 | 0 | No | No | Figures computed from live data, never hardcoded | 22 |
| P1-09 | Bulk product upload | S | Missing | CSV template, validation report, draft creation, moderation queue | None | 5-7 | 0 | No | No | 500-row file imports with row-level errors; nothing published without review | 23 |
| P1-10 | Staff lifecycle in the portal | A | Partial (CLI) | Invite staff, forced TOTP enrolment, deactivate, MFA reset with second super-admin approval, user lock | None | 3-4 | 0 | No | No | No terminal access needed to onboard or offboard staff | 10 |
| P1-11 | Emergency operational switches | A | Missing | Database-backed switches: pause checkout, payouts, registrations, RFQ publishing; dual control to resume payouts; banner to users | None | 2-3 | 0 | No | No | Each switch takes effect within one minute without redeploy; audited | 11 |
| P1-12 | Per-event bilingual emails | All | Generic `activity` template | Templates for orders, payments, dispatch, delivery, disputes, refunds, payouts, support, security (F03 list) | P0-02 | 3-4 | 0 | No | Arabic reviewer | Every listed event renders EN and AR in the mail catcher | 24 |
| P1-13 | PDF commercial documents | B, S | Missing | PDF for invoices, credit notes, statements, order summaries with PO | P0-08 | 3-5 | 0 | No | No | PDFs match approved templates in EN/AR | 25 |
| P1-14 | Verified capabilities and certifications | B, S | Self-declared | Certificate upload, expiry, admin verification, badge | Scanner | 3 | 0 | No | No | Only admin-verified certificates show a badge | 26 |
| P1-16 | Order-linked messaging | B, S | Missing | Conversation per order, visible to support in disputes | None | 2 | 0 | No | No | Messages from order page; tenant isolation tests | 27 |
| P1-17 | Browser tests for API-only features | All | Gap | Playwright tests for counteroffers, samples, cancellations, delivery, data rights, holds, payout run, commission | None | 4-5 | 0 | No | No | Tests run in all four CI profiles | 28 |
| P1-18 | Client IP and database role hardening | All | Unverified | Verify proxy headers on Vercel, set trust hops, integration test; least-privilege runtime role | Staging deployed | 1-2 | 0 | No | No | IP limits work per client on staging; runtime role cannot alter triggers | 29 |
| P1-19 | Optional two-factor sign-in for company users | B, S | Missing | TOTP for company accounts, required for owners and finance roles if you choose | None | 3 | 0 | Yes (mandatory or optional) | No | Enrol, sign in, recovery, admin reset | 30 |
| P1-20 | GitHub security scanning | All | Missing | Dependabot alerts, secret scanning, CodeQL if included in your plan | None | 0.5 | 0 | No | No | Alerts enabled; no open High | 31 |

## P2: operational improvements

| ID | Feature or issue | Users | Effort | Cost | Founder | Notes |
|---|---|---|---|---|---|---|
| P2-01 | Policy settings page (tax mode display, payout weekday and time, dispute window, reservation minutes, feature flags) with history | A | 3 | 0 | No | Replaces redeploys for non-secret settings |
| P2-02 | Fraud signals: velocity, duplicate accounts and bank details, mismatched licence data, new-supplier first-payout review | A | 4-6 | 0 | No | Feeds existing FRAUD holds |
| P2-03 | Retention deletion after legal approval; individual data-subject request queue | A | 3-4 | 0 | Yes | Legal schedule first |
| P2-04 | Buyer approval workflow and spend limits (D10) | B | 5-7 | 0 | Yes (D10) | |
| P2-05 | Structured custom-manufacturing specifications | B, S | 3-5 | 0 | No | Artwork, packaging, tolerances |
| P2-06 | Progressive login delay and failed-login alerts | All | 1 | 0 | No | SEC-07 |
| P2-07 | Tamper-evident audit log (hash chain) and scheduled export | A | 2 | 0 | No | SEC-08 |
| P2-08 | Supplier performance indicators | B, S | 3 | 0 | No | Response time, on-time dispatch, dispute rate |
| P2-09 | Delivery SLA alerts and failed-delivery shipment state | B, S, A | 2 | 0 | No | |
| P2-10 | Return-shipment tracking in disputes | B, S | 2-3 | 0 | No | |
| P2-11 | Finance summaries for large volumes (summary tables) and VAT report | A | 3-4 | 0 | No | |
| P2-12 | Load test at pilot-plus scale on production configuration | All | 2 | 0 | No | Needs staging or production |
| P2-13 | Firefox and real-device test runs | All | 1-2 | 0 | No | |

## P3: future enhancements

Milestone and deposit payments (D13), supplier premium plans and promoted listings (`FEATURE_SUBSCRIPTIONS`), realtime messaging, logistics partner integrations, ERP and accounting exports, saved searches and alerts, native mobile apps (D01), international suppliers and multi-currency, trade credit, e-invoicing integration via an Accredited Service Provider (may become P0 depending on the tax adviser's view of timing and scope).

## Effort summary

| Priority | Code effort (developer days) | Main external dependencies |
|---|---|---|
| P0 | about 45 to 70 | Provider approval, lawyer, tax adviser, penetration tester, your spending approvals |
| P1 | about 45 to 64 | Provider for bank transfer |
| P2 | about 34 to 44 | Legal retention schedule |

For one developer full time, P0 plus P1 (about 90 to 135 developer days) is roughly 4.5 to 6.5 months; with two developers about 2.5 to 3.5 months. **External lead times (provider underwriting, legal and tax review) often take longer than the code and should start immediately.**
