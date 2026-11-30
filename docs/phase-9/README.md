# Phase 9: authorised code-only development

**Authorised:** founder message of 2026-11-30 10:23 UTC. All essential code-only work from the market readiness audit (PR #30, `docs/market-readiness-audit/`), PR after PR, merged after checks pass. Nothing is deployed, provisioned, subscribed or connected; live payments, production email, public registration and real customer data stay disabled. Stops only for genuine founder, legal, financial, infrastructure or provider decisions.

| Workstream | Scope | Status |
|---|---|---|
| 9A | Critical financial defects and security; first P0-01 (suspended supplier payouts) | P0-01 merged (PR #31); security hardening (PR #32) |
| 9B | Admin staff controls, emergency kill switches, operational settings | Not started |
| 9C | Chargebacks (sandbox), reconciliation, failure and recovery handling, statements | Not started |
| 9D | Buyer features, supplier bulk import, certification verification | Not started |
| 9E | Made-to-order stages, partial shipments, structured returns | Not started |
| 9F | Policy versions, legal drafts for UAE lawyer review, tax preparation | Not started |
| 9G | First-party monitoring and in-app alerts | Not started |
| 9H | Production preparation without provisioning, mailbox adapter (not sending), sourcing-only pilot mode | Not started |
| 9I | Browser and integration tests with honest counts | Not started |
| 9J | Re-audit, professional briefing packages, founder questionnaire, final deliverables | Not started |

## 9A / P0-01: suspended suppliers receive no payout

**Defect (audit, roadmap P0-01):** `settlementBlockers` ignored the supplier company's status, so a suspended supplier's eligible orders could still be proposed, approved and sent to the provider.

**Fix (decision P9-1):**
- New holding blocker `supplier_restricted` (company not `APPROVED` or supplier workspace not `ACTIVE`). It is checked wherever eligibility is checked: weekly proposal and manual request (`createSellerPayout`), proposal confirmation, finance approval, provider submission and retries. Explicit error `payout.supplier_restricted`.
- **On suspension** (compliance suspension, licence expiry, approved closure), in the same transaction and under the company row lock (`restrictSupplierSettlement`, `packages/db/src/supplier-restriction.ts`):
  - an automatic `SUPPLIER_SUSPENDED` settlement hold on every unsettled, confirmed, not-cancelled order of the supplier (placed by the admin, or by the system on licence expiry);
  - payouts not yet sent to the provider (`PROPOSED`, `REQUESTED`, `APPROVED`) are cancelled: state `REJECTED`, reason `supplier_restricted:<trigger>`; their orders become `HELD`;
  - a payout already submitted (`PENDING`) is **not** described as cancelled: a `PAYOUT_SUPPLIER_RESTRICTED` reconciliation case opens for finance to follow up with the provider. If the provider later fails it, the order stays held; if the provider pays it, the payment is recorded as the provider reports it and the case stays open;
  - audit records `company.settlement_restricted` (counts), `payout.cancelled_supplier_restricted`, `payout.supplier_restricted_after_submission`.
- **Suspension never releases, transfers or refunds funds.** Refund requests and approvals for buyers stay available.
- **Provider submission** now claims each payout (`APPROVED` → `PENDING`) in a transaction that locks the supplier company (`FOR SHARE`) and the payout, re-checks the supplier and every order (holds, disputes, refunds, reconciliation, remaining amount), and only then calls the provider. A payout that fails the re-check is cancelled with reason `submission_blocked:<blocker>` and audited (`payout.submission_blocked`); finance requests it again once resolved. A concurrent suspension either finishes first (the payout is cancelled before submission) or waits until the claim is recorded (the payout is treated as with the provider and gets a case).
- **Interrupted submissions** (claimed but no provider reference after 2 minutes) are sent again with the same idempotency key, so the provider returns the original transfer. Never for a supplier restricted since then.
- **Reactivation** (compliance reactivation or licence renewal) recomputes settlement but leaves every `SUPPLIER_SUSPENDED` hold active; the audit record shows how many remain.
- **Releasing a supplier suspension hold** needs a finance approver (`admin.payouts.approve`) and is refused while the supplier is still suspended or restricted (`hold.finance_approver_required`, `hold.supplier_still_restricted`). This hold kind cannot be placed by hand.
- Migration `20261217000000_phase9_supplier_suspension_holds` (additive): enum values `OrderHoldKind.SUPPLIER_SUSPENDED` and `ReconciliationKind.PAYOUT_SUPPLIER_RESTRICTED`; `order_holds.placed_by_id` nullable for system-placed holds. API: `placed_by` in hold items is `null` for system holds; hold-create accepts only manual kinds.

**Known limits (recorded, not hidden):**
- A real provider webhook that arrives between the claim and the moment the provider reference is stored would be quarantined as `UNKNOWN_REFERENCE` with a reconciliation case (safe, but needs a finance follow-up). The sandbox cannot produce this.
- Orders of a suspended supplier are not auto-completed after the window (the hold blocks it, as for any hold); buyers can still confirm receipt.
- A live adapter must confirm that the provider honours idempotency keys for transfers; this is a provider question for the payment provider briefing.

**Tests:** `apps/api/test/supplier-suspension.int.test.ts`, 10 tests: the 8 scenarios named by the founder (suspension before eligibility, after eligibility, after proposal, after finance approval, restriction immediately before submission, reactivation with holds still active, concurrent suspension and payout processing including approval racing suspension, unauthorised hold removal), plus a payout already with the provider and licence-expiry suspension.

## 9A: security hardening (decision P9-2)

Code-only fixes for the market readiness audit's security findings that do not need a paid service or a deployment.

| Finding | What changed | Still needed |
|---|---|---|
| SEC-13 weak passwords | Offline check (`packages/contracts/src/password-policy.ts`), no external service: well-known passwords and their simple variants (`P@ssw0rd2026!`), a repeated character or short repeated pattern, keyboard and number sequences (`weak`); the API also refuses a password built mostly from the account's email name or full name (`personal`) at registration, reset and change. Length (12+) stays the main rule. | None |
| SEC-07 targeted lockout | The hard sign-in limit is now per **account and source IP** (10 per 15 minutes), so someone who knows an email cannot lock its owner out from elsewhere; a looser per-account cap (50 per 15 minutes) still stops distributed guessing. After 5 failed sign-ins on an existing account in 15 minutes the owner gets one email (`login_failures`, EN/AR) with a link to reset the password. | Email delivery waits for the production email route (P0-02) |
| SEC-12 webhook noise | Invalid webhook signatures open one reconciliation case per source IP per hour; later attempts increase its `attempts` count. Each attempt is still stored as quarantined evidence. | None |
| SEC-05 client IP | New optional `CLIENT_IP_HEADER` (`x-real-ip`, `x-vercel-forwarded-for` or `x-forwarded-for`); only a valid IP is used, otherwise Express's `TRUST_PROXY` value. Vercel documents that it overwrites these headers at its edge. | Confirm on the first staging deployment which header carries the real client IP through the web-to-API rewrite (compare sign-in audit records from two networks), then set it |
| SEC-08 audit tampering | (a) Tamper-evident audit log: migration `20261218000000_phase9_audit_chain` adds an insertion sequence to audit rows and an append-only `audit_checkpoints` table; the scheduler task `audit.checkpoint` (hourly) records a SHA-256 hash-chain checkpoint over settled rows and re-verifies the whole chain, writing `audit.chain_broken` on a mismatch. Uses PostgreSQL's built-in `sha256()`, no extension. (b) `scripts/sql/least-privilege-roles.sql`: a runtime role `marketplace_app` that can read and write rows but owns no table, so it cannot alter tables or switch off the append-only triggers, and cannot update or delete audit rows. Proven on the local database (update refused, `ALTER TABLE` refused). **Not applied anywhere.** | Apply the role on a database only after authorisation; confirm the host lets the owner create roles; keep the latest checkpoint hash off the database (weekly export) |
| SEC-15 dependency scanning | `.github/dependabot.yml` with routine version bumps switched off (versions stay pinned); GitHub raises security-update pull requests once the founder switches on Dependabot alerts and security updates in the repository settings (free). | Founder: Settings, Code security, enable Dependabot alerts, security updates and secret scanning |

Not code-only, or needing a decision, and therefore not done here: SEC-01 malware scanner (spending decision), SEC-03 database backups (spending decision), SEC-04 chargebacks (9C), SEC-06 two-factor sign-in for company users (mandatory or optional is a founder choice; planned in 9B with staff controls), SEC-09 public database access (accepted risk, documented), SEC-10 alerting (9G), SEC-11 staff lifecycle (9B), SEC-14 deletion (legal), SEC-16/17 (provider confirmation, external test).

**Tests:** `apps/api/test/security-hardening.int.test.ts` (6 tests: lockout from one source while the owner signs in elsewhere and gets one alert; no alert for unknown addresses; weak and personal passwords refused at registration; one webhook case per IP with an attempt count; configured client IP header used in audit records; audit chain verifies, a changed row changes its hash and checkpoints are append-only), `apps/api/src/common/client-ip.test.ts` (3), `packages/contracts/src/password-policy.test.ts` (12).
