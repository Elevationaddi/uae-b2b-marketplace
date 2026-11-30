# Cost and expense breakdown

**Audit date:** 2026-11-30. **Nothing has been purchased, provisioned or subscribed, and no expense is assumed approved.** Platform prices are as published on `render.com/pricing.md` and Vercel's documentation on 2026-11-30, in USD, converted at AED 3.6725 per USD; re-check on the day of any decision. Professional-service figures are **rough planning assumptions, not researched quotes**; get at least two written quotes.

## 1. AED 0 code-only work

Everything in the roadmap that needs only development: P0-01 suspension defect, P0-06 chargebacks (sandbox), P0-10 monitoring, P0-12 runbooks, P1-03 PO reference, P1-04 partial shipments, P1-05 production progress, P1-06 reorder, P1-07 statements, P1-08 analytics, P1-09 bulk upload, P1-10 staff lifecycle, P1-11 emergency switches, P1-12 email templates, P1-14 certifications, P1-16 order messaging, P1-17 browser tests, P1-19 company MFA, P1-20 GitHub scanning, all P2 items. Also the code parts of P0-02, P0-03, P0-04, P0-05, P0-07 and P0-08 can be prepared before their external dependencies arrive. Cost: developer time only (Claude subscription you already have).

## 2. Covered by existing subscriptions

| Item | Covered by | Condition |
|---|---|---|
| Development and documentation | Claude, ChatGPT | Already paid |
| Source control and CI | GitHub | Within free Actions minutes; USD 0 budget stops CI when exhausted |
| Staging web, admin, API, scheduler, Blob | Your Vercel plan | Minute-level scheduler needs Pro or Enterprise |

## 3. Free infrastructure with limitations

| Item | Limit | Suitable for |
|---|---|---|
| Render PostgreSQL Free | 1 GB, 256 MB RAM, 100 connections, expires after 30 days, no recovery or backups | Staging with fictional data only |
| Render Hobby workspace | 5 GB bandwidth per month; services suspend if exceeded and no card is on file | Staging |
| Vercel Hobby | Cron once a day; 1 hour of logs; features stop at limits; commercial use must be checked in Vercel's Terms | Staging only, degraded |
| GitHub Free Actions minutes | Monthly allowance for private repositories | CI |

## 4. Potential Vercel charges

| Item | Price | Required? | Avoidable? | Postpone? | Alternative | Platform rule |
|---|---|---|---|---|---|---|
| Vercel Pro (if you are on Hobby) | USD 20 per user per month (AED 73), includes USD 20 usage credit | Needed for minute-level scheduling and, if Hobby is non-commercial, for any commercial use | Only by a GitHub Actions schedule (every 5 minutes at best, delays, uses Actions minutes) and only if Hobby terms allow your use | Until the pilot | GitHub Actions schedule | Approved platform |
| Usage above the Pro credit | Usage-based | Only if traffic exceeds the credit (shared with your existing project) | Project budgets with pause | - | - | Approved platform |
| Static outbound IPs (to lock the database to Vercel) | Paid add-on | No (accepted risk SEC-09) | Yes | Yes | Strong credentials and TLS | Approved platform |

## 5. Potential Render charges

| Item | Price | Required for | Avoidable? | Notes |
|---|---|---|---|---|
| Production PostgreSQL, smallest paid plan (0.1 CPU, 256 MB) | USD 6 per month (AED 22) | Pilot with very small data | No for real data | Point-in-time recovery included on paid plans |
| Production PostgreSQL, recommended pilot plan (0.5 CPU, 1 GB) | USD 19 per month (AED 70) | Pilot | No | Better memory for search and connections |
| Extra database storage | USD 0.30 per GB per month | Growth | - | |
| Render Pro workspace | USD 25 per month (AED 92) | 7-day recovery window instead of 3 days; Render describes Hobby workspaces as for personal projects | Possibly (3-day window may be acceptable; commercial-use wording to confirm) | Your decision |
| Malware scanner service (1 CPU, 2 GB) | USD 25 per month (AED 92) | Any real uploads | No, unless uploads are disabled (which blocks verification) | ClamAV needs about 1-1.5 GB RAM; the USD 7, 512 MB instance is too small |
| Persistent disk for scanner signatures (about 2 GB) | USD 0.25 per GB per month (about USD 0.50) | Scanner | No | |
| Bandwidth over 5 GB (Hobby) or 25 GB (Pro) | USD 0.15 per GB | Busy pilot | Only billed with a card on file; otherwise suspension | Database traffic from Vercel counts |

## 6. Payment transaction fees

Unavoidable once real payments start. Rates must come from the provider's written offer for your entity (card, Apple Pay, bank transfer, payouts, chargeback fees, any account fee). We have not assumed any rate. These are normally deducted from transactions rather than billed as a subscription, and may be partly recovered through the 10% commission.

## 7. One-time professional services (planning assumptions only)

| Service | Why | Essential | Rough planning range (unverified) |
|---|---|---|---|
| UAE lawyer: structure, licence activity, 12 documents, data transfer opinion | Legal basis for trading | **Yes** | AED 15,000 to 60,000 |
| Tax adviser: VAT model, invoices, credit notes, e-invoicing scope | Tax compliance | **Yes** | AED 5,000 to 25,000 |
| Independent penetration test on staging | Security assurance (F12) | **Yes** before public launch | AED 15,000 to 50,000 |
| Native Arabic language review | Quality of Arabic UI, emails, legal pages | Strongly recommended | AED 2,000 to 8,000 |
| Manual accessibility review | Usability for all users | Recommended | AED 3,000 to 10,000 |

## 8. Essential recurring operational expenses (summary)

| Scenario | Monthly (USD) | Monthly (AED) |
|---|---|---|
| Private staging | 0 if you are on Vercel Pro already; otherwise 0 with a degraded daily scheduler or 20 for Pro | 0 to 73 |
| Closed pilot, minimum | Vercel Pro 20 (if not already) + Render PostgreSQL 19 + scanner 25.50 | **about 237** (about 163 if you already pay for Vercel Pro) |
| Closed pilot with 7-day recovery window | add Render Pro workspace 25 | about 329 |
| Plus | payment fees, email route costs (zero if your existing business mailbox is approved), domain renewal if you need a new domain | variable |

**AED 0 recurring is not achievable for real commercial operation** within the approved platforms, because a recoverable database and a scanner need paid compute, and email needs either an exception or a new platform. The staging target of AED 0 remains achievable.

## 9. Optional expenses

Vercel static IPs, Render high availability and read replicas, larger database plans, a second developer, e-invoicing Accredited Service Provider (may become mandatory depending on the tax adviser), a dedicated sending domain.

## 10. Items that would break your platform restrictions

| Item | Why it might be needed | Status |
|---|---|---|
| Email sending service or your existing business mailbox | No approved platform sends email | Needs your exception (Q1) |
| Payment provider (Stripe or Mamo) | Legally required to handle customer funds | Already decided in principle (F01); needs your approval to open the account |
| E-invoicing Accredited Service Provider | May be legally required | Tax adviser to confirm |
| Domain registrar | Sending email and professional URLs | Only if you do not already own a suitable domain |
