# Business buyer gap analysis

**Audit date:** 2026-11-30, `main` at `194410a`. Status codes are defined in [FUNCTIONALITY_AUDIT.md](FUNCTIONALITY_AUDIT.md). Roadmap IDs refer to [REMAINING_DEVELOPMENT_ROADMAP.md](REMAINING_DEVELOPMENT_ROADMAP.md).

## Verdict

In the local sandbox, a buyer can complete the whole journey: register, verify email, create a company, get verified, discover suppliers, request quotations or samples, negotiate up to three rounds, accept, pay through the labelled sandbox, track delivery, confirm receipt, dispute, receive a refund, review the supplier and export their data. This was exercised on 2026-11-30 by the browser tests `auth.spec.ts`, `verification-journey.spec.ts`, `marketplace.spec.ts`, `rfq.spec.ts` and `checkout.spec.ts` (Chromium and a 360 px phone layout) and by API integration tests.

A real buyer cannot use it today, for four reasons that have nothing to do with screens:
1. **They cannot register:** verification emails are not sent in production because no approved email route exists.
2. **They cannot be verified:** the trade licence upload requires a malware scanner and production has none.
3. **They cannot pay:** there is no payment provider adapter or account. Corporate bank transfer, the usual B2B method in the UAE, is not supported at all (C-23 open).
4. **They cannot get a tax invoice:** only drafts marked "not a tax invoice" exist. A VAT-registered UAE buyer needs a valid tax invoice to recover input VAT.

## Journey review

| Area | Status | Evidence | Gap |
|---|---|---|---|
| Registration and authentication | FV | `apps/api/src/auth/auth.service.ts`, `auth.int.test.ts`, `auth.spec.ts` | No optional two-factor login for buyer finance users (roadmap P1-19) |
| Email verification and password recovery | SB | Mail catcher in staging; reset flow tested in browser | Production email route (P0-02) |
| Business registration | FV | `companies.service.ts`; `companies.int.test.ts` | - |
| Trade licence verification | SB | Admin review; renewal endpoint `POST companies/:id/renewal` | Scanner (P0-03) |
| Company workspaces | FV | One company can hold buyer and seller workspaces | - |
| Team invitations and permissions | FV | `team.spec.ts`, `team-isolation.int.test.ts` | No spend limits or approval chains (P2-04) |
| Buyer dashboard | PF | `/app` home, spend page | No pending-actions summary across RFQs, orders and disputes |
| Marketplace homepage, search, filters, categories | FV | `marketplace.controller.ts`; trigram index; load check below | Search quality untested on a large catalogue; no saved searches or alerts |
| Supplier discovery | FV | `/suppliers`, storefronts | Capability claims not verified (supplier audit) |
| Product details, comparison, saved, recently viewed | FV | `marketplace.spec.ts` | - |
| Wholesale pricing, MOQ, tiers | FV | `skus.moq`, `price_tiers` with checks in `migrations/20261128000000_phase2_catalog` | - |
| RFQ creation, public and private | FV | `rfq.spec.ts` | - |
| Quotations and comparison | FV | Comparison page | - |
| Counteroffers | IT | `quote_counteroffers`; `rfq.int.test.ts` | Browser test (P1-17) |
| Sample requests | IT | P8-21, P8-26 | Paid samples are paid like a normal quote order; browser test (P1-17) |
| Custom manufacturing, private and white label | PF | RFQ free text and flags | Structured spec fields, artwork files, milestones, deposits (D13 open; P2-05) |
| Internal messaging | IT | Conversations per RFQ | No order-linked conversation (P1-16) |
| Cart and multi-supplier checkout | SB | `checkout.service.ts`; one order per supplier | Single payment across suppliers depends on provider (C-24) |
| Payment methods | SB | Sandbox page only | Cards, Apple Pay, bank transfer (P0-05, P1-01) |
| Purchase orders | MI | No PO field | PO number on checkout and documents (P1-03) |
| Delivery and collection | IT | Per-emirate fees (P8-18) | Browser test |
| Order management and tracking | FV | Orders pages, tracking code | Partial shipments (P1-04); production progress (P1-05) |
| Repeat purchases | MI | - | Buy again (P1-06) |
| Cancellation requests | IT | P8-19 | Browser test |
| Returns and refunds | SB | Dispute-led refunds; dual approval | Return shipment tracking; real refunds need provider |
| Disputes | SB | `checkout.spec.ts` Phase 5 journey | Chargebacks are not modelled (P0-06) |
| Reviews | FV | After completion only | - |
| Monthly spend analytics | IT | P8-23 | Breakdown by supplier and category; CSV export |
| Invoices and credit notes | LEG | Drafts only (P8-11, P8-25) | Tax adviser approval, numbering, PDF (P0-08, P1-13) |
| Notifications | PF | In-app complete; email generic | Per-event EN/AR templates (P1-12) |
| Customer support | FV | `operations.spec.ts` | - |
| Account settings | FV | Profile, sessions, password, email preferences | - |
| Account closure and data rights | IT | `data-rights.int.test.ts` | Browser test; deletion policy (legal) |

## What a professional procurement buyer would expect but is missing

| Expectation | Why buyers care | Priority |
|---|---|---|
| Corporate bank transfer (and possibly pay-by-invoice later) | Most UAE B2B purchases are paid by bank transfer, not card; cards have limits and fees | P1 (provider dependent) |
| Valid tax invoices and credit notes, downloadable as PDF | Needed to recover VAT and pass audits | P0 |
| Purchase order number on orders and documents | Matches the buyer's internal PO and accounts payable process | P1 |
| Approval workflow and spend limits for team members | Separates who requests from who approves | P2 (first 3 months for larger buyers) |
| Partial deliveries and production progress | Large and made-to-order orders rarely ship at once | P1 |
| Reorder | Wholesale buying is repetitive | P1 |
| Order-linked messaging | Questions after payment should not be lost in RFQ threads | P1 |
| Verified supplier capability badges | Trust in manufacturers' claims | P1 |
| Delivery SLA and late-delivery handling | There is no automatic flag when a supplier misses the promised date | P2 |

## Unsuccessful-journey gaps specific to buyers

- **Payment failure:** sandbox decline and retry work (`checkout.spec.ts`). Unknown outcome with a real provider is handled by reconciliation cases, but never tested against a real provider.
- **Card chargeback:** no concept in code. A buyer's bank reversal would not be recorded, the order would not be held and a supplier payout could already have been made (P0-06).
- **Expired quotation:** handled by `rfq.expiry` (`apps/worker/src/jobs.ts:337`) and the 72-hour payment window; tested at API level.
- **Missing, damaged or wrong goods:** dispute types exist (`NOT_RECEIVED`, `DAMAGED`, `WRONG_ITEMS`, `QUANTITY_SHORT`, `QUALITY`). No return-shipment tracking for goods sent back.
