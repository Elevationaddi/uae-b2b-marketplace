# Feature completeness matrix and launch classification (Phase 9J)

**Date:** 2026-12-03, `main` after PR #44. Status words:

- **Built** – implemented with server rules, UI (EN/AR, desktop and mobile), permissions and automated tests.
- **Built (sandbox)** – implemented end to end against a clearly labelled sandbox provider; needs a real provider to go live.
- **Code ready** – code and tests exist; it needs hosting, a provider or a founder decision to switch on.
- **Draft** – prepared for professional approval; not binding.
- **Not built** – no code.

Classification (founder section 17): **Launch** = mandatory for the first commercial launch; **3 months** = essential within three months of launch; **Optional** = future enhancement.

## Buyers

| Feature | Status | Class | Notes / blocked by |
| --- | --- | --- | --- |
| Registration, email verification, sign-in, password reset, sessions | Built | Launch | Real email needs Q2 |
| Company onboarding and verification (licence, documents) | Built | Launch | Real documents need the scanner (Q5) |
| Team members and roles | Built | Launch | |
| Catalogue search, categories, product pages, supplier pages | Built | Launch | |
| Saved products and suppliers, comparison | Built | Launch | |
| RFQs (open and invite-only), quotes, comparison, award | Built | Launch | |
| Structured counteroffers (3 rounds) | Built | Launch | Browser test added (PR #44) |
| Free and paid sample requests | Built | Launch | Browser test added |
| Cart, multi-supplier checkout, stock reservation | Built (sandbox) | Launch | Provider (Q13) |
| Per-emirate delivery and buyer collection | Built | Launch | Browser test added |
| PO reference on checkout, quotes, documents, exports | Built | Launch | |
| Buy again (current prices, availability checked) | Built | Launch | |
| Orders, partial shipment tracking, production progress timeline | Built | Launch | |
| Cancellation request before dispatch | Built | Launch | Browser test added |
| Disputes, returns inside disputes, refunds (dual approval) | Built (sandbox refunds) | Launch | Provider |
| Order-linked messaging and general messaging | Built | Launch | |
| Notifications (in-app, email per event in EN/AR) | Built | Launch | Real email needs Q2 |
| Buyer dashboard and monthly spend | Built | Launch | |
| Invoice and credit-note drafts | Draft documents | Launch (binding) | Binding documents need tax approval (F2) |
| Company data download and closure request | Built | Launch | Browser test added |
| Two-factor sign-in for company users | **Built** (P9-23, PR #45): mandatory for owners and finance, optional for others, step-up for sensitive actions, recovery procedure | Launch | – |
| Corporate bank transfer payment | Not built | 3 months | Provider gap (C-23) |
| Buyer approval workflow and spend limits | Not built | 3 months | Q9 |
| Deposits and milestone payments for custom manufacturing | Not built | Optional | Q10; provider |
| PDF commercial documents | Not built | 3 months | After tax approval; drafts are HTML/printable |
| Saved searches and alerts | Not built | Optional | |
| Native mobile apps | Not built | Optional | Q11 |

## Suppliers

| Feature | Status | Class | Notes / blocked by |
| --- | --- | --- | --- |
| Storefront, return policy, delivery terms | Built | Launch | |
| Products, variants, tiered prices, moderation | Built | Launch | |
| Bulk import (CSV/XLSX, template, preview, row errors, duplicate SKUs) | Built | Launch | |
| Bulk stock and price update, catalogue export | Built | Launch | |
| Inventory | Built | Launch | |
| RFQ inbox, quotes, revisions, counteroffers, samples | Built | Launch | |
| Order fulfilment, dispatch proof, partial shipments, production stages, delays | Built | Launch | |
| Supplier cancellation (finance-approved full refund) | Built | Launch | Browser test added |
| Finance: balances, holds, payouts history, statements (CSV), chargebacks, recoveries | Built (sandbox) | Launch | Provider |
| Sales analytics (live data) | Built | Launch | |
| Certificates with verification, product links, reminders | Built | Launch | Real uploads need Q5 |
| Payout account onboarding with the provider | Not built | Launch | Provider (part of the live adapter) |
| Supplier performance indicators | Not built | 3 months | |
| Commission VAT invoices | Not built | Launch (if VAT applies) | Tax approval |
| Premium plans, promoted listings | Not built | Optional | |

## Administration and operations

| Feature | Status | Class | Notes / blocked by |
| --- | --- | --- | --- |
| Separate admin origin, mandatory TOTP, recovery codes | Built | Launch | |
| Staff invitations, suspension, dual-controlled authenticator reset, activity history | Built | Launch | Browser tests (staff onboarding, lost authenticator) |
| Company verification, licence expiry, suspension with payout holds | Built | Launch | |
| Catalogue moderation, listing and storefront enforcement | Built | Launch | |
| Support tickets (limits, urgent bypass, auto-close) | Built | Launch | |
| Disputes, refunds, payouts with two approvers, weekly payout run | Built (sandbox) | Launch | Provider |
| Commission policy (versioned, notice period, finance approver) | Built | Launch | |
| Chargebacks, evidence, supplier recoveries | Built (sandbox) | Launch | Provider events |
| Settlement report import, daily reconciliation, failure recovery | Built (platform CSV format) | Launch | Provider report format |
| Emergency controls and operational settings | Built | Launch | |
| Operational alerts (in-app) and incident procedures | Built | Launch | No off-platform notification |
| Legal policy versions, approvals, acceptance history | Built | Launch | Texts need lawyer approval |
| Compliance exports, data rights, legal holds | Built | Launch | |
| Audit log with hash chain | Built | Launch | Least-privilege DB role to apply in production |
| Sourcing-only pilot mode | Built (off) | Launch (pilot) | Pilot authorisation |
| Fraud signals (velocity, duplicate bank details) | Not built | 3 months | Manual FRAUD holds exist |
| Retention deletion | Code refuses by design | 3 months | Legal retention schedule |
| Finance summary tables and VAT report at volume | Not built | 3 months | |
| Load test on production configuration | Not done | Launch | Needs hosting |

## Platform and infrastructure

| Item | Status | Class | Blocked by |
| --- | --- | --- | --- |
| Production refusal checks | Built | Launch | |
| Mailbox email adapter | Code ready | Launch | Q2 |
| ClamAV scanning gateway | Code ready (verified locally) | Launch | Q5 |
| PostgreSQL scheduler (Vercel Cron) | Built | Launch | Vercel plan (Q6) |
| Paid database, backups, restore drill | Procedure ready | Launch | Q3 |
| Live payment provider adapter | Not built | Launch | Provider approval (Q13) |
| Binding invoices and credit notes | Not built (architecture documented) | Launch | Tax approval |
| E-invoicing integration | Not built | Depends on tax adviser | New provider would need approval |
| Penetration test | Not done | Launch | Staging, Q14 |
