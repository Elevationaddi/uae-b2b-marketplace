# Code work still possible without external approvals (deliverable 12)

**Date:** 2026-12-03, after Phase 9K. Your instruction: once independent code-only work is complete, stop adding features and prepare for private staging and founder testing.

## 1. Essential code-only work remaining

**None.** Every feature classified "Launch" in `feature-matrix.md` that does not depend on a provider, an adviser or a spending decision is built and tested. The remaining Launch features are blocked externally:

| Feature | Blocked by |
| --- | --- |
| Live payment provider adapter, including supplier payout onboarding (its endpoints must be marked `@SensitiveAction()` for two-step step-up when built) | Provider eligibility and test-mode access (Q13) |
| Binding tax invoices, credit notes and commission invoices | Tax adviser approval and your VAT facts |
| Final legal texts in the policy system | Lawyer approval (the system to publish them is built) |

## 2. Work that will be needed during staging (not features)

These happen only after you authorise staging; they are setup and verification, not new code:

1. Deploy with the founder setup guide; run migrations and seed through the GitHub workflow.
2. Turn on the outside monitor and confirm a deliberate failure notifies you.
3. Fix any defects you find with the founder testing guide.
4. Measure the client IP header behind Vercel; confirm cookie and admin-origin behaviour on real domains.

## 3. Optional code-only items (not recommended now)

Listed so nothing is hidden. Each could be built without approvals, but none is needed for staging, the sourcing pilot or launch, so per your instruction they are **not** being built unless you ask.

| Item | Benefit | Effort (developer days) |
| --- | --- | --- |
| Direct "move to a new authenticator" for company users (today: recovery codes, then owner or platform reset) | Fewer support requests when a phone is replaced | 1 |
| Passkeys (WebAuthn) as an alternative second step, using an open-source library | Phishing-resistant sign-in | 4 to 6 |
| Scheduled browser smoke test of key screens in the GitHub monitor | Detects a broken screen with healthy endpoints | 1 to 2 (uses more Actions minutes) |
| Supplier performance indicators and delivery SLA alerts | Operations insight | 3 to 5 (planned for the first 3 months) |
| Fraud signals (velocity, mismatched details) | Earlier warnings; manual holds already exist | 4 to 6 (first 3 months) |
| Buyer approval chains and spend limits | Enterprise buyers | 5 to 7 (first 3 months, your Q9) |
