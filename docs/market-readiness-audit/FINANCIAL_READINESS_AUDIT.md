# Financial and payment readiness audit

**Audit date:** 2026-11-30, `main` at `194410a`. No payment provider was contacted, activated or connected.

## Verdict

The **internal** financial engine is strong for a sandbox: integer fils everywhere, a double-entry ledger whose balance is enforced by the database, append-only financial history, per-order commission and tax snapshots, dual approval for money movements, and holds. The **external** side does not exist: no payment provider adapter, no supplier payout onboarding, no chargebacks, no provider reconciliation, no binding tax documents. The platform **cannot accept real money** and should not until the P0 items below are done.

## What was checked

| Area | Status | Evidence | Gap |
|---|---|---|---|
| Commission model (10% of merchandise, ex VAT and delivery) | Works | `commission_policies`, versioned and append-only; FINANCE_APPROVER + TOTP; 30-day notice (P8-6, P8-16) | - |
| Configurable rates and historical snapshots | Works | Policy version stored on each order | Browser test missing |
| Merchandise, delivery and VAT separation | Works | Order lines and totals in fils; refund split (P8-7) | Pro-rata VAT on partial refunds needs tax approval (P8-25) |
| Wholesale calculations | Works | Server-side pricing (`apps/api/src/commerce/pricing.ts`), tiers, MOQ; `money.test.ts` (18 tests), `tax.test.ts` | - |
| Multi-supplier payment allocation | Works internally | One checkout, one payment, one order per supplier | Whether the provider can split one payment to several suppliers is open (C-24) |
| Supplier balances | Works internally | Settlement states per order; seller finance summary | Not a real balance at a provider |
| Double-entry ledger | Works | Deferred constraint trigger `ledger_entries_balanced`, one-side check, append-only and no-truncate triggers (`migrations/20261130000000_phase4_checkout_orders/migration.sql:351-374`, `20261130000002_phase4_ledger_no_truncate`) | - |
| Financial reconciliation | Partial | `reconciliation_cases` for late capture, amount mismatch, unknown reference, invalid signature, failed refund, failed payout | No import or matching of provider settlement reports; no daily reconciliation job |
| Refund allocations | Works | P8-7; commission reversed on merchandise only (C-06) | - |
| Chargebacks | **Missing** | No code | P0-06 |
| Payout eligibility | Works with **defect** | Verified delivery + 14 days, no dispute, hold, case or pending refund | Company suspension ignored (P0-01) |
| Weekly payout scheduling | Works | `payouts.weekly_proposal`, Monday 10:00 Dubai, holidays (`packages/db/src/payout-schedule.ts`; `payout-schedule.test.ts`) | Needs the scheduler; on Vercel Hobby it runs once a day at an unpredictable minute |
| Dual finance approval | Works | Different approver enforced; Phase 5 browser journey | - |
| Dispute and fraud holds | Works (manual) | Five hold kinds | No automatic fraud signals |
| Failed payment recovery | Sandbox | Decline, retry; checkout expiry asks the provider before releasing stock | Real provider untested |
| Failed payout recovery | Sandbox | Orders return to eligibility; case opened | Supplier cannot fix bank details |
| Duplicate payment prevention | Works | Idempotency keys; unique provider event id; ledger `dedupe_key` | - |
| Webhook security | Sandbox | HMAC-SHA256, constant-time, 5-minute window, raw body, quarantine (`payment-webhook.service.ts`) | Real provider signature scheme not implemented; invalid signatures create database rows (flood risk, rate-limited) |
| Tax calculations | Provisional | `TAX_TREATMENT`, supplier VAT status confirmed by compliance; production refuses without `TAX_APPROVAL_REFERENCE` | Tax adviser approval |
| Supplier VAT registration | Works | Status and TRN, confirmed by compliance (P8-10) | No TRN format or FTA lookup (no FTA API is assumed) |
| Platform commission VAT | **Missing** | Commission is recorded, but VAT on the platform's own commission invoice is not computed | Depends on your VAT registration and the tax adviser |
| Invoices | Drafts only | P8-11 | Binding invoices (P0-08) |
| Credit notes | Drafts only | P8-25 | Same |
| Financial statements | Missing | - | P1-07 |
| Historical records | Works | Append-only ledger, order events, audit log | Retention period for financial records needs legal confirmation (UAE generally expects at least 5 years for tax records; confirm with adviser) |

## What is needed to replace the sandbox with a real payment arrangement

**Is a licensed payment provider mandatory?** Yes. Collecting money from buyers and passing it to suppliers is a regulated payment activity in the UAE. The platform must not hold customer funds in its own corporate account (your decision F01/D15: no self-operated escrow). A licensed provider with a marketplace product (Stripe Connect preferred, Mamo as fallback, both already decided) collects the funds, holds them under its licence, takes the platform fee and pays suppliers.

**Work and approvals, in order:**
1. You apply with the provider using your licensed UAE entity. The provider decides eligibility, the marketplace model it allows (for example who is merchant of record), payout timing limits, reserve requirements and fees. This is outside our control and can take weeks.
2. Answer C-23 (corporate bank transfer) and C-24 (one payment split across several suppliers) from the provider's written reply.
3. Build the provider adapter behind the existing interface (`createSandboxPsp` in `@app/db` is the model): create payment, hosted checkout, webhooks with the provider's signature scheme, refunds, transfers or payouts, idempotency keys. Estimate 10-15 days.
4. Supplier onboarding: provider-hosted onboarding (identity, bank account, KYB), status stored per seller workspace, payouts blocked until verified. Estimate 3-5 days.
5. Chargebacks and clawbacks (P0-06): 4-6 days.
6. Provider settlement report import and daily reconciliation with alerts: 3-5 days.
7. Test-mode certification on staging with the provider's test credentials (needs your approval to create test credentials), then a limited live pilot with your explicit approval and `FEATURE_REAL_PAYMENTS=true`.

**Questions only the provider can answer** (do not guess):

| Question | Why it matters |
|---|---|
| Can a UAE entity use the marketplace product and in which model (separate charges and transfers, destination charges, or the provider's equivalent)? | Decides who receives customer funds and who is merchant of record |
| Can one buyer payment be split across several suppliers? (C-24) | Multi-supplier checkout |
| Is corporate bank transfer supported, with automatic matching? (C-23) | Main B2B payment method |
| How long can funds be held before payout, and does holding 14+ days after delivery fit their rules? | The 14-day dispute window plus weekly payouts can mean 3-6 weeks between payment and payout |
| How are chargebacks debited (from the platform or the connected supplier)? | Who bears the loss |
| Fees: per transaction, payouts, currency, chargebacks, monthly or account fees | Cost model |
| Reserve or rolling reserve requirements | Cash flow |

**Who receives customer funds:** the licensed provider (in the provider's regulated accounts), never the platform's own bank account. **How the platform receives commission:** as a platform or application fee deducted by the provider from each transaction or transfer, paid out to the platform's own bank account. **How suppliers receive balances:** payouts from the provider to the supplier's verified bank account, released by the platform's weekly, dual-approved payout instruction. **Disputes and chargebacks:** platform disputes (between buyer and supplier) are handled in the app with holds; card chargebacks come from the card network through the provider and must be recorded, held and possibly recovered from the supplier (not built yet).

**Fees:** per-transaction fees are unavoidable once real payments start; the exact rates must come from the provider's written offer. Fixed monthly subscriptions are not inherent to Stripe-style pay-as-you-go pricing, but some providers charge account or payout fees; confirm in writing. See [COST_AND_EXPENSE_BREAKDOWN.md](COST_AND_EXPENSE_BREAKDOWN.md).

**Unverified payment capabilities (all of them):** card capture, Apple Pay, bank transfer, split payments, delayed payouts, refunds, partial refunds, payouts, chargebacks, provider webhooks and reconciliation reports. None has been tested against a real provider, even in test mode.

## Financial launch blockers

P0-01 suspension defect, P0-04 production database with point-in-time recovery and a proven restore, P0-05 provider integration and onboarding, P0-06 chargebacks and clawbacks, P0-08 tax approval and binding documents. The application already refuses to start in production without them where they are configuration-level (`productionIssues()` in `packages/config/src/env.ts`).
