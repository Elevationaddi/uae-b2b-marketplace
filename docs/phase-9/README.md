# Phase 9: authorised code-only development

**Authorised:** founder message of 2026-11-30 10:23 UTC. All essential code-only work from the market readiness audit (PR #30, `docs/market-readiness-audit/`), PR after PR, merged after checks pass. Nothing is deployed, provisioned, subscribed or connected; live payments, production email, public registration and real customer data stay disabled. Stops only for genuine founder, legal, financial, infrastructure or provider decisions.

| Workstream | Scope | Status |
|---|---|---|
| 9A | Critical financial defects and security; first P0-01 (suspended supplier payouts) | P0-01 merged (PR #31); security hardening (PR #32) |
| 9B | Admin staff controls, emergency kill switches, operational settings | Staff lifecycle (P9-3, PR #33 merged); emergency controls (P9-4) and operational settings (P9-5), PR #34 merged |
| 9C | Chargebacks (sandbox), reconciliation, failure and recovery handling, statements | Chargebacks and supplier recoveries (P9-6, PR #35); settlement reports and daily reconciliation (P9-7); failure and recovery handling (P9-8); supplier statements (P9-9) |
| 9D | Buyer features, supplier bulk import, certification verification | PO references everywhere and Buy again (P9-10); bulk product import (P9-11); platform-verified certificates (P9-12) |
| 9E | Made-to-order stages, partial shipments, structured returns | Built (P9-13, P9-14), PR #40 |
| 9F | Policy versions, legal drafts for UAE lawyer review, tax preparation | Built (P9-15; tax preparation in [tax-preparation.md](tax-preparation.md)), PR #41 merged |
| 9G | First-party monitoring and in-app alerts | Built (P9-16), PR #42 merged |
| 9H | Production preparation without provisioning, mailbox adapter (not sending), sourcing-only pilot mode | Built (P9-20, P9-21, P9-22), PR #43 merged |
| 9I | Browser and integration tests with honest counts | Section 16 browser journeys and a database-outage test, PR #44; results in `docs/testing/test-results.md` |
| 9J | Re-audit, professional briefing packages, founder questionnaire, final deliverables | Done: [final/](final/README.md) (21 deliverables), PR #44 |
| 9K | Company-user two-step sign-in (founder Q8), outside uptime monitor, focused verification, 12 final deliverables | Done: PR #45 (merged 6e9e1d2), PR #46; [final/README.md](final/README.md) |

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

## 9B: staff lifecycle (decision P9-3)

Closes audit finding SEC-11 (no way to invite, suspend or recover staff without a database operator). Admin public registration stays impossible; `admin:create` remains for the first super-admin.

| Capability | How it works |
|---|---|
| Invitation | A super-admin (`admin.staff.manage`) enters email, name, roles, email language, a reason and a **fresh authenticator code**. The invitee gets a 72-hour single-use link (`admin_invitation`, EN/AR) to `/[locale]/admin/accept-invitation#token=...` on the admin origin. Setting a password applies the same weak and personal password rules as everyone else. The first sign-in lands on mandatory TOTP enrolment; nothing else is reachable until it is done. Re-inviting a still-pending invitee issues a new link and cancels the old one. An email that already has an account is refused (`staff.email_in_use`). |
| Suspension and reactivation | Reason plus fresh authenticator code. Suspension sets the account to DISABLED, ends every session at once, cancels outstanding links and any pending authenticator reset. Nobody can suspend themselves, and the last active super-admin cannot be suspended. Reactivation also needs a reason and a code. |
| Lost authenticator (no bypass) | Dual control. Super-admin A requests a reset for an active, enrolled staff member after confirming identity outside the platform (reason required). A **different** super-admin B, who is neither the requester nor the account holder, approves with a reason and a fresh authenticator code within 24 hours, or rejects. Approval removes the authenticator secret and every recovery code and ends all sessions; the password is unchanged, so the person still needs it and must enrol a new authenticator before doing anything. One pending request per person; expired requests cannot be approved. The person is emailed (`admin_mfa_reset`). |
| Recovery codes | Any admin can generate a new set of 10 from **My security** (the email link in the admin header) with a current authenticator code; the old set stops working. |
| Activity history | Each staff row links to the audit log filtered to that person (`/admin/audit?actor_id=`). The staff list shows last sign-in, invitation pending and reset pending. |

Every action writes an audit record (`staff.invited`, `staff.reinvited`, `staff.invitation_accepted`, `staff.suspended`, `staff.reactivated`, `staff.mfa_reset_requested`, `staff.mfa_reset_approved`, `staff.mfa_reset_rejected`, `admin.mfa_recovery_codes_regenerated`; failed step-ups write `admin.step_up_failed`).

**Migration:** `20261219000000_phase9_staff_lifecycle` (additive): token purpose `ADMIN_INVITE`; table `admin_mfa_resets` with checks that the requester is not the target, that a decided request has a decider different from the requester and the target, and a partial unique index allowing one pending request per person.

**API:** `POST /admin/staff/invitations`, `POST /admin/staff/{id}/suspend`, `POST /admin/staff/{id}/reactivate`, `GET /admin/staff/mfa-resets`, `POST /admin/staff/{id}/mfa-reset`, `POST /admin/staff/mfa-resets/{id}/approve`, `POST /admin/staff/mfa-resets/{id}/reject` (all `admin.staff.manage`), `POST /admin/auth/invitations/accept` (public, rate limited), `POST /admin/auth/mfa/recovery-codes` (signed-in admin). All in `docs/api/openapi.json`.

**Screens:** staff page (invite, suspend, reactivate, request reset, pending resets with approve and reject, activity link), accept invitation, My security; EN and AR.

**Limits:** emails go to the outbox like all others and are delivered only once a production email route exists (P0-02). With fewer than two other active super-admins, a lost authenticator can only be recovered with the person's own recovery codes or the operator command; staffing is a founder decision.

**Tests:** `apps/api/test/staff-lifecycle.int.test.ts` (6 tests: invitation with step-up, personal password refused, single-use link, forced enrolment; refusal for non-super-admins and existing emails; suspension with session revocation, self refused, reactivation; dual-control reset including self-approval refused, wrong code, sessions ended, enrolment forced, email sent, no second approval; rejection and expiry; recovery-code regeneration), `e2e/tests/staff.spec.ts` (invite through the UI, accept, forced enrolment, suspend, My security; desktop and 360 px).

## 9B: emergency controls (decision P9-4)

Super-admins (new capability `admin.platform.control`) can pause nine platform functions from **Emergency controls** in the admin portal. Each pause or resume needs a reason and a fresh authenticator code and writes `platform.switch_paused` or `platform.switch_resumed` to the audit log. State lives in the database (`platform_switches`, migration `20261220000000_phase9_platform_switches`), so every API instance and the worker agree; each API instance re-reads it at most every 3 seconds. A paused function answers HTTP 503 with `platform.paused.<KEY>`, shown to users in English or Arabic, and a notice at the top of every company and public page lists what is paused.

| Switch | What is refused | What happens to work in progress |
|---|---|---|
| Maintenance mode | Every change by company users | Reading, sign-in and sign-out, password reset and change, and ending sessions still work. Staff tools, payment provider webhooks, the sandbox provider and scheduled tasks are never paused. |
| Registration | Creating accounts | Existing users sign in; verification links still work. |
| Company onboarding | Creating companies, submitting verification | Compliance keeps reviewing submitted cases. |
| Product submissions | Submitting products for review, publishing a storefront | Drafts stay editable; live listings stay live. |
| Checkout | Starting a checkout, accepting a quote | Started checkouts can still be paid (unless payments are paused); reservations expire as usual and release stock. |
| Payments | Starting a payment | Payments already started finish; webhooks are always processed; unpaid checkouts expire and release stock. |
| Payout submission | Sending approved payouts to the provider (worker) | They stay APPROVED and are sent automatically on resume; payouts already with the provider are unaffected; requests and approvals continue. |
| Refund submission | Sending approved refunds to the provider (worker) | Same as payouts. |
| File uploads | Every multipart upload on the company side | Uploaded files stay available. |

**Provisional rules (P9-4, for the founder):** only super-admins can pause (not finance or compliance); a quote acceptance counts as checkout because it starts the payment deadline; a long payments pause can let quote payment deadlines (72 hours) and reservations (15 minutes) run out, and there is no automatic extension yet.

**Tests:** `apps/api/test/platform-switches.serial.test.ts` (5 tests: only super-admins, wrong code and missing reason refused, unknown switch; registration paused and resumed, public status, double pause refused, audit; maintenance refuses company changes while reading, sign-in and staff tools work; onboarding and uploads; payout and refund submission leave approved items waiting). Because the switches are platform-wide, these run alone after the parallel suite (`vitest.serial.config.ts`, part of `pnpm test`).

## 9B: operational settings (decision P9-5)

Four limits that previously needed a code or environment change can be adjusted by super-admins on **Operational settings** (`admin.platform.control`), each within fixed bounds checked by both the API and the database (migration `20261220000100_phase9_operational_settings`). Each change needs a reason and a fresh authenticator code and writes `settings.changed` with the previous and new value. New values apply to new work only.

| Setting | Default | Bounds | Applies to |
|---|---|---|---|
| Open support tickets per company | 10 (C-17) | 1 to 100 | New tickets of companies without their own exception |
| Auto-close resolved tickets after | 7 days (C-16) | 1 to 60 days | The next run of the auto-close task |
| Time to pay after accepting a quote | `QUOTE_PAYMENT_WINDOW_HOURS`, 72 hours (A05) | 12 to 336 hours | Quotes accepted after the change |
| Stock reservation at checkout | `RESERVATION_MINUTES`, 15 minutes | 5 to 120 minutes | Checkouts started after the change |

Deliberately excluded because they are founder, financial or legal decisions: commission (its own versioned policy, C-05), dispute window, payout schedule, VAT treatment and data retention. The founder-approved defaults stay in force until someone changes them, and every change is visible on the screen and in the audit log.

**Tests:** one more test in `platform-switches.serial.test.ts` (bounds, unknown key, unchanged value refused, change applied to a company's support limit, audit with previous and new value, finance refused); `e2e/tests/platform.spec.ts` views both screens.

## 9C: chargebacks and supplier recoveries (decision P9-6, roadmap P0-06)

Card chargebacks now have a complete, sandbox-only flow. A chargeback arrives as a signed provider notice (`chargeback.opened`, `chargeback.won`, `chargeback.lost`) through the same webhook intake and worker as payments, refunds and payouts; nothing is set by hand. Migration `20261221000000_phase9_chargebacks` adds `chargebacks`, `chargeback_allocations`, `supplier_recoveries` and `payout_recoveries`.

| Event | What happens |
|---|---|
| Opened | The amount must not exceed what is left of the captured payment after refunds and other chargebacks (otherwise an `AMOUNT_MISMATCH` reconciliation case, nothing else changes). It is split across the checkout's orders in proportion to what is left of each, and within an order between the supplier's share and the commission in the order's own proportion. Every affected order is held (`chargeback_open` blocker); payouts not yet with the provider that contain such an order are cancelled (`chargeback_opened:CBK-…`). Refunds on the order are refused while it is open. Ledger: `chargebacks_pending` debit, `psp_clearing` credit. Suppliers' owners and finance members are notified. |
| Won | The funds come back (reverse journal); the hold ends and the order returns to the normal eligibility rules. |
| Lost | The platform bears its commission share (`platform_fee_revenue` debit). For an order not yet paid out, the supplier's share is no longer payable (`seller_payable` debit) and the rest of the order, if any, stays payable. For an order already paid out, or whose payout is already with the provider, the supplier's share becomes a **supplier recovery** (`REC-…`, `supplier_recovery_receivable` debit). |

**Recoveries.** Open recoveries are deducted, oldest first, from the supplier's next payouts; the payout records the deduction (`payout_recoveries`) and its amount is the net. A payout is never zero: if recoveries would cover it all, it is refused (`payout.offset_by_recovery`) and the orders stay eligible until finance settles the recovery. When the payout is paid, the deduction is posted (`supplier_recovery_receivable` credit) and fully covered recoveries become `RECOVERED`. A finance approver can settle what is left outside payouts, as repaid outside the platform or written off, with a reason and a fresh authenticator code (refused while a payout that deducts it is still in progress); both post balanced journals (`external_receipts` or `chargeback_losses`).

**Screens.** Admin **Chargebacks** (`/admin/chargebacks`, `admin.finance.read`): overview, chargebacks with their split by order and evidence notes, recoveries with settle dialog; sandbox-only simulation of a chargeback and its decision when `PAYMENT_MODE=mock`. Supplier **Finance** now shows its share of open and lost chargebacks, what it owes back, recoveries, and the deduction on each payout.

**Provisional decision P9-6 (founder and legal to confirm, audit Q9):** the supplier bears its share of a lost chargeback and the platform its commission share; recoveries are deducted from later payouts. The supplier agreement must say so before go-live. Evidence is submitted to the provider outside the platform until a live provider is connected (C-23/C-24 provider questions).

**Tests:** `apps/api/test/chargebacks.int.test.ts`, 9 tests (split rounding; opened, refund and payout refused, won; lost before payout; partial loss; payout cancelled; lost after payout with recovery deducted and settled; payout fully offset and write-off with TOTP and authorisation; quarantine of an excessive amount, evidence note, summary; tenant isolation); `e2e/tests/chargebacks.spec.ts` checks the finance screen and its sandbox labels. Payment event processing in tests now waits for events a parallel test file was processing (`processEvents` helper), which removes an intermittent failure in `commerce.int.test.ts`.

## 9C: settlement reports and daily reconciliation (decision P9-7, part of roadmap P0-05)

The provider's daily settlement report is now matched against the platform's own records. Migration `20261222000000_phase9_settlement_reports` adds `settlement_reports` and `settlement_report_lines` (both immutable once imported, enforced by database triggers) and four reconciliation case kinds.

- **Format.** Until a provider is chosen, reports use the platform's normalised CSV: `type,provider_ref,amount_fils,fee_fils,currency,occurred_at`, money in integer fils, AED only, up to 10,000 rows and 2 MB. Types: payment, refund, payout, chargeback, chargeback_reversal, fee. A live provider adapter will convert the provider's own format into these rows. The file is parsed in memory and not stored; its rows are.
- **Matching.** Each line is matched by type and provider reference: `MATCHED`; `AMOUNT_DIFFERS`, `UNKNOWN_REFERENCE` or `NOT_CONFIRMED` (the provider reports something the platform has not confirmed, for example a lost webhook) each open a reconciliation case; `FEE` lines are recorded. Every platform record of the report day (captures, refunds, payouts, chargebacks and reversals) that the report does not contain is listed as `MISSING_FROM_REPORT`.
- **Timing.** A missing record that appears in the next day's report becomes `REPORTED_LATER`; otherwise importing the next day's report opens a `REPORT_MISSING` case. Cases on a payment hold that checkout's orders (C-01 `reconciliation_open`) until finance resolves them on the existing finance screen.
- **Daily task.** In sandbox mode the worker task `reconciliation.daily` builds the sandbox provider's report for yesterday (Dubai) from the sandbox provider's own tables and reconciles it once. Finance can also upload a report (dry-run check first, row-by-row errors) or, in sandbox mode only, build the sandbox report for a past date. One report per provider and day.
- **Not done (needs the provider and tax adviser):** provider fees are shown on the report but not posted to the ledger; there is no live provider format yet (C-23, C-24); the sandbox provider charges no fees.

Screen: admin **Settlement reports** (`/admin/settlement-reports`, read `admin.finance.read`, import `admin.payouts.request`), EN/AR.

**Tests:** `apps/api/test/settlement-reports.int.test.ts`, 6 tests (CSV parsing and row errors; sandbox report matches; daily task runs once; differences open cases and hold the payout; missing records reported later or opening a case; validation, dates, permissions and immutability); `e2e/tests/settlement-reports.spec.ts` checks a file with errors on the screen.

## 9C: failure and recovery handling (decision P9-8, roadmap P0-05)

Migration `20261223000000_phase9_failure_recovery` adds `attempts` and `last_attempt_at` to `payment_events`, links reconciliation cases to a supplier (`seller_workspace_id`) and a provider reference, and adds two case kinds.

- **Poison events.** A webhook event whose processing throws no longer blocks the queue: the error is recorded, the event is retried on later runs (events with fewer attempts first), and after 5 failed attempts it is quarantined and an `EVENT_PROCESSING_FAILED` case opens for finance. Other events keep being processed.
- **Failed payouts.** A failed payout opens a `PAYOUT_FAILED` case linked to the supplier, and every order of that supplier is held (`payout_failed_open`) until finance resolves the case, so the next weekly run does not send money to the same failing account. Resolving the case recomputes the supplier's held orders.
- **Stuck operations.** The hourly worker task `settlement.watchdog` asks the provider for the state of refunds still `SUBMITTED` and payouts still `PENDING` after 24 hours and opens one `OPERATION_STUCK` case per provider reference, with the provider's answer in the case details. It never changes money state by itself; the provider's webhook or finance decides.
- **Not done (needs a live provider):** the provider status query is implemented for the sandbox provider only.

**Tests:** `apps/api/test/failure-recovery.int.test.ts`, 3 tests (poison event quarantined after 5 attempts while others proceed; failed payout holds the supplier until resolved; stuck payout flagged once). The T31 payout test in `fulfilment.int.test.ts` now expects the hold.

## 9C: supplier statements (decision P9-9, roadmap P1-07)

A supplier's OWNER and FINANCE members get a monthly statement on the **Finance** screen; platform finance can fetch any supplier's statement (JSON or CSV) and download it from each payout row on the admin **Payouts** screen. No migration: statements are computed from the ledger on request.

- **Period.** Calendar month in Asia/Dubai (UTC+4, so a month starts at 20:00 UTC on the last day of the previous month). The current month is marked "in progress".
- **Content.** Opening balance owed to the supplier, gross sales, commission charged and reversed, net sales, refunds (supplier share), lost chargebacks (supplier share, when not yet paid out), payouts and closing balance; then what the supplier owes back: opening, recoveries raised, recovered from payouts, repaid outside the platform, written off, closing. One line per ledger movement and order.
- **Ties to the ledger.** Opening and closing balances are read directly from `seller_payable` and `supplier_recovery_receivable`; the statement checks that opening plus movements equals closing and shows a warning if not. Any unknown ledger movement is shown as "other" rather than dropped.
- **CSV.** AED with two decimals, the "statement of account, not a tax invoice" label and the sandbox label; every download is audited (`supplier_statement.downloaded`).
- **Not done:** VAT on commission is shown as pending professional tax advice (no amount); PDF comes with the other commercial documents (P1-13); the tax adviser should confirm the format.

**Tests:** `apps/api/test/supplier-statements.int.test.ts`, 3 tests (Dubai month boundaries; a sale, partial refund and paid payout tie to the ledger, CSV and audit, admin view, past, future and malformed months; SALES role 403 and other companies 404). The lost-after-payout test in `chargebacks.int.test.ts` also checks the statement's recovery lines.

## 9D: purchase-order references and Buy again (decision P9-10, roadmap P1-03 and P1-06)

- **PO reference (P1-03).** Buyers could already give a PO reference at checkout and on quote acceptance, shown on the checkout and order pages. It now also appears on the buyer and supplier invoice drafts, in the "payment confirmed" (buyer) and "new paid order" (supplier) notifications and emails, and as a column of the orders export. No migration.
- **Buy again (P1-06).** On a catalogue order the buyer's OWNER and PROCUREMENT members can press **Buy again**: each line goes back in the cart at today's price, with the same checks as adding it by hand (listing live, ready stock, minimum and order step, stock, cart line limit, no self-trade). Lines that cannot be added are listed with the reason, and changed prices are shown. Quote orders have no button (quoted prices are not reused); a new request is needed.

**Tests:** `apps/api/test/buyer-features.int.test.ts`, 3 tests (PO on both invoice drafts and both notifications, absent when not given; Buy again at the new price, sold-out and withdrawn lines reported, quantities add up; other buyers and the supplier get 404). The orders export test checks the new column. The checkout browser journey presses Buy again on the paid order.

## 9D: bulk product import (decision P9-11, roadmap P1-09)

Suppliers with catalogue editing rights (OWNER, SALES) open **Products > Import products**, download the template, fill it in a spreadsheet and upload it as CSV or Excel (.xlsx).

- **Columns.** `sku_code`, `title_en` and `category` (category code, listed on the screen) are required; optional `title_ar`, `description_en`, `description_ar`, `mode` (READY_STOCK or MADE_TO_ORDER), `unit`, `price_aed` (AED with up to two decimals, converted to fils without floating point; empty means price on request), `moq`, `order_increment`, `stock` (ready stock only), `lead_time_min_days`, `lead_time_max_days`, `country_of_origin`.
- **Check, then import.** "Check file" validates every row against the same rules as the product form, the category list and the supplier's existing SKU codes, and lists problems by spreadsheet row and column. "Import as drafts" creates nothing unless every row is valid, then creates all rows in one transaction (audited as `product.bulk_imported`; each product gets an `imported` moderation event; opening stock is a `RECEIVE` stock movement).
- **Nothing is published by an import.** Products are drafts; the supplier adds images and submits each one for review as usual.
- **Limits.** 500 rows, 2 MB. The .xlsx reader is our own code using Node's zlib with strict size limits (zip-bomb safe); it reads cell text from the first sheet only (no macros, formulas evaluated or external links).
- **Not done:** tiered prices, variants, attributes and images are not part of the file; there is no XLSX template download (the CSV template opens in Excel).

**Tests:** `apps/api/src/catalog/bulk-import.test.ts`, 6 unit tests (AED to fils without floats, XLSX reading, unreadable files, template, row errors, header and row limit); `apps/api/test/product-import.int.test.ts`, 4 integration tests (check then import drafts with price, stock and history, not in the marketplace, re-import refused; all or nothing with unknown category; 500-row file; other suppliers and buyers 404); `e2e/tests/product-import.spec.ts` (file with an error, fixed, imported, draft opened).

## 9D: platform-verified certificates (decision P9-12, roadmap P1-14)

Migration `20261224000000_phase9_certificates` (additive) adds `supplier_certificates`, the `CertificateState` enum and the `CERTIFICATE` file purpose.

- **Supplier.** **Certificates** in the seller centre lists every certificate with its state (being checked, verified, not accepted with the reason, withdrawn, expired). The OWNER submits a PDF, JPG or PNG with the certificate name, issuer, optional number and validity date (not in the past), and can withdraw a pending or verified certificate. Other roles can view only.
- **Compliance.** Admin **Certificates** (COMPLIANCE and SUPER_ADMIN through `admin.verification.review`) shows the queue by state, the file download (audited) and Verify / Reject (reason required). The supplier owner is notified either way.
- **Public page.** The supplier page shows "Certificates verified by the platform" with the badge for verified certificates until their validity date; the existing certification list is labelled "Declared by the supplier; not checked by the platform".
- **Uploads follow the same rule as company documents:** they need the malware scanner and storage configured. With no scanner the upload is refused with a clear message (C-22 production blocker unchanged). A file that fails the scan is recorded and rejected, never stored.
- **Not done:** no reminder before a certificate expires (it simply stops showing); products cannot yet be linked to a verified certificate.

**Tests:** `apps/api/test/certificates.int.test.ts`, 3 tests (verify flow with file download audit, notification and public badge, expiry hides the badge; rejection needs a reason, withdrawal removes the badge, past dates refused; SALES can view but not upload or withdraw, other companies 404, support 403); `e2e/tests/certificates.spec.ts` (submit, verify as compliance, badge on the supplier page, withdraw).

## 9E: partial shipments and production progress (decision P9-13, roadmap P1-04 and P1-05)

Migration `20261225000000_phase9_partial_shipments_progress` (additive) replaces the one-shipment-per-order index with a unique (order, position) index, numbers existing shipments 1, lets a dispute name a shipment, and adds `order_progress_updates`, the `ProductionStage` enum and the `PRODUCTION_PHOTO` file purpose.

- **Partial shipments.** The dispatch form lists each line with what is left to ship; lowering a quantity leaves the rest for a later shipment (up to 20 per order). The order stays in PROCESSING while parts remain, becomes DISPATCHED when everything has left and DELIVERED when every shipment has arrived. When several shipments are on the way, the supplier says which one arrived. Each shipment shows its carrier, tracking, contents and its own proofs; the buyer sees the same and what is still to come.
- **Dispute window.** Starts at the last delivery when every shipment has an accepted proof; otherwise at the buyer's receipt confirmation, which is only possible once everything has left. A dispute can name one shipment; a rejected proof un-verifies delivery for the order.
- **Cancellation.** Once any part has left, neither side can cancel with a full refund (409 `order.cancel_after_dispatch`); problems with part of the order go through a dispute.
- **Production progress.** On paid orders that have not fully left, the supplier posts updates: stage (production scheduled, materials being prepared, production started, in production, quality inspection, production completed, packing, ready for dispatch or collection, delayed); "order received", "dispatched" and "delivered" are the order's own states and cannot be posted as stages, so progress never bypasses payment or fulfilment checks, note, expected ready date and an optional photo (JPG/PNG, scanned; refused when scanning is not configured). The buyer sees the timeline on the order page and is notified. Updates are append-only and audited; photo downloads are audited and scoped to the two companies.
- **Not done:** shipments cannot be edited or cancelled after recording; per-shipment delivery fees are not split (the delivery fee stays on the order).

**Tests:** `apps/api/test/partial-shipments.int.test.ts` (progress with photo, notification, audit and tenant isolation; two-part shipment with per-shipment proof, window from the last delivery, dispute on one part, no cancellation after a part left; part without proof leaves the window to the buyer; several on the way need a choice); `e2e/tests/partial-shipments.spec.ts` (progress update, two-part shipment, buyer view, return in a dispute). Existing fulfilment, delivery-option and buyer-cancellation suites pass unchanged apart from the shipment relation rename in one assertion.

## 9E: return shipments inside disputes (decision P9-14, roadmap P2-10)

Migrations `20261226000000_phase9_dispute_returns` and `20261227000000_phase9_stages_return_items` (additive) add `dispute_returns` (with the lines, quantities and reason of the return), the `ReturnState` enum and the extra production stages.

- **Flow.** The buyer raises the problem as a dispute (type, reason, evidence; the supplier answers in the case). Assigned support reviews it and asks for specific lines and quantities back (never more than was shipped) with instructions, or closes the case → the buyer records carrier and tracking → the supplier confirms arrival and condition. Support can cancel a request not yet shipped. Each step adds a message to the case, is audited and notifies the other party.
- **Ready stock and made-to-order.** The case shows when the goods were made to order (a quote order), with the provisional note that such returns are normally for defects or non-conformity only unless the supplier agrees.
- **Money.** A return never refunds anything by itself. Refunds still go through support's proposal and finance approval with dual control, and the case keeps the order's settlement on hold while it is open.
- **Not decided by the platform:** who pays return carriage, restocking fees, and return windows outside disputes (founder or legal decisions).

**Tests:** return flow in `apps/api/test/partial-shipments.int.test.ts` (only the assignee can ask, once; buyer cannot ship before a request; supplier cannot confirm before shipment; cancel only while requested; three audit events; no refund; other companies 404) and in the browser test above.

## 9F: versioned legal policies and acceptance (decision P9-15, roadmap P0-07)

Migration `20261228000000_phase9_policies` (additive) adds `policy_versions` and `policy_acceptances` with the `PolicyKind` and `PolicyState` enums. A trigger freezes approved text (only APPROVED → RETIRED is allowed and non-drafts cannot be deleted); acceptances are append-only.

- **Drafts and approval.** Compliance and super-admins (`admin.policies.manage`) create and edit drafts on **Legal policies** in the admin portal. Only a super-admin (`admin.policies.approve`) approves, entering the legal adviser's sign-off reference, the effective date and a fresh authenticator code, or retires an approved version with a reason. Each step is audited.
- **What people accept.** Registration needs a ticked box covering the platform terms, privacy and cookie policies. Submitting a company records the buyer or supplier agreements for that company. Checkout and accepting a quote record the payment, delivery, cancellation and dispute policies. Links to each policy open next to each box.
- **Drafts are never binding.** Outside production the latest draft is shown with a warning label and acceptances record that the version was a draft. In production, drafts are not published and registration, company submission and checkout are refused (503 `policy.not_approved`) until the required policies are approved.
- **Material changes.** When an approved version marked material comes into force, the user (or the company owner, for company policies) sees a banner and must accept it on **Policies and acceptance history** before placing new orders (409 `policy.reacceptance_required`).
- **History.** Users see what they accepted and when. Compliance can look up acceptances for a user or company and download them as CSV (audited). Company data exports include the company's acceptances.
- **The twelve drafts** are in `docs/legal/drafts` (see `docs/legal/README.md`) and are loaded as DRAFT versions by the development seed or `pnpm --filter api legal:import-drafts`. They describe the platform as built; every legal point is left as an OPEN LEGAL QUESTION for the adviser. The Arabic text is a placeholder until a qualified legal translation of the approved English text.
- **Not done:** no one has approved any policy; the existing `terms_version` field on companies stays as before; there is no email notice of policy changes (no production email is connected).

**Tests:** `apps/api/test/policies.int.test.ts` (registration needs acceptance and records draft acceptances; company submission records the company agreements; public pages label drafts; compliance can draft but not approve; acceptance lookup, CSV and audit; nothing pending from drafts); `apps/api/test/policies.serial.test.ts` (approval with reference and fresh code, frozen text in API and database, checkout blocked until re-acceptance, new accounts accept the approved version, retirement, production refusal); `apps/api/src/legal/policy-drafts.test.ts` (12 drafts, each labelled and with open questions); `e2e/tests/legal-policies.spec.ts` (public drafts, registration box, acceptance history, compliance draft without approve button); accessibility audit now covers the legal, policies and admin policies pages.

## 9F: tax and accounting preparation

See [tax-preparation.md](tax-preparation.md). Two code changes, both additive: orders now keep the parties' legal names, the buyer's TRN and the supplier's VAT confirmation as they stood at order time, so drafts for old orders do not change when a company record changes; and credit-note drafts show the refund's recorded merchandise, delivery and VAT parts (the ledger figures) instead of re-deriving VAT pro rata of the order total, which could disagree (for example on a delivery-only refund). Invoice and credit-note issuing and e-invoicing are designed in that note but not built: they need the tax adviser's approval.


## 9G: operational alerts (decision P9-16, roadmap P0-10 and part of P0-12)

Migration `20261229000000_phase9_ops_alerts` (additive) adds `ops_alerts` with the `AlertSeverity` and `AlertState` enums, a partial unique index (one live alert per key) and check constraints (acknowledgement and resolution are complete; a manual resolution has a resolver and a note).

- **Checks** (`packages/db/src/ops-alerts.ts`, read-only): overdue and repeatedly failing background tasks; undelivered and waiting emails; stuck and quarantined payment events; failed refunds and payouts; open reconciliation cases; unbalanced ledger journals; infected uploads and scan backlog; database size against `DATABASE_CAPACITY_MB`; failed sign-ins against `AUTH_FAILURE_ALERT_PER_HOUR`; audit hash-chain failures.
- **Lifecycle.** The `ops.health_checks` task (every minute where the scheduler allows; on Vercel Hobby, staff press **Run checks now**) opens or refreshes alerts and closes those whose condition cleared. Staff acknowledge and resolve with a note; each step is audited. Severity only rises on a live alert; a condition that persists after manual resolution opens a new alert.
- **Screens.** **Alerts** in the admin portal (summary by severity, filter, acknowledge, resolve dialog, procedure link) and a banner on the admin overview.
- **Procedures.** [docs/operations/incident-response.md](../operations/incident-response.md): severity, response targets (proposed), general procedure and one procedure per check.
- **Not done:** no email, SMS or chat notification of alerts and no external uptime monitor (no approved provider); no on-call rota (founder to name who watches alerts); response targets are proposals.

**Tests:** `apps/api/test/alerts.serial.test.ts` (open, refresh without duplicates, severity, read versus manage permissions, acknowledge, auto-resolve, manual resolve needs a note, reopen as a new alert; capacity, sign-in and ledger checks); accessibility audit covers the alerts page.

## Supplier tools: bulk stock and prices, catalogue export, sales analytics (decision P9-17, roadmap P1-08)

No migration. Founder message section 6.

- **Catalogue export.** **Bulk stock and prices** (seller centre, also linked from Inventory) downloads a CSV with one row per variant: stock, MOQ, order increment, prices, and reference columns (product, status, price model, unit, variant, reserved, set aside, available, low-stock threshold). Audited (`catalog.exported`). Every seller role can download it.
- **Bulk update.** Upload the edited CSV or XLSX. **Check file** lists every change (old and new stock, old and new prices) without changing anything; **Apply changes** applies all rows or none, re-checking inside one transaction with the products locked. Row errors name the row, column and reason. Stock changes leave a stock movement per variant; price changes refresh the listing's lowest price and are audited per product (`product.pricing_updated`, source `bulk_update`) plus one `catalog.bulk_updated` entry. Warehouse staff can change stock but not prices; viewers and finance can only download.
- **Sales analytics** (P1-08). **Sales analytics** in the seller centre: paid orders, merchandise sales, average order, returning and new buying companies, quote win rate, amounts (delivery, VAT as recorded, totals, refunds; commission and payable only for owner and finance), order status now, top products and sales by day, with a CSV by day. Only the supplier's own orders; another workspace answers 404.
- **Not done:** no scheduled analytics emails (no email connected); no product-level views or conversion figures (page views are not recorded).

**Tests:** `apps/api/src/catalog/bulk-update.test.ts` (4: price parsing to fils, export round trip, column and row errors, empty cells keep values); `apps/api/test/supplier-tools.int.test.ts` (4: export, check then apply, repeat upload changes nothing, all-or-nothing with held stock and another supplier's SKU, warehouse versus viewer, analytics figures, finance-only amounts, isolation, date range limits); `e2e/tests/supplier-tools.spec.ts` (chromium and mobile-360); accessibility audit covers both pages.

## Certificates: issue date, product links and renewal reminders (decision P9-18)

Migration `20261230000000_phase9_certificate_details` (additive): `supplier_certificates.issued_on` and `reminder_stage` with check constraints, and `supplier_certificate_products` linking a certificate to the supplier's own products.

- **Upload.** The owner can enter the issue date and tick the products the certificate covers. Another company's product, a future issue date or an issue date after expiry is refused. Compliance sees the dates and covered products in the review queue.
- **Product pages.** Verified, unexpired certificates linked to a product appear on its public page with the platform's badge; supplier-declared certifications are labelled as such.
- **Reminders.** The background task `certificates.expiry_reminders` (every 6 hours where the scheduler allows; once a day on Vercel Hobby) notifies the supplier's owners once 30 days before expiry and once on expiry. The certificates page marks certificates expiring within 30 days.
- **Not done:** no email reminders (no email connected); links cannot be changed after submission (upload again).

**Tests:** `apps/api/test/certificates.int.test.ts` (2 new: issue date and product links with refusals, product page badge only after verification and only on linked products; one reminder per stage even when run twice, expired certificate leaves the supplier page); existing certificate E2E and accessibility checks pass.

## Order-linked messaging (decision P9-19, roadmap P1-16)

Migration `20261231000000_phase9_order_conversations`: `conversations.order_id` (never together with an RFQ) with one conversation per order. The unique index for a company pair's general conversation is replaced by one that also excludes order conversations; the new index is created before the old one is dropped, and no rows change.

- **Order pages.** Buyer and supplier order pages have **Message about this order** for members with messaging rights. The first message opens the order's conversation; later messages continue it. The messages list and the conversation header show the order number with a link back.
- **Rules.** Same as other conversations: participants only (others get 404), roles without messaging get 403, sending needs a trading workspace, rate limits and audit apply; the notification names the order.
- **Not done:** no attachments from the order page (attachments work inside the conversation as before); messages do not change the order or its dispute window.

**Tests:** `apps/api/test/order-messaging.int.test.ts` (2: one conversation per order for both parties, separate from the general conversation, notification names the order; outsiders 404, warehouse 403, one subject only); existing RFQ messaging tests pass.

## 9H: sourcing-only pilot mode (decision P9-20, founder section 15)

No migration. `TRADING_MODE` (`marketplace` by default, or `sourcing_only`).

- **What works in the pilot:** registration and verification, catalogue and supplier pages with prices for verified users, RFQs, quotes, counteroffers, sample requests, messaging, support, certificates and policies.
- **What changes:** product pages say orders are not placed on the platform and offer a quotation; the cart cannot be checked out (409 with `checkout.sourcing_only`); selecting a quote records the award with no order, checkout or payment deadline, and the buyer sees that the purchase is agreed directly with the supplier. A pilot notice shows on every company page (from `/platform/status`, which now returns `trading_mode`).
- **Safeguards:** production refuses the mode unless `PAYMENT_MODE=disabled` and trading is off. The platform never holds or routes money in this mode.
- **Not decided:** whether the pilot runs, for how long and who may join are founder decisions; how to move from pilot to transactions (orders created later from awards) is not built.

**Tests:** `apps/api/test/sourcing-pilot.int.test.ts` (2: status and product page announce the mode, checkout refused and no checkout rows; quote selection creates no order, checkout or deadline, audited, messaging still works); `packages/config/src/env.test.ts` (production refuses the mode with payments on).

## 9H: business mailbox email adapter (decision P9-21, founder section 13)

No migration. `EMAIL_PROVIDER=mailbox`, `MAILBOX_SMTP_URL`, `FEATURE_REAL_EMAIL`. Prepared, not sending: the configuration refuses the mailbox without the founder approval switch, staging refuses it, and no credentials exist anywhere. Checks the founder must make first (provider, authentication method, sending limits, SPF/DKIM/DMARC, sender address, privacy) and the setup steps are in [email-mailbox.md](email-mailbox.md).

**Tests:** `apps/worker/test/mailbox.test.ts` (3, fake transport, no network); `packages/config/src/env.test.ts` (3 mailbox rules).

## 9H: production preparation and malware scanning (decision P9-22, founder section 14)

No migration. [docs/operations/production-preparation.md](../operations/production-preparation.md) covers the production database (paid Render PostgreSQL, two roles, migrations), backups and the RPO 15 min / RTO 4 h drill, files, rollback, malware scanning and the startup safeguards. Nothing is provisioned.

- **Scanner:** new package `packages/scanner` (ClamAV INSTREAM client, HTTPS scanning gateway with bearer token, Docker image on `clamav/clamav:1.4`). `FILE_SCANNER=live` now works with `CLAMAV_URL` (+ `CLAMAV_TOKEN` for the gateway) and fails closed. Verified locally against a real ClamAV 1.4 daemon (EICAR detected as `Eicar-Test-Signature`, clean files pass, wrong token 401, 1.04 GiB memory at idle).
- **Tests:** `packages/scanner` (8 + 2 that run only with `CLAMAV_TEST_URL`), `apps/api/src/files/scanner.service.test.ts` (3), `packages/config/src/env.test.ts` (scanner endpoint rules).
- **Needs the founder:** paid database, scanner hosting, export store, Vercel plan check, first recovery drill (section 8 of the document).

## Buyer dashboard (founder section 5)

No migration. The buyer workspace had no overview page. `GET /buyer/workspaces/:ws/overview` (capability `buyer.orders.read`) returns what needs attention (checkouts awaiting payment, quotations to review, deliveries to confirm, open disputes, open support tickets), order counts by stage, open requests for quotation, spend this month and over 12 months (same figures as `/spend`) and the five latest orders with supplier and PO reference. New page `/app/buyer/:ws` with a Dashboard entry in the buyer and main navigation. The rest of section 5 already existed and was checked: purchase-order references and Buy again (P9-10), saved products and suppliers, comparison, RFQs, quotes, counteroffers (P8-20), sample requests (P8-21/P8-26), cancellation requests (P8-19), partial shipment tracking (P9-13), returns inside disputes (P9-14), monthly spend (FD-21), invoice drafts per order, notifications, settings and team management. Procurement approval workflows and spending limits were evaluated and **not built**: no approved requirement asks for them and the role model already separates who may purchase (`buyer.purchase`) from who may only view; they are listed for the founder as a first-three-months option.

**Tests:** `apps/api/test/buyer-dashboard.int.test.ts` (2: empty state, then a paid order, a pending checkout and matching spend; outsiders, seller workspaces and strangers get 404); `e2e/tests/buyer-dashboard.spec.ts` (figures match the API, English and Arabic); accessibility audit covers the dashboard and spend pages.

