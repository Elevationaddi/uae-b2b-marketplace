# Briefing package: licensed marketplace payment provider

> Draft for the founder. **No provider account has been opened, no credentials requested and no provider contacted.** Read with [00-common-background.md](00-common-background.md) and `docs/phase-8/payment-providers.md` (public-information comparison of Stripe Connect and Mamo, 2026-11-28). Live payments stay disabled until the founder approves.

## 1. Purpose

Confirm that a licensed provider can support the marketplace's money flows for a UAE operator, and agree the integration scope, so the provider adapter can be built against the provider's test mode.

## 2. Business model and flows to support

| Flow | Platform behaviour (built, sandbox) | What the provider must support |
| --- | --- | --- |
| Buyer payment | Hosted checkout; one payment for a cart with several suppliers; 15-minute stock reservation; quote orders payable within 72 hours of acceptance | Hosted payment page in AED; cards, Apple Pay, Google Pay; **one payment split across several suppliers** (open question C-24) |
| Corporate bank transfer | Not built (provider gap) | Bank transfer pay-in with automatic matching or virtual account references (open question C-23) |
| Commission | 10% of merchandise ex VAT and delivery, per order, snapshotted | Platform fee or retained difference; reporting per order |
| Holding before payout | Platform decides eligibility: verified delivery + 14-day dispute window, holds for disputes, chargebacks, suspensions and failed payouts | Manual or scheduled payouts controlled by the platform; maximum time funds may wait before payout; wording that is not "escrow" |
| Weekly payouts | Monday 10:00 UAE time, two finance approvers, no minimum | Payout API, weekly schedule or manual trigger, payout status events |
| Refunds | Full and partial, dual approval, split into merchandise, delivery and VAT parts | Full and partial refunds via API, refund status events |
| Chargebacks | Sandbox notices: order hold, payout cancellation, evidence notes, won/lost, supplier recovery from future payouts or written off with TOTP | Dispute events, evidence submission API, outcome events; liability model for connected accounts |
| Supplier onboarding | Supplier companies verified by compliance; payout account status per workspace not yet built | Provider-hosted KYC/onboarding for UAE companies (trade licence, free zone entities), status webhooks |
| Reconciliation | Daily settlement report import (platform CSV format for now), cases for every difference | Settlement and payout reports per day, downloadable or by API |
| Events | Signed webhooks, quarantine of invalid signatures, duplicate and out-of-order events handled idempotently, poison events quarantined after 5 attempts | Signed webhooks, idempotency keys, event replay |

## 3. Safeguards already built

- Provider-independent double-entry ledger in integer fils; journals must balance; entries append-only.
- Server-authoritative prices, stock, tax and totals; nothing from the browser is trusted.
- Webhook intake verifies signatures over the raw body; invalid signatures are quarantined with one reconciliation case per IP per hour.
- Dual control for refunds, payouts and commission changes, with fresh authenticator codes for finance approvers.
- Emergency controls: pause payment initiation, payout submission and refund submission without losing work in progress.
- Suspended or restricted suppliers are never paid; a payout already with the provider is not called cancelled but opens a reconciliation case.
- Failure handling: failed payouts hold the supplier until resolved; refunds or payouts with no answer after 24 hours open cases.
- The sandbox provider and every sandbox event are labelled as sandbox in the interface and data.

## 4. Questions for the provider

1. Can a UAE operator with the founder's licence type (pending founder input) use your marketplace product? Which entity types can be connected suppliers?
2. Charge model for one payment across several suppliers (separate charges and transfers or equivalent) in the UAE.
3. Maximum period funds may wait before transfer or payout; how a 14-day post-delivery hold plus dispute holds should be implemented and described.
4. Liability for disputes, chargebacks and negative balances on connected accounts; recovery mechanics (transfer reversal, debit from future payouts).
5. Corporate bank transfer pay-in for business buyers.
6. Refund and partial refund APIs; refund of a payment split across suppliers.
7. Dispute fees, payout fees, account fees, settlement period, currency.
8. Reports for daily reconciliation and their format.
9. Webhook signing, retries, replay and idempotency.
10. Test mode capabilities: can every flow above (including failures and disputes) be simulated?
11. Onboarding requirements and timeline for the operator (underwriting) and for suppliers.
12. Any regulatory statement the operator must display.

## 5. Outstanding decisions (founder)

- Which provider to approach first (Stripe Connect preferred; Mamo alternative).
- Whether provider fees are passed to suppliers.
- Approval to open an account and accept the provider's agreement (lawyer review recommended).
- Approval of live payments, only after the restore drill has passed (founder decision 2026-11-28).

## 6. Required deliverables from the provider

1. Written confirmation of eligibility and the charge/payout model for the operator's entity.
2. Fee schedule and agreement for legal review.
3. Test-mode credentials, issued to the founder and entered by her directly into Vercel/GitHub settings (never through chat).
4. Report format specification for reconciliation.

## 7. Acceptance requirements (before live payments)

In provider test mode, end to end: single and multi-supplier checkout, quote payment, full and partial refund, chargeback won and lost, weekly payout run with two approvers, failed payout, duplicate and out-of-order webhooks, daily reconciliation matching the ledger to the fil. All CI tests green; restore drill passed; emergency controls rehearsed; founder's written approval to go live.
