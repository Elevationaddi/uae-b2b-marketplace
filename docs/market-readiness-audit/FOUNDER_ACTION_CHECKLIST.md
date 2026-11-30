# Founder action checklist

**Date:** 2026-11-30. Everything you personally need to do, grouped as you asked. "Blocks" says what waits for it. Decisions themselves are in [FOUNDER_DECISION_QUESTIONNAIRE.md](FOUNDER_DECISION_QUESTIONNAIRE.md).

## Account settings

| # | Task | How | Why | Blocks |
|---|---|---|---|---|
| 1 | Send Vercel screenshots: Settings, Billing (plan name, included usage, remaining credit), Spend Management | Vercel dashboard, team "elevationaddi's projects" | Decides scheduler, cost exposure and whether Hobby can be used | Staging deployment |
| 2 | Send GitHub billing screenshot (Actions minutes and budget) | GitHub, Settings, Billing and plans | Confirms CI and any scheduled checks stay at USD 0 | Staging deployment |
| 3 | Send Render screenshots: workspace services and databases list, billing (payment method yes or no), build pipeline | Render dashboard | Confirms a free database slot exists and whether overage could be billed | Staging deployment |
| 4 | Set project budgets with pause on the marketplace Vercel projects only (after we give exact amounts) | `docs/phase-8/founder-setup-guide.md` steps 2-4 | Spending control without touching your other project | Staging deployment |
| 5 | Turn on GitHub Dependabot alerts and secret scanning for the repository | GitHub, repository Settings, Code security | Free early warnings (SEC-15) | Nothing (recommended) |

## Founder decisions

| # | Task | Blocks |
|---|---|---|
| 6 | Answer the questionnaire (Q1-Q21) | Pilot planning and P0 work order |
| 7 | Approve the roadmap (Q21) | Further implementation |

## Spending approvals (none assumed)

| # | Item | Amount | Blocks |
|---|---|---|---|
| 8 | Production database (Q2) | USD 6 or 19 per month | Any real data |
| 9 | Scanner service (Q3) | about USD 25.50 per month | Real company verification |
| 10 | Vercel Pro if needed (Q4) | USD 20 per user per month | Minute-level scheduler; commercial use |
| 11 | Render Pro workspace (Q5, optional) | USD 25 per month | 7-day recovery window |
| 12 | Professional services quotes (Q15) | One-time | Legal and tax approval, penetration test |

## Payment provider decisions

| # | Task | Why | Blocks |
|---|---|---|---|
| 13 | Start a Stripe (Connect) eligibility enquiry with your licensed entity; Mamo in parallel as the decided fallback | Only the provider can confirm the marketplace model for a UAE entity | Live payments (P0-05) |
| 14 | Ask the provider in writing the questions in [FINANCIAL_READINESS_AUDIT.md](FINANCIAL_READINESS_AUDIT.md) (split payments C-24, bank transfer C-23, hold periods, chargebacks, fees, reserves) | Decides design and costs | P0-05, P1-01 |
| 15 | Approve creating provider **test** credentials for staging when ready | Testing without real money | Provider certification |

## Business licensing

| # | Task | Why | Blocks |
|---|---|---|---|
| 16 | Share your trade licence authority and activities (Q17) | Decides applicable law and whether operating a marketplace is covered | Legal review |
| 17 | If the lawyer advises, add or amend licence activities | Legal operation | Pilot |

## Legal documents

| # | Task | Blocks |
|---|---|---|
| 18 | Appoint a UAE lawyer | Everything legal |
| 19 | Approve or replace the 12 drafts (Q16) after lawyer review | P0-07, pilot |
| 20 | Obtain a written opinion on storing data in Frankfurt, Germany | Pilot with real data |
| 21 | Approve the restricted and prohibited products list (D14) | Public launch |
| 22 | Approve the data retention schedule | Deletion features (P2-03) |

## Tax and accounting

| # | Task | Blocks |
|---|---|---|
| 23 | Appoint a tax adviser | Tax approval |
| 24 | Confirm VAT registration and TRN (Q18) | Commission invoices |
| 25 | Obtain approval of the disclosed-intermediary VAT model, invoice and credit-note templates and the partial-refund VAT method; record the reference (`TAX_APPROVAL_REFERENCE`) | P0-08; production refuses to start without it |
| 26 | Ask the adviser whether and when e-invoicing applies to you and your suppliers | May add an Accredited Service Provider |
| 27 | Arrange bookkeeping for platform commission income | Operations |

## Operational staffing

Minimum team for an invitation-only pilot (roles map to admin roles in the portal):

| Role | Admin role | People | Notes |
|---|---|---|---|
| Founder / general manager | SUPER_ADMIN and FINANCE_APPROVER | 1 (you) | Final approvals, second approver for payouts |
| Operations: verification, moderation, support | COMPLIANCE, SUPPORT | 1 | Can be one person at pilot volume |
| Finance officer | FINANCE | 1 | Proposes refunds and payouts; must be a different person from the approver |
| On-call technical contact | Developer, no admin role needed | 1 (part time) | Incidents, restores, deployments |

| # | Task | Blocks |
|---|---|---|
| 28 | Name the people for each role (Q20) | Pilot |
| 29 | Approve opening hours and support response targets | Pilot |

## Founder testing

| # | Task | Blocks |
|---|---|---|
| 30 | Run the founder testing guide on staging (15 scenarios, 45 checklist lines) | Pilot authorisation |
| 31 | Arrange a native Arabic reviewer | Pilot quality |

## Deployment authorisation

| # | Task | Blocks |
|---|---|---|
| 32 | Written staging authorisation after items 1-4 | Staging |
| 33 | Written production authorisation (separate) after the pilot gates in [PRODUCTION_LAUNCH_CHECKLIST.md](PRODUCTION_LAUNCH_CHECKLIST.md) | Pilot |

## Commercial launch authorisation

| # | Task | Blocks |
|---|---|---|
| 34 | Approve live payments (`FEATURE_REAL_PAYMENTS=true`) after provider approval and test-mode certification | Real money |
| 35 | Accept or require fixes for penetration-test findings | Public launch |
| 36 | Final public launch sign-off recorded in the decision register | Public launch |
