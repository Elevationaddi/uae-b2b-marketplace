# Founder decisions of 28 November 2026 compared with the current implementation

**Date:** 2026-11-28 (UTC). **Scope:** every founder decision in the Phase 8 brief compared with the code on `main` at 2ccd947 (Phases 0–7).

**Rule followed:** financial logic and approved security requirements are **not changed silently**. Every conflict below is recorded and assigned to a Phase 8 workstream. Nothing in Phase 8A changes application behaviour.

Severity levels:
- **Blocking:** must change before any live money moves.
- **Required:** must change before the pilot (8G).
- **Minor:** copy or default value.

## Reconciled counts (2026-11-29)

24 conflicts were recorded (C-01 to C-24). Each is counted once:

| Status | Count | IDs |
|---|---|---|
| **Fully resolved** in code | **15** | C-01, C-02, C-03, C-05, C-06, C-07, C-10, C-12, C-13, C-14, C-16, C-17, C-18, C-20, C-21 |
| **Partly resolved** (code done; an external approval or live provider is still needed) | **5** | C-04 (live provider balance check), C-08 (tax rules need professional approval), C-09 (binding invoices and credit notes), C-11 (return-policy text needs legal review), C-19 (deletion after retention needs legal advice) |
| **Not applicable** (no conflict found) | **1** | C-15 |
| **Open** | **3** | C-22 (production malware scanner, launch blocker), C-23 and C-24 (payment provider questions) |
| **Total** | **24** | |

Earlier reports said "22 of 24 fixed"; that figure counted partly resolved items as fixed and C-15 as fixed. The table above replaces it. C-21 was redefined when Azure was rejected: the requirement became private Vercel Blob, which is built.

## Progress (code changes)
| ID | Status | Notes |
|---|---|---|
| C-01 | **Fixed in code** | Eligibility only after verified delivery and the end of the window; blockers listed in P8-2. |
| C-02 | **Fixed in code** | Window from verified delivery (P8-1), stored per order, shown to buyers and suppliers. |
| C-03 | **Fixed in code** | Auto-completion sweep and order holds (P8-3, P8-4). |
| C-04 | **Fixed in code (sandbox)** | Weekly run, one live payout per supplier per week, approval re-checks orders and the balance (P8-5). Live provider balance check is a launch blocker until a live adapter exists. |
| C-05 | **Fixed in code** | Versioned commission policy with step-up and audit (P8-6). |
| C-06 | **Fixed in code** | Refund split and merchandise-only commission reversal (P8-7). |
| C-08 | **Fixed in code (tax rules still need professional approval)** | `TAX_TREATMENT` setting; supplier VAT status declared by the company and confirmed by compliance; per-supplier VAT on checkout, recorded on each order; quotes checked against the status (P8-9, P8-10). Production refuses to start without `TAX_TREATMENT=supplier_status` and `TAX_APPROVAL_REFERENCE`. |
| C-09 | **Partly fixed** | Non-binding invoice drafts (supplier and buyer TRN, tax rule, commission draft with VAT pending advice) for buyer, seller and admin (P8-11), with credit-note drafts for succeeded refunds (P8-25). Binding invoices, numbering, binding credit notes and statements stay disabled until the tax rules are approved. |
| C-12 | **Fixed in code** | Public label "Verified business buyer" / "مشترٍ تجاري موثّق"; admins already see the buyer company. |
| C-13 | **Fixed in code** | The quote form defaults to 7 days; the supplier can change it (maximum 90). |
| C-16 | **Fixed in code** | Resolved tickets close automatically after 7 days without a customer response (P8-13). |
| C-17 | **Fixed in code** | 10 open tickets per company, admin exceptions, urgent categories never blocked (P8-13). |
| C-07 | **Fixed in code** | Suppliers cancel a paid, undispatched order with a reason; this requests a full refund that finance approves; the order is cancelled when the refund succeeds (P8-14). |
| C-11 | **Fixed in code (policy text needs legal review)** | Bilingual storefront return policy shown at checkout and snapshotted on each order (P8-14). Customised-goods exclusions are left to each supplier's policy text. |
| C-10 | **Fixed in code** | Per-emirate fees and days, free buyer collection with instructions revealed after payment, method choice at checkout, method and terms snapshotted per order, quote orders use quote terms, optional proof of dispatch (P8-18). |
| C-14 | **Fixed in code** | Structured counteroffers, at most 3 rounds per quote, version comparison, latest-only acceptance (P8-20). |
| C-20, C-21 | **Fixed in code (PR #21; nothing deployed)** | Protected staging profile, mail catcher, PostgreSQL fallback for Redis, Vercel API entry and Vercel Blob driver (P8-17, `docs/phase-8/staging.md`). Staging password extended to every API route (P8-26). |
| C-18 | **Fixed in code** (P8-24) | Compliance exports; verification-case export integration test covers permissions, scope, download, expiry, audit and hidden fields (P8-26). |
| C-19 | **Partly fixed** (P8-24, P8-26) | Data export, closure and legal hold; every closure blocker has an integration test, including the new pending refunds and payouts blocker. Personal-data deletion after retention waits for legal advice. |
| C-22 to C-24 | Open | C-22 stays a launch blocker; C-23, C-24 are provider questions. |

## Money, payouts and order completion

| ID | Founder decision | Current implementation | Severity | Workstream |
|---|---|---|---|---|
| C-01 | Payouts become eligible only after the 14-day dispute window. Payout eligibility is kept separate from order completion. | An order becomes payout `ELIGIBLE` as soon as it is `COMPLETED` (`packages/db/src/settlement.ts`, `recomputeSettlement`). A supplier can therefore be paid inside the dispute window, and after that payout disputes are refused (P5-3). | Blocking | 8C/8E |
| C-02 | The dispute window is 14 days after **verified delivery**. Buyer confirmation does not waive the remaining period. | The window is 14 days after the buyer confirms receipt (`completedAt`, `apps/api/src/fulfilment/fulfilment-common.ts`). There is no window before confirmation, and "verified delivery" is not defined in data. | Blocking | 8E |
| C-03 | Orders complete automatically after the window, provided four conditions hold: delivery evidence exists, there are no open disputes, there are no fraud or compliance holds, and there are no pending refund or payment investigations. | There is no automatic completion (P5-2). Proof of delivery is optional (P5-1). There is no fraud, compliance or investigation hold on orders; only company suspension and dispute holds exist. | Blocking | 8E |
| C-04 | Payouts follow a weekly schedule, with dual finance approval and provider reconciliation. No payout is made when available provider balance is insufficient. | Payouts are requested manually at any time and dual-approved, with no schedule (P5-5). There is no check against the provider's available balance, because the sandbox adapter has no balance. | Blocking | 8C |
| C-05 | The commission rate is configurable through a restricted admin setting. The policy and rate are recorded against each order. | The rate comes from the `COMMISSION_BPS` environment variable. `checkouts.commission_bps` and `orders.commission_fils` are stored per order, so history is already protected. However, there is no admin setting, no audited change history and no policy version identifier. | Required | 8E |
| C-06 | Commission is reversed proportionately when **merchandise** is refunded. | Each refund reverses commission pro rata of the **order total**, which includes delivery and VAT (`packages/db/src/settlement.ts`, P5-4). A refund of the delivery charge only therefore reverses some commission. Refunds do not record which amount (merchandise, delivery or tax) they cover. | Blocking | 8E |
| C-07 | Supplier cancellation of an unfulfilled order requires the appropriate refund. Partial refunds go to the original payment method where possible. | Suppliers cannot cancel a paid order. Only a finance refund of an unshipped order cancels it (P5-4). Partial refunds exist. The sandbox adapter models refunds to the original payment. | Required | 8C/8E |

## Tax and invoices (D06)

| ID | Founder decision | Current implementation | Severity | Workstream |
|---|---|---|---|---|
| C-08 | Disclosed marketplace intermediary: suppliers issue merchandise invoices and the platform invoices suppliers for commission. The platform never charges VAT for an unregistered supplier. VAT treatment is not hardcoded. | Catalogue orders always apply the `STANDARD` rate (`TAX_STANDARD_BPS`) to merchandise plus delivery (P4-2), whatever the supplier's VAT registration. `companies.trn` exists but is optional and not used. Quotes let the supplier choose STANDARD, ZERO_RATED or EXEMPT (P3-3). | Blocking (before tax activation) | 8E |
| C-09 | Invoice downloads, credit notes, transaction statements, tax and invoice snapshots, and supplier TRNs. | None of these exist. Orders keep a `tax_rule` snapshot per checkout, but no invoice documents or numbering. | Required | 8E |

## Delivery and returns (D07, D08)

| ID | Founder decision | Current implementation | Severity | Workstream |
|---|---|---|---|---|
| C-10 | Delivery options: supplier-arranged, courier, buyer collection, custom terms and order-specific charges. Tracking, proof of dispatch and proof of delivery are recorded. Charges and lead times are disclosed before payment. | Each supplier has one flat delivery fee per order plus emirates served and typical days (P4-1). Quotes carry their own shipping. Carrier, tracking and optional proof of delivery are recorded (P5-1). There is no buyer collection option, no proof of dispatch and no required delivery evidence. | Required | 8E |
| C-11 | Change-of-mind returns follow the seller's disclosed return policy. Customised goods are generally excluded. | Sellers have no return policy field. Disputes cover damaged, wrong, short, quality and not-received cases. | Required | 8E |

## Reviews, RFQs and quotes (P3, P5-6)

| ID | Founder decision | Current implementation | Severity | Workstream |
|---|---|---|---|---|
| C-12 | Public label is "verified business buyer". Admins can see the identity. | The label is "Verified buyer" / "مشترٍ موثق". Compliance can hide reviews. The other rules match: completed orders only, one review per order, no edits. | Minor | 8E |
| C-13 | Quote validity defaults to 7 days and is configurable by the supplier. | The quote form defaults to 14 days (`apps/web/src/components/quote-form.tsx`). The maximum is 90 days (P3-2). | Minor | 8E |
| C-14 | Counteroffers, quotation revisions and auditable acceptance. | The buyer can ask for a revision and the supplier submits a new version. Acceptance is auditable and tied to an exact version. There is no structured buyer counteroffer (price or quantity); buyers can only use the message thread. | Required | 8E |
| C-15 | Public RFQs reach eligible verified suppliers in relevant categories. Private RFQs go to invited suppliers. Quotes are confidential. | This matches P3-1 and P3-7. **No conflict.** | — | — |

## Support, exports and data rights (P6, D09)

| ID | Founder decision | Current implementation | Severity | Workstream |
|---|---|---|---|---|
| C-16 | Resolved tickets close automatically after 7 days without a customer response. | Resolved tickets never close automatically (P6-2). | Required | 8E |
| C-17 | At most 10 open tickets per **company**, with admin exceptions. Urgent financial, security or compliance cases are never blocked. | The limit is 20 live tickets per **workspace** (P6-1). There are no admin exceptions and no urgent category that bypasses the limit. | Required | 8E |
| C-18 | Compliance roles may export verification and compliance records. Support exports only support records. | Compliance cannot export at all (P6-4). Support can export its own assigned disputes and tickets. **Question for founder:** do disputes count as support records? | Required | 8E |
| C-19 | Account closure, data access, export, deletion and legal hold workflows. | Only a report-only retention job exists (A13). Company closure is not built (`apps/worker/src/jobs.ts`). | Required | 8E/8F |

## Platform and infrastructure

| ID | Founder decision | Current implementation | Severity | Workstream |
|---|---|---|---|---|
| C-20 | Staging environment kept in sandbox mode. | `NODE_ENV=production` refuses to start without live email, a live scanner and a non-mock payment mode. That rule is correct for production, but it means a staging build cannot run with sandbox adapters. **Proposal:** add an `APP_ENV=staging` profile. It keeps every production hardening rule (HTTPS, strong secrets, separate admin host, no rate-limit scaling) and allows only the labelled sandbox adapters. Production rules stay unchanged. | Required | 8B |
| C-21 | Azure Blob Storage. | File storage uses the S3 API (`apps/api/src/files/storage.service.ts`). Azure Blob does not speak S3. **Proposal:** add an Azure Blob adapter behind the existing `StorageService` interface (put, get, ensure container) and keep S3 for local and other clouds. | Required | 8B |
| C-22 | Production-grade malware scanning. | `FILE_SCANNER=live` has no adapter and refuses to start (correct). The adapter is chosen in 8D: ClamAV in-region, or Microsoft Defender for Storage. | Required | 8D |
| C-23 | Corporate bank transfer support where approved. | Stripe's UAE page lists cards, Apple Pay, Google Pay and Link, and no bank transfer method. See `payment-providers.md`. This is a provider gap, not a code gap. | Provider question | 8C |
| C-24 | Single payment for a multi-seller cart (P4-5) with Stripe Connect. | UAE platforms can use only Custom connected accounts, with destination charges or separate charges and transfers. A multi-seller cart needs separate charges and transfers. Under that model disputes and refunds are taken from the platform balance first, so the platform must recover them through transfer reversals. **Recommendation:** ask Stripe to confirm. If unsupported, limit live checkout to one seller per payment, as docs/08-finance.md already requires. | Provider question | 8C |

## No conflict

These decisions already match the code:
- 15-minute reservation (D11).
- 72-hour quote payment deadline (A05).
- Dual finance approval on refunds and payouts.
- Signed, idempotent provider events.
- The ledger in integer fils.
- "Escrow" is not used anywhere in the product. It appears only in docs, as a prohibition.
- No subscription billing (`FEATURE_SUBSCRIPTIONS=false`).
- Free registration and free RFQ access: no paid gate exists.
- Exports with MFA step-up and audit.
- Configurable retention with deletion disabled.
