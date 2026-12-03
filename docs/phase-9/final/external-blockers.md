# Genuine external launch blockers (deliverable 10)

**Date:** 2026-12-03 (after Phase 9K). Only items that code cannot resolve. Each names who must act. "You" means the founder. No one has been contacted, appointed or paid, and nothing has been bought or connected.

## 1. For private staging (fictional data, AED 0)

| # | Blocker | Who acts | Evidence needed to clear it |
| --- | --- | --- | --- |
| S1 | Vercel plan, allowances and spending controls unknown | You: setup form section D | Screenshots; we confirm the limits in writing |
| S2 | Render workspace configuration unknown (and whether a free database already exists) | You: setup form section E | Screenshots |
| S3 | Written deployment authorisation | You | Your message authorising staging (Q1 approved the architecture only) |

No code is outstanding for staging.

## 2. For the controlled sourcing pilot (no money through the platform)

| # | Blocker | Who acts | Evidence needed |
| --- | --- | --- | --- |
| P1 | Staging running and accepted through the founder testing guide | You, with us | Completed checklist |
| P2 | Company facts: legal name, licensing authority and activities, VAT status (setup form A) | You | Form |
| P3 | Lawyer-approved pilot terms, privacy policy and data-protection position (the 12 policies remain drafts) | You engage a UAE lawyer (scope in `briefings/05-scopes-and-quotation-requests.md`) | Approved texts with sign-off reference entered in the admin portal |
| P4 | Production email: mailbox checks and authorisation (Q2), domain DNS (SPF, DKIM, DMARC) | You (setup form B and F) | Verification, reset and invitation emails delivered from staging to your own address |
| P5 | Paid database with point-in-time recovery, and a passed restore drill | Your spending approval; then us | Drill record: restore point within 15 minutes, service back within 4 hours |
| P6 | Hosted malware scanning | Your spending approval; then us | EICAR refused and a clean file accepted on the hosted service |
| P7 | Vercel plan that permits commercial use (Hobby is for personal, non-commercial use) | Your decision (Q6) | Plan confirmation |
| P8 | Penetration test of staging, Critical and High findings fixed or accepted in writing | You engage a tester (scope in briefing 05) | Report and retest |
| P9 | Staff appointed, including two different super-admins (setup form C) | You | Staff accounts created and enrolled |

## 3. For a controlled payments pilot (adds to section 2)

| # | Blocker | Who acts | Evidence needed |
| --- | --- | --- | --- |
| M1 | Licensed payment provider: eligibility, marketplace model, fees, agreement | You approach Stripe Connect or Mamo when you choose (questions in `payment-provider-questions.md`) | Written answers, signed agreement reviewed by the lawyer |
| M2 | Provider test-mode access, then the live adapter built and tested against it (15 to 25 developer days, cannot start before M1) | Provider, then us | Test-mode journey passed |
| M3 | Tax adviser's approval of the VAT model and document samples; binding invoices and credit notes built (6 to 10 days after approval) | You engage a tax adviser (briefing 05) | Approval reference set as `TAX_APPROVAL_REFERENCE` |
| M4 | Legal approval of the financial rules (holding period, chargeback recovery from suppliers, cancellation and dispute terms; your Q15) | Lawyer | Approved supplier and buyer terms |
| M5 | Two different finance people appointed and enrolled | You | Accounts |
| M6 | Minute-level scheduler (payout runs, reservations, alerts on time) | Vercel plan decision (Q6) | Heartbeat every minute for 24 hours on staging |
| M7 | Your written approval of live payments | You | Message |

## 4. For full public launch (adds to sections 2 and 3)

| # | Blocker | Who acts |
| --- | --- | --- |
| L1 | All 12 policies approved and translated into Arabic by a certified translator | Lawyer, translator |
| L2 | Data retention schedule approved (unlocks automatic deletion) | Lawyer |
| L3 | Render Pro workspace (7-day recovery window instead of 3) or an accepted alternative | Your spending approval |
| L4 | Load test on staging with production-sized data | Staging authorisation, then us |
| L5 | Production launch checklist complete (`checklists-and-paths.md` section 15) | Everyone above |
| L6 | Your written approval of public registration and launch | You |

## 5. Not blockers any more

- Company-user two-step sign-in (Q8): built in Phase 9K (PR #45).
- Outside monitoring when the app or database is down: built (GitHub check, off until you turn it on); its limits are accepted risks listed in `docs/operations/monitoring.md`.
- Buyer approval chains (Q9), deposits and milestones (Q10), native apps (Q11): not required for launch by your decision.
