# Founder action checklist, production launch checklist and shortest paths (deliverables 14, 15, 19, 20, 21)

**Date:** 2026-12-03, updated after Phase 9K the same day. Genuine external blockers are listed in [external-blockers.md](external-blockers.md). Question numbers refer to [questionnaire.md](questionnaire.md).

## 14. Founder action checklist

| # | Action | Unlocks | Cost |
| --- | --- | --- | --- |
| 1 | Send the Vercel plan and Render workspace screenshots (F5) | Staging plan check | AED 0 |
| 2 | Give written authorisation for private staging (Q1) | Staging, founder testing | AED 0 |
| 3 | Follow `docs/phase-8/founder-setup-guide.md` steps with us, pasting secrets directly into Vercel/GitHub (never in chat) | Staging running | AED 0 |
| 4 | Run the founder testing guide on staging and report defects | Acceptance of functionality | AED 0 |
| 5 | Answer F1 to F4 (licence authority, VAT/TRN, domain, staff roles) | Legal, tax and pilot planning | AED 0 |
| 6 | ~~Decide Q8 (company two-factor sign-in)~~ Done: approved and built 2026-12-03 (PR #45) | – | AED 0 |
| 7 | Decide Q15 (provisional rules) | Rules final, subject to advisers | AED 0 |
| 8 | Obtain quotes from a UAE lawyer and tax adviser using the briefings (Q14) | Legal and tax approvals | Fees when you engage |
| 9 | Ask Stripe (and Mamo) the provider questions (Q13) | Live payment adapter | AED 0 to ask |
| 10 | In GitHub settings, switch on Dependabot alerts and secret scanning where your plan includes them | Security alerts | AED 0 |
| 11 | Check your business mailbox provider allows automated transactional sending (Q2) | Production email | AED 0 |
| 12 | When ready for the pilot: approve Q3, Q5, Q6 (and Q7) | Pilot infrastructure | about AED 174 per month, or about AED 247 if a Vercel Pro seat is needed (`infrastructure-plan.md`) |
| 13 | Obtain a penetration test quote once staging runs | Pen test | Fee when you engage |
| 14 | Appoint the operational staff (two different finance people) | Dual approvals work | Staff costs |

## 15. Production launch checklist

Each line must be true, with evidence, before public launch. "Code" lines are done; the rest are open.

| Area | Requirement | State |
| --- | --- | --- |
| Code | All features classified Launch in `feature-matrix.md` built and tested | Open: provider adapter, binding invoices (company two-step sign-in done, PR #45) |
| Code | CI green on `main` (lint, typecheck, unit, PostgreSQL integration, browser tests on four profiles, production refusal) | Done for every merged PR |
| Legal | Licence and intermediary opinion received | Open |
| Legal | Twelve policies approved with sign-off references; Arabic translations | Open |
| Legal | Data protection memo; hosting location confirmed | Open |
| Legal | Retention schedule approved | Open |
| Tax | VAT model approved; `TAX_APPROVAL_REFERENCE` set; documents match samples | Open |
| Payments | Provider agreement signed; test-mode journey passed (see payment briefing section 7) | Open |
| Payments | Live keys entered by the founder; webhooks verified on production | Open |
| Infrastructure | Paid database with PITR; least-privilege role applied | Open |
| Infrastructure | Restore drill passed: RPO 15 minutes, RTO 4 hours, recorded | Open |
| Infrastructure | Scanner deployed (2 GB, blocking signature reload, measured locally); EICAR refused; outage refuses uploads | Open |
| Infrastructure | Outside uptime monitor on (GitHub `MONITOR_URL`, `MONITOR_TOKEN`); a deliberate failure notifies the on-call contact | Open (built, off) |
| Infrastructure | Vercel plan permits commercial use and minute scheduling; heartbeat every minute for 24 hours | Open |
| Infrastructure | Production email authenticated (SPF, DKIM, DMARC); verification, reset and invitation emails delivered | Open |
| Infrastructure | Production refusal check passes with production settings | Code done; run on production |
| Security | Penetration test: Critical and High fixed or accepted in writing | Open |
| Security | GitHub alerts and secret scanning on; no open High | Open |
| Operations | Staff appointed; two finance approvers enrolled with TOTP; company owners and finance users enrolled (enforced by the server) | Open (staff); enforced in code |
| Operations | Incident response, rollback and restore runbooks rehearsed once on staging | Open |
| Operations | Emergency controls rehearsed | Open |
| Business | Founder's written approval of launch, live payments and public registration | Open |

## 19. Shortest remaining path to private staging

1. You send F5 screenshots (minutes).
2. We confirm plan limits in writing (same day).
3. You give written authorisation (Q1).
4. Guided setup with us following `founder-setup-guide.md` steps 1 to 9 (about half a day of your time): create the Render free database (after checking none exists), the Vercel projects, paste secrets, run migrations and seed through the GitHub workflow.
5. Smoke test and founder testing guide (one to two days).

**No code is outstanding for staging. Cost: AED 0.**

## 20. Shortest remaining path to a controlled sourcing pilot (no money through the platform)

1. Private staging running and accepted (path 19).
2. F1 to F4 answered; lawyer engaged for pilot terms, privacy policy and data protection memo (external lead time, typically weeks).
3. ~~Company two-factor sign-in~~ built (PR #45).
4. Approve Q2 (mailbox), Q3 (database), Q5 (scanner), Q6 (Vercel plan), Q7 (export store): about AED 174 to 247 per month (`infrastructure-plan.md`).
5. We deploy production-grade database, scanner and email; run the restore drill; apply the least-privilege role (2 to 3 days of our work).
6. Penetration test on staging and fixes (tester's lead time plus 3 to 5 days of fixes).
7. Approve the pilot policies in the admin portal with the lawyer's references; switch `TRADING_MODE=sourcing_only`; invite pilot companies (Q12).

**Critical path: the lawyer's pilot terms and the pen test, not code.**

## 21. Shortest remaining path to full commercial launch

1. Sourcing pilot running (path 20).
2. Provider eligibility confirmed and test-mode access (Q13); live adapter built and tested in test mode (15 to 25 days of code).
3. Tax adviser's approval and samples (F2); binding documents built (6 to 10 days).
4. All twelve policies approved and translated; retention schedule approved.
5. Payments pilot with a few invited companies after the restore drill and your written approval of live payments.
6. Render Pro decision (Q4); load test; launch checklist complete; your written approval of public registration.

**Code after unblocking: about 25 to 40 developer days. External lead times (provider underwriting, legal and tax review) are likely to be longer and should start now.**
