# Production launch checklist

**Date:** 2026-11-30. A box is ticked only with linked evidence (PR, test run, drill record or written approval). Builds on `docs/phase-8/production-readiness-checklist.md`; roadmap IDs refer to [REMAINING_DEVELOPMENT_ROADMAP.md](REMAINING_DEVELOPMENT_ROADMAP.md).

## Gate 1: private staging (fictional data)
- [x] Code ready for Option A staging (PR #21, #28); production refusal verified 2026-11-30
- [x] Local regression green on `194410a`: 317 unit/integration, 76 browser (Chromium + phone), lint, typecheck, build, audit (2026-11-30)
- [ ] Founder screenshots: Vercel, GitHub, Render (action checklist 1-3)
- [ ] Project budgets with pause set (action 4)
- [ ] Scheduler decision for the plan (Q4)
- [ ] Written staging authorisation (action 32)
- [ ] Deployed; smoke tests; tenant probes; client IP verified (P1-18)
- [ ] Restore drill on Render staging
- [ ] Founder acceptance test completed (action 30)

## Gate 2: sourcing pilot with real businesses, no money through the platform (if Q6 A)
- [ ] P0-01 suspension defect fixed
- [ ] P0-02 production email route live and tested
- [ ] P0-03 scanner live, fails closed
- [ ] P0-04 paid database, least-privilege role, timed drill proving RPO 15 min / RTO 4 h
- [ ] P0-09 Vercel plan permits commercial use; scheduler every minute
- [ ] P0-10 alerting tested
- [ ] P0-12 runbooks rehearsed
- [ ] P1-10 staff lifecycle and P1-11 emergency switches
- [ ] P0-07 lawyer-approved terms, privacy and cookie notices published; consent recorded
- [ ] Data-transfer legal opinion received
- [ ] Production environment separate from staging (projects, database, Blob store, secrets)
- [ ] Checkout disabled (`PAYMENT_MODE=disabled`, `TRADING_ENABLED=false`) and clearly communicated
- [ ] Native Arabic review and manual accessibility review of pilot journeys
- [ ] Staff acceptance testing (compliance, support, finance)
- [ ] Pilot participants and scope approved (Q7); written production authorisation

## Gate 3: real payments
- [ ] Provider approval in writing; C-23 and C-24 answered
- [ ] P0-05 adapter, supplier onboarding and reconciliation certified in provider test mode
- [ ] P0-06 chargebacks and clawbacks
- [ ] P0-08 binding invoices, credit notes, commission invoices approved by the tax adviser; `TAX_APPROVAL_REFERENCE` set
- [ ] Supplier and buyer agreements cover payouts, fees, chargebacks and disputes (lawyer)
- [ ] Payout operations runbook rehearsed with two finance approvers
- [ ] First live transactions limited in value and number; daily reconciliation reviewed
- [ ] Founder approval of `FEATURE_REAL_PAYMENTS=true`

## Gate 4: public commercial launch
- [ ] Independent penetration test; High and Critical fixed or accepted in writing (P0-11)
- [ ] P1 items required for launch delivered (at least P1-01 if provider supports bank transfer, P1-03, P1-12, P1-13, P1-17, P1-19)
- [ ] Load test at expected launch volume on production configuration
- [ ] Restricted-products policy and retention schedule approved
- [ ] E-invoicing position confirmed by tax adviser
- [ ] Public registration enabled; staging password removed only in production
- [ ] Founder launch sign-off recorded in `docs/00-decisions.md`
