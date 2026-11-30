# Functionality audit

**Audit date:** 2026-11-30 (UTC). **Source of truth:** `main` at `194410a` (PR #29), which includes all code through PR #28 (`d1fc621`). UX/UI, branding, name and logo are out of scope.

**Method.** Every feature was checked in the code (Prisma schema `packages/db/prisma/schema.prisma`, 83 models and 24 migrations; 15 API controllers under `apps/api/src`; 97 web pages under `apps/web/src/app/[locale]`; worker tasks in `apps/worker/src/tasks.ts`) and against the tests that actually ran on 2026-11-30 (see [TESTING_AND_QA_AUDIT.md](TESTING_AND_QA_AUDIT.md)). A feature is "Fully functional and verified" only when the code path exists end to end (database, API with permission checks, UI) **and** an automated test exercised it on 2026-11-30. Nothing was verified on Vercel, Render or with a real payment, email or scanning provider, because none is deployed or connected.

## Status key

| Code | Status |
|---|---|
| **FV** | Fully functional and verified (in the local sandbox) |
| **IT** | Implemented but insufficiently tested (for example API tests only, no browser test, or no failure-path test) |
| **PF** | Partially functional |
| **SB** | Sandbox functionality only (works with the labelled sandbox adapter; no production adapter exists) |
| **FE** | Frontend implemented but backend incomplete |
| **BE** | Backend implemented but frontend incomplete |
| **MI** | Missing entirely |
| **INF** | Blocked by infrastructure |
| **EXT** | Blocked by external provider |
| **LEG** | Blocked by legal or regulatory approval |
| **OPT** | Optional future enhancement |

Effort is in developer days for one experienced full-stack developer, including tests, and is an estimate, not a quote. "Cost" means extra money beyond the five approved platforms' current subscriptions. "Founder" means your decision or action is needed.

## Important context before reading the tables

1. **"Works in the sandbox" is not "works commercially".** Three production integrations do not exist in the code at all: a live payment adapter (`apps/api/src/bootstrap.ts:19` refuses `PAYMENT_MODE=live`), a live malware scanner (`apps/api/src/files/scanner.service.ts:20` refuses `FILE_SCANNER=live`), and an allowed live email route (the only live email adapter is Resend, `apps/worker/src/resend.ts`, and Resend is no longer an approved platform). The production build was started on 2026-11-30 with sandbox settings and refused to start, listing 13 problems, which is correct fail-closed behaviour.
2. Because company verification needs uploaded documents (decision A08) and every upload must pass a scanner, **no real company can be verified in production until a scanner exists**. Because email verification is mandatory (A07), **no real user can register until an email route exists**. These two gaps block every user type, not only payments.
3. Several features added in Phase 8 (counteroffers, sample requests, buyer cancellation, supplier cancellation, delivery options, data rights, holds, scheduled payout runs, credit-note drafts) are covered by API integration tests against PostgreSQL but have **no browser test**. They are marked IT, not FV.

## Shared foundations

| Feature | Status | Works | Does not work / remains | Launch essential | Commercial reason | Dependencies | Effort | Cost | Founder |
|---|---|---|---|---|---|---|---|---|---|
| Registration, login, sessions (Argon2id, PostgreSQL sessions) | FV | Register, login, logout, session list and revoke, password change (`apps/api/src/auth/*`; `auth.int.test.ts`, `auth.spec.ts`) | No optional MFA for company users; no breached-password check | Yes | Account security | None | 3 (optional MFA) | 0 | No |
| Email verification and password reset | SB | Tokens, expiry, rate limits, mail catcher in EN/AR; tested in browser | **No allowed production email route** (Resend removed by your 2026-11-29 restriction) | Yes | Nobody can register without it (A07) | Email route decision | 1-2 after decision | Depends on route | **Yes** |
| Company onboarding and verification | SB | Draft, submit, documents, admin review, approve/reject/needs-info, renewal (`companies.service.ts`, `verification-journey.spec.ts`) | Document upload needs a scanner; production has none (C-22) | Yes | Verified-business promise | Scanner (P0-03) | 0 code here | Scanner hosting | Yes (cost) |
| Trade licence expiry and renewal | IT | Daily `licence.expiry` task: reminders, then `SUSPENDED/LICENCE_EXPIRED` (`apps/worker/src/jobs.ts:168`); renewal submission | No browser test of expiry; reminder emails depend on email route | Yes | Compliance | Email route | 1 (tests) | 0 | No |
| Workspaces and roles (buyer: owner, procurement, finance, viewer; seller: owner, sales, warehouse, finance) | FV | Matrix in `packages/contracts/src/permissions.ts`, enforced server side; tested (`team-isolation.int.test.ts`, `access-control.spec.ts`) | No custom roles, no spend limits (D10 open) | Yes | Teams | None | - | 0 | No |
| Team invitations | FV | Invite, accept, revoke, role change, last-owner protection (`team.spec.ts`) | Invitation email needs email route | Yes | Teams | Email route | 0 | 0 | No |
| In-app notifications | FV | Notification centre, preferences, read state (`apps/api/src/rfq/rfq.controller.ts` notifications) | Polling only, no realtime | Yes | Responsiveness | None | - | 0 | No |
| Email notifications | PF | 15 templates (`apps/worker/src/email-templates.ts`) for account, verification, licence, moderation; everything else uses one generic `activity` template | Order, payment, dispute, refund, payout and support emails are generic, not the per-event EN/AR templates listed in F03; nothing is sent in production | Yes | Buyers and suppliers act on emails | Email route | 3-4 | 0 | No |
| Messaging | IT | Buyer-supplier conversations, attachments, read receipts (`workspaces/:ws/conversations`) | Conversations link to RFQs only, not to orders; no off-platform contact detection; attachments need scanner in production | Yes | Negotiation | Scanner | 2 (order link) | 0 | No |
| Support tickets | FV | Ticket lifecycle, limits (10 open per company), urgent bypass, auto-close after 7 days (`operations.spec.ts`, `operations.int.test.ts`) | No SLA timers, no canned replies | Yes | Customer care | None | - | 0 | No |
| Account closure and data rights | IT | Company data export, closure request with blockers, legal holds, admin decision (`data-rights.int.test.ts`) | No browser test; personal-data deletion after retention is refused by design (`RETENTION_DELETION_ENABLED` refused) | Yes | PDPL obligations | Legal retention policy | 2 (tests) + 3 (deletion after approval) | Legal fees | **Yes** |
| Terms, privacy and cookie pages; user consent | MI | Company submission records `terms_version` = `dev-1` (`packages/contracts/src/companies.ts:168`) | No terms, privacy or cookie pages; no user-level consent record; no legal drafts in the repository (F11 asked for 12 drafts) | Yes | Legal basis for every transaction | Lawyer | 2-3 code | Legal fees | **Yes** |

## Buyer features

See [BUYER_GAP_ANALYSIS.md](BUYER_GAP_ANALYSIS.md) for the full journey and missing expectations.

| Feature | Status | Works | Does not work / remains | Essential | Effort | Cost | Founder |
|---|---|---|---|---|---|---|---|
| Marketplace home, categories, search, filters, suggestions | FV | Approved listings only; trigram search (`pg_trgm` index `product_versions_search_trgm`); filters; guest browsing without prices (`marketplace.spec.ts`) | Search relevance untested beyond small seed; Arabic search uses the same trigram text | Yes | - | 0 | No |
| Supplier discovery and storefronts | FV | Supplier list and storefront pages, reviews tab | Capability fields are self-declared (see supplier audit) | Yes | - | 0 | No |
| Product details, MOQ, price tiers, lead times | FV | SKUs with MOQ and order increments, tiered prices in fils, lead-time range, sample flag | - | Yes | - | 0 | No |
| Compare, saved products and suppliers, recently viewed | FV | `marketplace.spec.ts` (save and compare) | - | No | - | 0 | No |
| RFQs (public "matching suppliers" and private invited) | FV | Create, publish, invite, attachments, expiry (`rfq.spec.ts`, `rfq.int.test.ts`) | - | Yes | - | 0 | No |
| Quote comparison | FV | Side-by-side comparison page | - | Yes | - | 0 | No |
| Structured counteroffers (max 3 rounds) | IT | `quote_counteroffers`, round limit, version comparison (P8-20; `rfq.int.test.ts`) | No browser test | Yes | 1 | 0 | No |
| Sample requests | IT | RFQ type SAMPLE, free/paid/unavailable, free-sample fulfilment record (P8-21, P8-26) | No browser test | Yes | 1 | 0 | No |
| Custom manufacturing, private and white label | PF | Flags on storefront and product (`private_label`, `white_label`); requests go through RFQs | No structured specification fields (artwork, packaging, tolerances), no production milestones, no staged payments (D13 open) | Partly | 3-5 | 0 | Yes (D13) |
| Cart and multi-supplier checkout | SB | Cart groups by supplier; one checkout creates one order per supplier; 15-minute reservations; idempotent pay; concurrency test for last unit (`commerce.int.test.ts`, `checkout.spec.ts`) | One payment split across suppliers depends on the provider (C-24 open) | Yes | 0 (code) | Provider | Yes |
| Payment methods | SB | Sandbox hosted page: success, decline, retry | No card, Apple Pay or corporate bank transfer adapter (C-23 open); no provider account | Yes | in P0-05 | Provider fees | **Yes** |
| Purchase orders (buyer PO number and document) | MI | - | No PO reference field, no PO document | Important | 1-2 | 0 | No |
| Delivery options and collection | IT | Per-emirate fees and days, buyer collection (P8-18; `delivery-options.int.test.ts`) | No browser test; no courier integration (not required at launch) | Yes | 1 | 0 | No |
| Order management and tracking | FV | Order list and detail, carrier and tracking code, proof of dispatch and delivery | One shipment per order only (`shipments.order_id` is unique): no partial shipments | Yes | 4-6 (partial) | 0 | No |
| Repeat purchase | MI | - | No "buy again" or saved order templates | Important (3 months) | 1-2 | 0 | No |
| Buyer cancellation request | IT | Before dispatch; ready stock to finance refund review; custom orders to supplier (P8-19; `buyer-cancellation.int.test.ts`) | No browser test | Yes | 1 | 0 | No |
| Returns, refunds, disputes | SB | Disputes with evidence, admin proposals, partial and full refunds with dual approval, proof review (`checkout.spec.ts` Phase 5 journey, `fulfilment.int.test.ts`) | Refunds only reach the sandbox provider; no physical return logistics (return shipment tracking) | Yes | 2-3 (return shipment) | 0 | No |
| Reviews | FV | After COMPLETED only, one per order, anonymised label, admin hide | - | Yes | - | 0 | No |
| Monthly spend analytics | IT | Last 12 months in AED (P8-23) | No browser test; no category or supplier breakdown export | No | 1 | 0 | No |
| Invoices and credit notes | LEG | Non-binding drafts marked "not a tax invoice" (P8-11, P8-25) | No numbered tax invoice, no PDF, no binding credit note; needs tax adviser | Yes | 6-10 | Tax adviser | **Yes** |
| Buyer team approvals and spend limits | MI | - | D10 deferred to phase 2 | Important for larger buyers | 5-7 | 0 | Yes |

## Supplier features

See [SUPPLIER_GAP_ANALYSIS.md](SUPPLIER_GAP_ANALYSIS.md).

| Feature | Status | Works | Does not work / remains | Essential | Effort | Cost | Founder |
|---|---|---|---|---|---|---|---|
| Registration, eligibility, verification | SB | Business types incl. manufacturer and factory; A10 eligibility; review | Needs scanner and email in production | Yes | 0 | Scanner | Yes |
| Storefront, capabilities, factory info | PF | Storefront with media, capacity text, certifications JSON, private/white label, samples flags (`schema.prisma:643-651`) | Capacity and certifications are free text, never verified; no factory audit evidence or verified badge | Yes (basic) | 3 | 0 | No |
| Product listings, variants/SKUs, media, moderation | FV | Draft, submit, admin review, versioning with live previous version (A11), suspend/restore (`catalog.int.test.ts`, `marketplace.spec.ts`) | Media uploads need scanner in production (images are re-encoded with `sharp`) | Yes | 0 | Scanner | No |
| Pricing tiers, MOQ, inventory, availability | FV | Tiers, MOQ, increments, stock movements, low-stock threshold | - | Yes | - | 0 | No |
| Bulk product upload | MI | - | No CSV/Excel import or API | Important for suppliers with large catalogues | 5-7 | 0 | No |
| RFQ inbox, quotation, revisions | FV | Inbox, quote drafts, versions, withdrawal (`rfq.spec.ts`) | - | Yes | - | 0 | No |
| Order processing, dispatch, collection, proof | IT | Process, dispatch with proof, collection, delivery proof (C-10) | Dispatch proof and collection have API tests only | Yes | 1 | 0 | No |
| Production progress | MI | Only CONFIRMED and PROCESSING states | No milestones or progress updates for made-to-order | Important | 2-3 | 0 | No |
| Partial shipments | MI | - | One shipment per order | Important | 4-6 | 0 | No |
| Supplier cancellation | IT | Finance-approved full refund before dispatch (P8-14; `order-policies.int.test.ts`) | No browser test | Yes | 1 | 0 | No |
| Finance dashboard, commission, balances, eligibility | SB | Commission snapshot per order, settlement states, seller finance page (`settlement.service.ts:581`) | Balances are internal ledger figures; nothing reaches a bank | Yes | in P0-05 | Provider | Yes |
| Payout account onboarding | MI | - | No connected-account or bank-detail onboarding anywhere in the code | Yes for real money | in P0-05 | Provider | Yes |
| Payout history | SB | Payout list and states | Sandbox only | Yes | - | - | - |
| Financial statements | MI | - | No monthly statement or downloadable report for suppliers | Yes (tax and trust) | 3-4 | 0 | No |
| Sales analytics | MI | Overview counts only | No sales trend, top products, conversion | 3 months | 2-3 | 0 | No |
| Commission invoices from the platform | LEG | Drafts only | Binding platform invoice for commission needs tax approval | Yes | in P0-08 | Tax adviser | Yes |

## Administrator features

See [ADMIN_GAP_ANALYSIS.md](ADMIN_GAP_ANALYSIS.md).

| Feature | Status | Works | Does not work / remains | Essential | Effort | Cost | Founder |
|---|---|---|---|---|---|---|---|
| Admin login, mandatory TOTP, recovery codes, separate origin | FV | `admin-security.int.test.ts`, `auth.spec.ts` | - | Yes | - | 0 | No |
| Staff accounts | PF | Role changes in the portal (`POST admin/staff/:id/roles`) | **Creating an admin needs a developer CLI** (`apps/api/src/cli/create-admin.ts`); no deactivation; **no MFA reset for a lost phone** | Yes | 3 | 0 | No |
| Verification, licence approval and renewal | FV | Queue, case, decision, renewal | Needs scanner for real documents | Yes | 0 | Scanner | No |
| Company suspension and reactivation | PF | Works (`admin.service.ts:417`) | **Defect:** suspension does not hold payouts: `settlementBlockers` (`packages/db/src/financial-policy.ts:217`) ignores company status, so a supplier suspended for compliance keeps becoming payout-eligible unless finance places holds by hand | Yes | 0.5-1 | 0 | No |
| User management | PF | Search, revoke sessions | Cannot suspend or lock an individual user | Yes | 1 | 0 | No |
| Product moderation, storefronts, categories, restricted terms, featured | FV | `catalog.int.test.ts`, admin catalog pages | Restricted-product policy not legally approved (D14) | Yes | 0 | Legal | Yes |
| RFQ oversight | FV | List, detail, hide/unhide | - | Yes | - | 0 | No |
| Order management | PF | Read-only order list and detail | Admin cannot act on an order directly (by design, actions go through refunds, disputes and holds) | Yes | - | 0 | No |
| Ledger, reconciliation cases, finance summary | SB | Balanced double-entry ledger enforced by a deferred database trigger, append-only (`migrations/20261130000000_phase4_checkout_orders/migration.sql:351-374`) | No reconciliation against provider settlement reports | Yes | in P0-05 | Provider | No |
| Commission configuration | IT | Versioned policy, FINANCE_APPROVER + TOTP, 30-day notice (P8-6, P8-16) | No browser test | Yes | 1 | 0 | No |
| Refunds and payouts with dual approval | SB | Proposal, confirmation, second approver, sandbox submit (`fulfilment.int.test.ts`) | Sandbox only; failed payouts reopen eligibility and open a case | Yes | in P0-05 | Provider | Yes |
| Holds (compliance, fraud, reconciliation, investigation, proof review) | IT | Place and release with reason (P8-4) | Manual only; no automatic fraud signals | Yes | - | 0 | No |
| Chargebacks | MI | No `chargeback` concept anywhere in the code or schema | Card disputes from the bank cannot be recorded, held or recovered | Yes for card payments | 4-6 | 0 | No |
| Fraud detection | MI | Manual holds only | No rules (velocity, duplicate accounts, mismatched details) | 3 months | 4-6 | 0 | No |
| Disputes, proof review | SB | Full dispute workflow (`checkout.spec.ts`) | - | Yes | - | 0 | No |
| Support desk | FV | `operations.spec.ts` | - | Yes | - | 0 | No |
| Tax configuration | PF | Environment variables `TAX_TREATMENT`, `TAX_STANDARD_BPS`, `TAX_APPROVAL_REFERENCE`; VAT status confirmed per company | Not editable in the portal; needs redeploy | Yes | 2 | 0 | No |
| Financial and compliance reporting, exports | IT | Scoped exports with step-up, 24-hour retention (T41 browser test for finance) | No scheduled reports, no VAT report | Yes | 3 | 0 | No |
| Audit logs | FV | Append-only table with triggers; admin viewer | Not tamper-evident against the database owner (see security audit) | Yes | 2 | 0 | No |
| Data retention and legal holds | PF | Report-only retention task; legal holds | Deletion refused until legal approval | Yes | 3 after approval | Legal | Yes |
| System settings and feature flags | MI | Only environment variables (`TRADING_ENABLED`, etc.) | No portal settings; every change needs a redeploy by a developer | Important | 3-4 | 0 | No |
| Platform monitoring | PF | Admin overview shows background task health; `/health/ready` | No alerting, no error tracking, short log retention on Vercel | Yes | 3-4 | Possibly Vercel Pro | Yes |
| Emergency controls | MI | Only redeploy with changed environment variables | No portal switch to pause checkout, payouts or registrations | Yes | 2-3 | 0 | No |

## Totals by status (features in the tables above, counted once each)

| Status | Count |
|---|---|
| FV Fully functional and verified (local sandbox) | 22 |
| IT Implemented but insufficiently tested | 13 |
| PF Partially functional | 10 |
| SB Sandbox only | 11 |
| FE / BE | 0 found (every API endpoint path was searched for in the web app and has a calling page) |
| MI Missing entirely | 14 |
| LEG Blocked by legal or tax approval (primary status) | 2 (tax invoices and credit notes; platform commission invoices) |
| EXT / INF as primary status | 0; they appear as the reason behind the SB items (no payment, email or scanner provider; no production database) |
| Total | 72 |

These counts are a summary of this audit's own tables, not a measure of effort: one missing item (the payment provider integration) is larger than many verified ones.
