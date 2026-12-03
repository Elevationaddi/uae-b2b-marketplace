# Payment provider eligibility questions, integration requirements and fee impact (Q13)

**Date:** 2026-12-03. **Status:** prepared for you to use when you choose to approach a provider. **No provider has been contacted, no account opened, nothing signed, no credentials requested.** The sandbox provider stays in use until you approve a licensed arrangement. Candidates: Stripe Connect (preferred) and Mamo (alternative). Fee figures are public list prices recorded on 2026-11-28 in `docs/phase-8/payment-providers.md`; items marked *unconfirmed* must be confirmed in writing by the provider.

## 1. Questions to send (the 15 topics in your message)

| # | Topic | Question to the provider | What the platform already does | Why we need the answer |
| --- | --- | --- | --- | --- |
| 1 | UAE marketplace eligibility | Can a UAE company licensed by [authority, setup form A2] with activities [A4] use your marketplace (connected accounts) product to collect payments for third-party suppliers? Any activity, licence or regulatory approval you require? | – | Decides whether the model is possible at all |
| 2 | Supplier onboarding | What do connected suppliers provide (trade licence, owners, IDs, bank letter)? Are free-zone and mainland companies both accepted? Is onboarding hosted by you, with status events? Typical approval time? | Compliance verifies supplier companies; payout-account status per workspace is to be built with the adapter | Supplier onboarding screens and timelines |
| 3 | Business bank account | Must the operator and each supplier hold a UAE business bank account in the company's own name, in AED? | – | Pilot supplier readiness |
| 4 | Multi-supplier checkout | Can one buyer payment cover orders from several suppliers and be split between them (for example separate charges and transfers)? Any limits in the UAE? | Built in sandbox: one payment, one order per supplier | Core checkout design (open question C-24) |
| 5 | Corporate bank transfer | Do you support bank-transfer pay-ins for business buyers with automatic matching (virtual account or reference)? Fees and settlement time? | Not built (provider gap, C-23) | Larger B2B orders are often paid by transfer |
| 6 | Settlement models | Which fund-flow models are available (destination charges, separate charges and transfers, merchant of record)? Who is merchant of record? How long may funds wait before payout, and how must a hold be described (not "escrow")? What happens when a connected account's balance goes negative? | Platform holds payouts until verified delivery plus 14 days, and for disputes, chargebacks and suspensions | Legal wording and the 14-day hold |
| 7 | Commission deduction | Can the platform keep a per-order fee (application fee or retained difference) with per-order reporting? Can the fee be reversed in part on refunds? | 10% of merchandise ex VAT, snapshotted per order; reversed on merchandise refunds only | Commission accounting |
| 8 | Payout timing | Can the platform trigger payouts itself (manual payouts) on its weekly schedule (Monday 10:00 UAE time)? Bank cut-off times and arrival time in AED? Public-holiday behaviour? | Weekly run, two finance approvers | Payout scheduling |
| 9 | Chargebacks | Who bears chargeback liability for connected-account sales? Chargeback fee? Evidence submission by API? Can a lost chargeback be recovered from a supplier by transfer reversal or deduction from future payouts, and is that permitted under your terms? | Sandbox: hold, evidence notes, won or lost, supplier recovery (only with contract and provider approval, your Q15) | Loss recovery and supplier terms |
| 10 | Refunds | Full and partial refund API on a payment split across suppliers? Is the original processing fee returned on refund? Refund time limits? | Dual-approved refunds split into merchandise, delivery and VAT parts | Refund cost and flow |
| 11 | Dispute holds | Can the platform keep a supplier's funds unpaid while a buyer dispute is open, and for how long? | Holds block payout eligibility | Dispute window design |
| 12 | Transaction processing fees | Rates for UAE cards, international cards, Apple Pay and Google Pay, currency conversion, AED minimum charge. Any B2B or volume pricing? | – | Margin (section 2) |
| 13 | Monthly account fees | Platform monthly fee? Per connected account fee (Stripe lists AED 7.50 per monthly active account)? Minimum volumes? | – | Fixed costs |
| 14 | Payout fees | Per payout fee (Stripe lists 0.25% + AED 5.50; Mamo lists AED 5 per UAE payout)? Instant payout fees? | – | Weekly payout cost |
| 15 | Reconciliation | Daily settlement and payout reports by API or download; balance transactions with fees per payment; format specification | Daily report import and matching to the ledger to the fil, cases for differences | Reconciliation adapter |

Also ask: signed webhooks, retries and replay; idempotency keys; test mode covering every flow including failures and disputes; the operator's underwriting timeline; any statement the platform must display.

## 2. Integration requirements (what we will build once a provider is approved)

1. Live adapter behind the existing provider interface: hosted checkout in AED, multi-supplier split, refunds, payouts, chargeback events, report import (15 to 25 developer days).
2. Supplier payout onboarding screens using the provider's hosted onboarding, with status events. Its endpoints will require a fresh two-step code (`@SensitiveAction()`), like other sensitive actions.
3. Credentials entered by you directly into Vercel and GitHub settings, test mode first.
4. Acceptance in test mode: the journey in `briefings/03-payment-provider.md` section 7, plus the restore drill, before any live payment and only with your written approval.

## 3. Effect of the platform paying card fees on the 10% commission (provisional assumption)

Assumptions: commission is 10% of merchandise excluding VAT and delivery; the buyer is charged merchandise plus delivery plus 5% VAT on both; the card fee applies to the whole amount charged. VAT on commission and VAT on provider fees are left out (they depend on your VAT status and the tax adviser's advice). Chargeback fees are not included (unconfirmed).

### Per order (card fee only)

| Order: merchandise / delivery (AED) | Charged incl. VAT | Commission | UAE card 2.9% + AED 1 | Commission left | International card 3.9% + AED 1 | Commission left | Mamo international 3.4% + AED 1 | Commission left |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 500 / 50 | 577.50 | 50.00 | 17.75 (35.5% of commission) | 32.25 (6.45% of merchandise) | 23.52 (47.0%) | 26.48 (5.30%) | 20.64 (41.3%) | 29.36 (5.87%) |
| 2,000 / 100 | 2,205.00 | 200.00 | 64.94 (32.5%) | 135.06 (6.75%) | 87.00 (43.5%) | 113.00 (5.65%) | 75.97 (38.0%) | 124.03 (6.20%) |
| 10,000 / 200 | 10,710.00 | 1,000.00 | 311.59 (31.2%) | 688.41 (6.88%) | 418.69 (41.9%) | 581.31 (5.81%) | 365.14 (36.5%) | 634.86 (6.35%) |
| 50,000 / 500 | 53,025.00 | 5,000.00 | 1,538.73 (30.8%) | 3,461.27 (6.92%) | 2,068.97 (41.4%) | 2,931.03 (5.86%) | 1,803.85 (36.1%) | 3,196.15 (6.39%) |

Why the share is so high: the card fee is charged on the full amount including delivery and VAT, while the commission is only on merchandise. A 2.9% fee on 105% or more of the amount takes about 3 points of a 10-point commission.

### A sample month (all fees)

Illustration only: AED 400,000 merchandise, AED 20,000 delivery, AED 441,000 charged, 400 orders, 40 suppliers paid, 160 weekly payouts. Commission AED 40,000.

| Provider and card mix | Card fees | Account fees | Payout fees | Total fees | Share of commission | Commission left | As % of merchandise |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Stripe, all UAE cards | 13,189 | 300 | 1,882 | 15,372 | 38.4% | 24,628 | 6.16% |
| Stripe, 70% UAE / 30% international | 14,512 | 300 | 1,882 | 16,694 | 41.7% | 23,306 | 5.83% |
| Stripe, all international | 17,599 | 300 | 1,882 | 19,782 | 49.5% | 20,218 | 5.05% |
| Mamo Growth, all UAE cards | 13,189 | 0 | 800 | 13,989 | 35.0% | 26,011 | 6.50% |
| Mamo Growth, 70/30 | 13,850 | 0 | 800 | 14,650 | 36.6% | 25,350 | 6.34% |

**Bottom line:** if the platform pays all provider fees, it keeps roughly **5 to 6.5% of merchandise** instead of 10%, before staff, hosting, chargebacks, refunds where the fee is not returned, and VAT effects. Refunded orders can cost the platform the card fee with no commission (to confirm, topic 10). Corporate bank transfers, if supported at a low fixed fee, would improve the margin on large orders.

**Options for your later decision (not decided, needs legal review of the supplier terms):** keep paying fees at launch as a pilot incentive; pass card fees to suppliers; raise the commission or charge it on the amount including delivery; set a minimum order value for card payment; prefer bank transfer above a threshold.
