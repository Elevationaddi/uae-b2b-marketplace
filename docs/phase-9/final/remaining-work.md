# What remains (deliverables 9 to 13)

**Date:** 2026-12-03. Everything below needs a founder decision, money, a provider or a professional; none of it can be finished by code alone. Effort is developer days for one experienced developer, an estimate.

## 9. Outstanding commercial functionality

| Item | Why it is not done | Effort after unblocking | Class |
| --- | --- | --- | --- |
| Live payment provider adapter (payments, multi-supplier split, refunds, payouts, chargeback events, supplier payout onboarding, report import) | Needs provider eligibility confirmation and test-mode access (Q13) | 15 to 25 | Launch |
| Binding tax invoices, credit notes and commission invoices (numbering, immutable storage, EN/AR) | Needs tax adviser approval and your VAT status (F2) | 6 to 10 | Launch |
| PDF versions of commercial documents | After the approved document format | 3 to 5 | 3 months |
| Corporate bank transfer | Provider support (C-23) | 3 to 5 | 3 months |
| Buyer approval workflow and spend limits | Your decision (Q9) | 5 to 7 | 3 months |
| Supplier performance indicators, delivery SLA alerts | Not essential for launch | 3 to 5 | 3 months |
| Fraud signals | Not essential for launch; manual holds exist | 4 to 6 | 3 months |
| Deposits and milestones | Your decision (Q10) and provider support | 5+ | Optional |

## 10. Outstanding infrastructure requirements

| Item | Status | Needs |
| --- | --- | --- |
| Private staging on Vercel + Render (fictional data) | Guide ready (`docs/phase-8/founder-setup-guide.md`) | Your screenshots (F5) and written authorisation (Q1) |
| Paid PostgreSQL with point-in-time recovery | Procedure ready (`docs/operations/production-preparation.md`) | Approval (Q3), then a timed restore drill |
| Least-privilege runtime database role | Script ready (`scripts/sql/least-privilege-roles.sql`) | Apply on the production database |
| Malware scanning service | Gateway built and verified locally | Approval (Q5), then deploy on Render |
| Minute-level scheduler | Built for Vercel Cron | Vercel plan (Q6) |
| Production email | Mailbox adapter built, not sending | Method approval (Q2), domain (F3), SPF/DKIM/DMARC |
| Backups copy and exports store | Procedure ready | Q7 |
| Client IP header verification and load test | Code ready | Staging |
| GitHub security alerts and secret scanning | Dependabot config committed | You switch them on in repository settings, where your plan includes them |

## 11. Outstanding licensed payment provider requirements

1. Eligibility of your entity and connected suppliers (depends on F1).
2. Charge model for one payment across several suppliers in the UAE (C-24).
3. Maximum holding period before payout; wording that is not escrow.
4. Chargeback liability and recovery mechanics; dispute fees.
5. Corporate bank transfer (C-23).
6. Reports for daily reconciliation.
7. Test-mode access issued to you and entered by you directly into Vercel and GitHub settings.
8. Agreement reviewed by the lawyer.

Details: [briefings/03-payment-provider.md](briefings/03-payment-provider.md).

## 12. Outstanding legal and tax requirements

**Legal** (details: [briefings/01-uae-lawyer.md](briefings/01-uae-lawyer.md); 34 questions in `docs/legal/README.md`):

1. Licence and activity confirmation (needs F1).
2. Intermediary role and payment-regulation opinion.
3. Data protection regime, hosting location, DPO, transfers.
4. Approved English texts of the twelve policies with sign-off references, then Arabic translations.
5. Retention schedule (unlocks deletion).
6. Minimum terms for the sourcing pilot.

**Tax** (details: [briefings/02-uae-tax-adviser.md](briefings/02-uae-tax-adviser.md); `docs/phase-9/tax-preparation.md`):

1. VAT model for the intermediary structure and commission.
2. Document samples, numbering, timing, Arabic content.
3. Refund and chargeback VAT rules.
4. Product classification for the priority categories.
5. E-invoicing obligations and dates.

## 13. Exact additional costs requiring your approval

> **Superseded on 2026-12-03 (Phase 9K)** by [infrastructure-plan.md](infrastructure-plan.md), which adds database storage, corrects the scanner disk to 1 GB and separates covered from additional costs: about AED 174 per month for the sourcing pilot (about 247 with a Vercel Pro seat). The table below is kept for the record.

All in USD list prices recorded 2026-11-30, AED at 3.6725, excluding VAT. Confirm on each provider's pricing page before approving. **Nothing has been bought.**

| Item | When needed | Monthly | AED per month | Question |
| --- | --- | --- | --- | --- |
| Private staging (Vercel existing plan, Render free database) | Staging | 0 | 0 | Q1 |
| Render PostgreSQL, about 0.5 CPU / 1 GB, with point-in-time recovery | Pilot | USD 19 | about 70 | Q3 |
| Render service for ClamAV, 2 GB memory, plus signature disk | Pilot | about USD 25.50 | about 94 | Q5 |
| Vercel Pro (only if you are on Hobby) | Pilot | USD 20 per user | about 73 per user | Q6 |
| Render Pro workspace (7-day recovery window) | Before public launch | about USD 25 | about 92 | Q4 |
| Second private Vercel Blob store | Pilot | 0 within plan; usage above plan billed | 0 to usage | Q7 |
| Business mailbox for email | Pilot | 0 if it already exists | 0 | Q2 |
| **Recurring total for a pilot** (database, scanner, one Vercel Pro seat) | | about USD 64.50 | **about AED 237** | |
| **Recurring total at public launch** (plus Render Pro) | | about USD 89.50 | **about AED 329** | |

One-time costs that cannot be estimated until quoted: UAE lawyer, certified Arabic translation, UAE tax adviser, penetration test. Transaction costs after go-live: provider fees (worked example about 2.9% to 3.4% of volume, `docs/phase-8/payment-providers.md`).
