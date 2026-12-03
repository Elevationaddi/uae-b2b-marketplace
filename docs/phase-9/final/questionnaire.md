# Final founder questionnaire (Phase 9J)

> **Answered by the founder on 2026-12-03 08:28 UTC.** Q1 to Q15 decisions are recorded in `docs/00-decisions.md` ("Founder decisions of 3 December 2026"). Facts F1 to F5 are still pending and are collected in [founder-setup-form.md](founder-setup-form.md). Do not ask these questions again.

**Date:** 2026-12-03. Only questions that are still genuinely open. Not asked again (already decided by you): the five approved platforms (Claude, ChatGPT, Vercel, GitHub, Render); no additional spending yet; your existing accounts on all five; Vercel and Render staging architecture in principle; Frankfurt for fictional staging data; no real customer data in staging; no live payments; no public deployment without authorisation; the two-stage pilot in principle; legal drafts and briefing packages; all code-only work; and every earlier decision in `docs/00-decisions.md` that you approved (Stripe Connect preferred with Mamo fallback, 10% commission, 14-day window, weekly Monday 10:00 payouts with two approvers, 7-day quote validity, three counteroffer rounds, and so on).

Prices are list prices recorded on 2026-11-30 in USD with AED at 3.6725; confirm on the provider's own pricing page before approving. **Nothing is bought, provisioned or contacted until you say so.**

You can answer "accept all recommendations" and list exceptions.

## A. Facts we need from you (no recommendation possible)

| # | Question | Why it matters | Blocks code? |
| --- | --- | --- | --- |
| F1 | Which authority issued the operating company's licence, and which activities does it list? | Decides the data-protection regime and whether extra approval is needed to run a marketplace. | No. Blocks legal approval and pilot. |
| F2 | Is the operating company VAT registered, and what is its TRN? | Decides how commission is invoiced and what documents the platform issues. | No. Blocks binding invoices. |
| F3 | Which domain (already owned) should production use for the website and sender address? | Needed for email authentication (SPF, DKIM, DMARC) and cookies. No domain will be bought. | No. Blocks production email and launch. |
| F4 | Who will fill the operational roles: compliance and support, finance officer, second finance approver (must be a different person), on-call technical contact? | Dual approval cannot work with one person. | No. Blocks pilot with payments. |
| F5 | Screenshots of your Vercel plan and Render workspace (already requested). | Hobby allows only one cron run a day and restricts commercial use; Render plan decides backups. | No. Blocks staging. |

## B. Decisions

### Q1. Private staging authorisation

- **Recommendation:** After F5, authorise private staging on your existing Vercel and Render accounts exactly as in `docs/phase-8/founder-setup-guide.md` (fictional data, password-protected, free database, no card added).
- Alternatives: wait.
- Risks: none financial if you add no payment method; the free Render database expires after 30 days (export first).
- Cost: AED 0 within existing plans.
- Blocks code: no. Blocks founder testing, the penetration test and every later step.

### Q2. Production email method

- **Recommendation:** Use your company's existing business mailbox through the built mailbox adapter (authenticated SMTP), once you confirm with its provider that automated transactional sending is allowed and the daily limits fit (`docs/phase-9/email-mailbox.md` lists the checks). Microsoft 365 is not suitable through this adapter because basic SMTP authentication is being retired there.
- Alternatives: approve one transactional email provider as an exception to the platform list; or no production email (registration then cannot work, because email verification is mandatory).
- Risks: ordinary mailboxes have sending caps and weaker deliverability; bounces are not processed automatically (they arrive in the mailbox).
- Cost: AED 0 if the mailbox already exists.
- Blocks code: no (adapter built). Blocks any pilot with real users.

### Q3. Paid production database on Render

- **Recommendation:** Approve, when the pilot is authorised, a paid Render PostgreSQL instance of about 0.5 CPU and 1 GB RAM (about USD 19, AED 70 per month) with point-in-time recovery, then run the restore drill that proves the 15-minute RPO and 4-hour RTO (`docs/operations/production-preparation.md`).
- Alternatives: smallest paid plan (about USD 6, AED 22 per month; less headroom); not yet (no real data can be stored).
- Risks: Render does not publish an RPO, so it must be measured; the recovery window is 3 days on a Hobby workspace.
- Cost: about AED 70 per month.
- Blocks code: no. Blocks pilot.

### Q4. Render workspace

- **Recommendation:** Keep the current workspace for the pilot (3-day recovery window plus our weekly logical export); decide on Pro (about USD 25, AED 92 per month, 7-day window) before public launch.
- Alternatives: Pro from the start of the pilot.
- Risks: a problem noticed after 3 days must be recovered from the weekly export (up to a week of loss for that data).
- Cost: AED 0 now; about AED 92 per month if Pro.
- Blocks code: no.

### Q5. Malware scanner service on Render

- **Recommendation:** Approve, when the pilot is authorised, one Render service for the built ClamAV gateway with 2 GB memory (ClamAV used 1.04 GiB at idle in our local test) and a small disk for signatures: about USD 25.50 (AED 94) per month.
- Alternatives: not yet (real document uploads, and therefore real company verification and certificates, stay impossible).
- Risks: none beyond cost; scanning fails closed (uploads are refused if the scanner is down).
- Cost: about AED 94 per month.
- Blocks code: no (code built). Blocks pilot.

### Q6. Vercel plan (after F5)

- **Recommendation:** If you are on Hobby, stay on it for private staging (daily cron; staff run checks on demand) and upgrade to Pro (USD 20, about AED 73 per user per month) only when the pilot is authorised, because the pilot needs minute-level scheduling and commercial use.
- Alternatives: upgrade now; or stay on Hobby and run the scheduler from a GitHub Actions schedule (every 5 minutes at best, uses Actions minutes) if Vercel's terms allow your use.
- Risks: on Hobby, payout runs, reservation expiry and alerts are delayed to once a day; commercial use may breach Hobby terms.
- Cost: AED 0 now; about AED 73 per user per month on Pro.
- Blocks code: no.

### Q7. Second private storage for backups and exports

- **Recommendation:** A second private Vercel Blob store in your account for weekly database exports and exports before each migration, if your plan includes it without overage.
- Alternatives: no second copy (Render's own backups only).
- Risks without it: losing the Render account or noticing a problem after the recovery window means losing data.
- Cost: AED 0 within plan limits; usage beyond the plan would be billed, so it needs your check first.
- Blocks code: no.

### Q8. Two-factor sign-in for company users (security finding SEC-06)

- **Recommendation:** Build it now as optional for everyone and mandatory for company owners and finance roles. About 3 developer days, no cost.
- Alternatives: optional for everyone; mandatory for everyone; not at launch.
- Risks without it: a stolen owner or finance password allows orders and refund requests on that company's behalf.
- Cost: AED 0.
- Blocks code: **yes**, this is code we have not built because the choice is yours.

### Q9. Buyer approval workflow and spending limits (D10)

- **Recommendation:** Not at launch. The role model already separates who may buy from who may only view, and PO references are built. Add approvals and limits in the first three months if pilot buyers ask for them.
- Alternatives: build before launch (about 5 to 7 developer days).
- Risks: larger buyers may expect approval chains.
- Cost: AED 0.
- Blocks code: only if you choose to build it now.

### Q10. Payments for custom manufacturing (D13)

- **Recommendation:** Full payment at order for launch; deposits and milestone payments later, only if the provider supports them.
- Alternatives: deposits and milestones before launch (depends on the provider; 5 or more developer days after provider confirmation).
- Risks: some manufacturers want a deposit; full prepayment may deter some buyers.
- Cost: AED 0 code; provider-dependent.
- Blocks code: no.

### Q11. Mobile scope (D01)

- **Recommendation:** Responsive web only at launch (built and tested at 360 px and on an iPhone profile); native apps later.
- Alternatives: native apps for launch (months of work, new store accounts outside the approved platforms).
- Cost: AED 0.
- Blocks code: no.

### Q12. Pilot size and categories

- **Recommendation:** Invitation-only sourcing pilot with 10 to 20 suppliers and 20 to 50 buyers in the three decided categories (fashion and textiles, packaging and printing, food and beverage), using the built sourcing-only mode (no checkout).
- Alternatives: a different size or categories.
- Risks: too few suppliers per category gives buyers too little choice.
- Cost: AED 0 beyond Q2 to Q6.
- Blocks code: no.

### Q13. Which payment provider to approach first, and who pays provider fees

- **Recommendation:** Approach Stripe Connect first with the questions in the payment provider briefing (it is your preferred provider); in parallel ask Mamo the same questions, because Stripe does not list corporate bank transfer for the UAE. Platform bears card fees at launch and the fee policy says so; review after three months.
- Alternatives: Mamo first; pass fees to suppliers (needs supplier agreement wording).
- Risks: provider underwriting can take weeks; start early.
- Cost: no fixed fee to ask; transaction fees only after go-live (about 2.9% to 3.4% of volume in the worked example).
- Blocks code: no; the live adapter is built once the provider confirms eligibility and gives test-mode access.

### Q14. Professional advisers

- **Recommendation:** Use the four briefing packages to obtain quotes from a UAE lawyer and a UAE tax adviser now (their lead times are longest), and from a penetration tester once staging is deployed.
- Alternatives: lawyer and tax adviser only; later.
- Risks of delay: legal and tax approvals gate public registration, checkout and invoices; the pen test gates any real data.
- Cost: one-time professional fees, unknown until quoted. We have not contacted anyone.
- Blocks code: no.

### Q15. Approval of provisional business rules

The rules below are built and marked provisional in `docs/00-decisions.md`. **Recommendation:** approve them as they are, subject to the lawyer's and tax adviser's later comments. The ones with real commercial effect are listed first:

| Rule | Summary |
| --- | --- |
| P9-6 | Lost chargeback: supplier bears its share of the order, platform bears its commission share; recovery from future payouts. |
| P9-13 | Partial shipments: the 14-day window starts at the last proven delivery; no full cancellation after a part has left. |
| P9-1 | Any suspension or restriction (including licence expiry) holds the supplier's payouts; only a finance approver releases holds after reactivation. |
| P9-14 | Returns are requested by support inside a dispute; made-to-order goods normally only for defects. |
| P9-20 | Sourcing-only pilot mode: quote selection records an award but never creates an order or payment. |
| P9-4, P9-5 | Emergency controls (super-admin, reason, fresh TOTP) and bounded operational settings. |
| P9-7, P9-8 | Daily reconciliation; failed payouts hold the supplier; poison events quarantined after 5 attempts. |
| P9-9 | Monthly supplier statements computed from the ledger. |
| P9-11, P9-17 | Bulk import up to 500 products as drafts (all-or-nothing); bulk stock and price update from the catalogue export. |
| P9-12, P9-18 | Certificate badge only after compliance verifies with the issuer; renewal reminders. |
| P9-15 | Policy acceptance mapping (which policies at registration, company submission and checkout). |
| P9-16 | In-app alerts only (no off-platform notifications). |
| P9-19 | One order-linked conversation per order. |
| P9-21, P9-22 | Mailbox email adapter and own ClamAV (prepared, not active). |
| P8-25, P8-26 | Credit-note drafts only; free sample fulfilment without an order. |

- Alternatives: change any rule (tell us which).
- Cost: AED 0.
- Blocks code: no; a change would be implemented as code.

## C. Summary: what each answer unlocks

| Unlocks | Needs |
| --- | --- |
| Private staging and founder testing | F5, Q1 |
| Penetration test | Q1, Q14 |
| Sourcing-only pilot with real companies | F1, F3, F4, Q2 to Q6, Q12, lawyer-approved pilot terms, pen test |
| Payments pilot | All of the above plus provider approval (Q13), tax approval (F2), approved policies, restore drill |
| Public launch | All of the above plus Q4 (Pro) decision, legal retention schedule, binding invoices |
