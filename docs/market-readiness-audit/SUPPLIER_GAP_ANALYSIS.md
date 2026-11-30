# Manufacturer and supplier gap analysis

**Audit date:** 2026-11-30, `main` at `194410a`. Status codes are defined in [FUNCTIONALITY_AUDIT.md](FUNCTIONALITY_AUDIT.md).

## Verdict: can a supplier run the whole relationship inside the platform?

**In the sandbox, mostly yes. Commercially, no.** A supplier can register, be verified, publish a storefront, list products with SKUs, tiers and stock, answer RFQs, negotiate, receive orders, dispatch with proof, handle disputes and see commission and payout states. Steps that still happen outside the platform, or cannot happen at all:

1. **Getting paid.** There is no payout account onboarding (no connected account, no bank details, nothing in the schema or code). Payouts move only between sandbox records.
2. **Issuing tax invoices.** Under the approved disclosed-intermediary model (F05) the supplier invoices the buyer. The platform only shows drafts, so suppliers would issue invoices from their own accounting system.
3. **Large catalogues.** No bulk upload: every product and SKU is entered by hand.
4. **Made-to-order work.** No production milestones, no deposits or staged payments (D13 open), no partial shipments.
5. **Statements for their accountant.** No monthly statement of sales, commission and payouts.

## Journey review

| Area | Status | Evidence | Gap |
|---|---|---|---|
| Registration and verification | SB | `verification-journey.spec.ts` | Scanner and email in production |
| Business eligibility (A10) | FV | Business types enum; licence checks in `apps/api/src/catalog/access.ts` | Category-specific documentation rules (D02 open) |
| Company profile and storefront | FV | `storefront.service.ts`, publish/unpublish | - |
| Capabilities, factory information, capacity, certifications | PF | `production_capacity` text, `certifications` JSON (`schema.prisma:643-651`) | Self-declared, no evidence upload, no admin "verified" mark (P1-14) |
| Product listings, moderation, variants, media | FV | `catalog.int.test.ts`, `marketplace.spec.ts` | - |
| Wholesale and quantity pricing, MOQ | FV | Tier and MOQ constraints | - |
| Inventory and availability | FV | Movements and adjustments | No low-stock email; no stock import |
| Bulk uploads | MI | - | CSV import with validation and moderation (P1-09) |
| Lead times, customisation, private and white label, samples | PF | Fields exist | Structured custom-order specs (P2-05) |
| RFQ inbox, quotations, revisions, counteroffers | FV / IT | `rfq.spec.ts`; counteroffers API tested only | Browser test |
| Customer communication | IT | RFQ conversations | Order-linked (P1-16) |
| Order processing | FV | Process and dispatch | - |
| Production progress | MI | - | P1-05 |
| Delivery management and collection | IT | C-10 | Browser test |
| Partial shipments | MI | `shipments.order_id` unique | P1-04 |
| Proof of dispatch and delivery | IT | Proof files, proof review (P8-22) | Needs scanner in production |
| Order cancellations | IT | P8-14 | Browser test |
| Returns and disputes | SB | Dispute workflow | - |
| Financial dashboard, commission, balances, eligibility | SB | `settlement.service.ts:581` | Real money via provider |
| Payout account onboarding | MI | Nothing in code | Part of P0-05 |
| Payout history | SB | Payout list | - |
| Financial statements | MI | - | P1-07 |
| Sales analytics | MI | Counts only | P1-08 |
| Team permissions | FV | Owner, sales, warehouse, finance | - |
| Notifications | PF | In-app; generic emails | P1-12 |
| Support | FV | Tickets | - |
| Company closure | IT | Closure blockers incl. `pending_financial` (P8-26) | Browser test |

## Defect found that affects suppliers and the platform

**Suspended suppliers stay payout-eligible.** `suspend()` in `apps/api/src/admin/admin.service.ts:417` sets the company to `SUSPENDED` and its workspaces to `RESTRICTED`, but the payout eligibility rules in `settlementBlockers()` (`packages/db/src/financial-policy.ts:217`) only look at the order, disputes, holds, refunds and reconciliation cases. They never look at the company status. The weekly proposal (`packages/db/src/payout-schedule.ts`) and the manual eligible list (`settlement.service.ts:317`) do not check it either. Founder decision F01 says there must be no payout with a compliance restriction. Today that relies on finance staff noticing and placing holds by hand. Code-only fix, AED 0, roadmap P0-01.

## Missing supplier expectations compared with professional B2B platforms

| Expectation | Priority |
|---|---|
| Payout onboarding and real payouts | P0 (with provider) |
| Monthly statements and a VAT summary of commission charged | P1 |
| Bulk catalogue upload | P1 |
| Partial shipments and production milestones | P1 |
| Verified capability and certification badges | P1 |
| Sales analytics (views, RFQs received, win rate, revenue) | P1 (first 3 months) |
| Deposits and milestone payments for custom manufacturing | P2, needs your decision D13 and provider support |
| Promoted listings or premium plans | P3 (you decided everything is free at launch) |
