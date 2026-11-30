# Founder decision questionnaire

**Date:** 2026-11-30. One consolidated list. Every question was checked against `docs/00-decisions.md` (A01-A15, D01-D15, F01-F13, P3-1 to P8-26, FD-01 to FD-21) and your messages of 28 and 29 November; nothing already decided is asked again. Already decided and **not** asked: Stripe Connect preferred with Mamo fallback, 10% commission on merchandise ex VAT and delivery, disclosed-intermediary model pending tax approval, 14-day dispute window, weekly payouts Monday 10:00 UAE with two finance approvers, 7-day quote validity, counteroffers up to 3 rounds, the five approved platforms, AED 0 staging target, Option A as staging architecture, RPO 15 minutes and RTO 4 hours.

Answer with the question number and letter, for example "Q1 A, Q2 A, ...". **Recommended** answers are marked; you can simply reply "accept all recommendations" and add exceptions.

## A. Platform exceptions and spending (needed before a pilot with real businesses)

**Q1. Production email.** No approved platform can send email, and registration requires email verification.
- **A (recommended).** Allow sending through your company's existing business mailbox (authenticated SMTP) as a limited exception. No new subscription; suitable for a pilot; sending caps apply.
- B. Approve one transactional email provider as an exception.
- C. Self-host a mail server on a paid Render service (poor deliverability; not recommended).
- D. No exception: production registration stays impossible.

**Q2. Production database.** Approve a paid Render PostgreSQL database with point-in-time recovery when the pilot is authorised?
- **A (recommended).** 0.5 CPU / 1 GB plan, USD 19 per month (about AED 70).
- B. Smallest plan, USD 6 per month (about AED 22), upgrade later.
- C. Not yet (no real data can be stored).

**Q3. Malware scanner.** Approve a Render service for ClamAV (1 CPU / 2 GB, USD 25 per month plus about USD 0.50 disk, about AED 94) when the pilot is authorised?
- **A (recommended).** Yes.
- B. Not yet (real document uploads, and therefore real company verification, stay impossible).

**Q4. Vercel plan.** Please send the plan screenshots already requested. If the plan is Hobby:
- **A (recommended).** Upgrade to Pro (USD 20 per user per month) only when the pilot is authorised; use staging on Hobby until then with a GitHub Actions schedule every 15 minutes (configuration change, uses Actions minutes).
- B. Upgrade to Pro now so staging behaves exactly like production.
- C. Stay on Hobby (scheduler once a day; and commercial use must be allowed by Vercel's terms).

**Q5. Render workspace for production.**
- **A (recommended).** Keep the Hobby workspace (3-day recovery window) for the pilot, and decide on Pro (USD 25 per month, 7-day window) before public launch.
- B. Pro workspace from the start of the pilot.

## B. Launch strategy

**Q6. Shortest path to real businesses.** Payment provider approval and tax approval can take weeks.
- **A (recommended).** Two-step pilot: first a **sourcing pilot** with real verified companies using catalogue, RFQs, quotations, samples and messaging, with checkout switched off (no money through the platform), then switch on payments once the provider, tax adviser and lawyer have approved. Needs Q1, Q2, Q3, legal terms for the pilot and your approval of the pilot scope.
- B. Wait and launch everything at once when payments are approved.

**Q7. Pilot size and scope.** Suggested: 10 to 20 suppliers and 20 to 50 buyers in the three priority categories already decided (Fashion & Textiles, Packaging & Printing, Food & Beverage), invitation only.
- **A (recommended).** As suggested.
- B. Different size or categories (please state).

## C. Policy gaps found by the audit

**Q8. Partial shipments (when built).** When does the 14-day dispute window start?
- **A (recommended).** From verified delivery of the last shipment; earlier shipments can still be disputed within that window.
- B. Separately for each shipment.

**Q9. Card chargebacks.** Who bears a chargeback the platform loses?
- **A (recommended).** The supplier when the chargeback concerns goods or delivery (recovered from future payouts, stated in the supplier agreement); the platform when caused by platform error or fraud the platform should have caught. Final wording by the lawyer.
- B. Always the platform.
- C. Always the supplier.

**Q10. Payouts during suspension.**
- **A (recommended).** Compliance or fraud suspension holds all of that supplier's payouts automatically until released by finance; licence expiry alone does not hold payouts for orders already delivered.
- B. Any suspension, including licence expiry, holds all payouts.

**Q11. Two-factor sign-in for company users (buyers and suppliers).**
- **A (recommended).** Optional for everyone, mandatory for company owners and finance roles.
- B. Optional for everyone.
- C. Mandatory for everyone.

**Q12. Buyer procurement controls (D10, still open).**
- **A (recommended).** PO reference at launch (P1-03); approval workflow and spend limits in the first three months (P2-04).
- B. Approval workflow before launch.

**Q13. Custom manufacturing payments (D13, still open).**
- **A (recommended).** Full payment at order for launch; deposits and milestones later, subject to provider support.
- B. Deposits and milestones before launch.

**Q14. Mobile scope (D01, still open).**
- **A (recommended).** Responsive web only at launch; native apps later.
- B. Native apps required for launch.

## D. Professional services and approvals

**Q15. Professional advisers.** May we prepare briefs so you can obtain quotes from a UAE lawyer, a tax adviser and an independent penetration tester?
- **A (recommended).** Yes, all three now (their lead times are longer than the remaining development).
- B. Lawyer and tax adviser now, penetration tester after staging.

**Q16. Legal document drafts.** Decision F11 asked for 12 drafts for lawyer review; none exists yet.
- **A (recommended).** We draft all 12 in English (Arabic after legal approval) as clearly marked drafts for the lawyer.
- B. The lawyer drafts from scratch.

## E. Information we need (facts, not decisions)

**Q17.** Which authority issued your trade licence (mainland department of economic development, or which free zone, for example DIFC or ADGM), and which licence activities are listed? This decides which data-protection law applies.

**Q18.** Is the operating company registered for VAT, and does it have a TRN?

**Q19.** Do you already own a domain that production could use for the website and for sending email?

**Q20.** Who will fill the launch roles in the founder action checklist (compliance and support, finance officer, second finance approver, on-call technical contact)? Dual approval needs two different finance people.

## F. Approval of this audit

**Q21. Roadmap.**
- **A (recommended).** Approve the roadmap and start with P0-01 (suspension defect, code only, AED 0), then the code-only P0 and P1 items in the recommended order while external items progress.
- B. Approve with changes (please state).
