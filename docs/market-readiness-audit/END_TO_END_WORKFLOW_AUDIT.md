# End-to-end workflow audit

**Audit date:** 2026-11-30, `main` at `194410a`.

**Legend:** **Works** = works in the application with real-world inputs once production integrations exist and was tested on 2026-11-30. **Sandbox** = works only with the labelled sandbox adapter. **Manual** = needs a manual workaround or a developer. **Missing** = not built. **Blocked** = cannot happen in production today because of a missing integration (shown in brackets).

## The 24-step commercial journey

| # | Step | Status | Evidence | What would fail in production today |
|---|---|---|---|---|
| 1 | Manufacturer registers | Blocked (email) | `auth.spec.ts`; mail catcher | No verification email is sent (no approved email route) |
| 2 | Admin verifies the manufacturer | Blocked (scanner) | `verification-journey.spec.ts` | Licence upload refused: `FILE_SCANNER=live` has no adapter |
| 3 | Manufacturer creates a storefront | Works | `storefront.service.ts`; seller pages | Media upload also needs the scanner |
| 4 | Manufacturer lists products | Works (manual entry only) | `marketplace.spec.ts` "seller lists a product" | No bulk upload |
| 5 | Admin approves listings | Works | Same test | - |
| 6 | Business registers and is verified | Blocked (email, scanner) | `verification-journey.spec.ts` | As steps 1 and 2 |
| 7 | Business finds a manufacturer | Works | `marketplace.spec.ts`; load check p95 218 ms on the small seed | Untested on a large catalogue |
| 8 | Business requests a sample or quotation | Works | `rfq.spec.ts`; sample type API-tested only | RFQ attachments need the scanner |
| 9 | Manufacturer submits a quotation | Works | `rfq.spec.ts` | - |
| 10 | Both parties negotiate | Works (API-tested) | `rfq.int.test.ts` counteroffers, 3-round limit | No browser test |
| 11 | Business accepts | Works | `rfq.spec.ts` | - |
| 12 | Business pays | Sandbox | `checkout.spec.ts` decline, retry, success | No payment adapter, no provider account; no bank transfer |
| 13 | Manufacturer receives the order | Works (after a sandbox payment) | Supplier order page in `checkout.spec.ts` | Order notification email generic and not sent |
| 14 | Manufacturer produces or prepares goods | Partial | Only a PROCESSING state | No production milestones or progress |
| 15 | Goods are dispatched or collected | Works (API-tested for collection) | C-10 tests; dispatch in Phase 5 journey | One shipment per order; proof files need the scanner |
| 16 | Delivery is verified | Works (sandbox files) | P8-1: earlier of supplier proof or buyer receipt | Proof upload needs the scanner |
| 17 | Dispute window begins (14 days) | Works | `disputeWindowEndsAt` stored per order (`DISPUTE_WINDOW_DAYS`) | Depends on the scheduler running every minute (Vercel Pro) or at least daily |
| 18 | Platform deducts commission | Works (ledger) | Commission policy snapshot per order; ledger journals | Real deduction depends on the provider's application-fee or transfer model |
| 19 | Supplier becomes eligible for payout | Works, **with a defect** | `settlementBlockers` | Suspended suppliers stay eligible (P0-01) |
| 20 | Finance approves the payout (two people) | Works | `fulfilment.int.test.ts`; Phase 5 browser journey | - |
| 21 | Supplier receives payment | Sandbox | `settlement.submit` with sandbox PSP | No payout account onboarding; no real transfer |
| 22 | Both parties receive financial documents | Missing (drafts only) | P8-11, P8-25 | No tax invoice, no commission invoice, no statement |
| 23 | Buyer submits a review | Works | Phase 5 browser journey | - |
| 24 | Admin audits the transaction | Works | Order events, ledger, audit log, exports | Audit log not tamper-evident against the database owner |

**Summary:** 16 steps work, 2 are sandbox only, 1 is partial, 1 is missing, 3 are blocked by missing production integrations (email, scanner), and step 19 works with a defect. Steps 3, 8, 15 and 16 also depend on the scanner for their file uploads.

## Unsuccessful journeys

| Scenario | Status | Evidence | Gap or dead end |
|---|---|---|---|
| Failed payments | Sandbox | Decline and retry in `checkout.spec.ts`; reservations released by `checkout.expiry` | Real provider failure codes untested |
| Expired quotations | Works | `rfq.expiry` task; `rfq-expiry.int.test.ts` | - |
| Insufficient inventory | Works | Concurrent last-unit test in `commerce.int.test.ts:209`; database check `inventory_nonnegative` | - |
| Supplier cancellation | Works (API) | P8-14; `order-policies.int.test.ts` | No browser test |
| Buyer cancellation | Works (API) | P8-19; `buyer-cancellation.int.test.ts` | No browser test |
| Partial refunds | Sandbox | Split by merchandise, delivery and VAT (P8-7) | VAT method needs tax approval (P8-25) |
| Full refunds | Sandbox | Dual approval | - |
| Missing deliveries | Works | Dispute type `NOT_RECEIVED` | No automatic flag when the expected delivery date passes |
| Incorrect products | Works | `WRONG_ITEMS`, `QUANTITY_SHORT` | No return-shipment tracking |
| Damaged products | Works | `DAMAGED`, `QUALITY` | Same |
| Fraudulent delivery evidence | Works | Proof review (P8-22) and `PROOF_REVIEW` hold | Relies on human review; no image forensics (not expected) |
| Payment chargebacks | **Missing** | No chargeback concept in code | Bank reversal not recorded; payout may already be made; no clawback (P0-06) |
| Failed supplier payouts | Sandbox | `payout.failed` returns orders to eligibility and opens `PAYOUT_FAILED` case (`packages/db/src/settlement.ts:434`) | Supplier cannot update bank details (no onboarding) |
| Expired trade licences | Works | `licence.expiry` suspends with `LICENCE_EXPIRED`; trading capabilities refused (`apps/api/src/catalog/access.ts`); existing orders can still be fulfilled | Payouts continue (arguably correct for delivered orders; needs your policy) |
| Suspended suppliers | **Defect** | Suspension restricts trading but not payouts | P0-01 |
| Duplicate transactions | Works | `Idempotency-Key` on checkout and pay (`commerce.controller.ts:136`); unique provider event ids; ledger `dedupe_key` unique | - |
| Database outages | Partial | `/health/ready` reports database status; errors fail closed | No backups on Render Free; no failover; no tested restore on the real host |
| Interrupted background jobs | Works | Leases in `background_tasks`; `scheduler.int.test.ts` concurrent claims | On Vercel Hobby the scheduler runs once a day, which breaks email, payment confirmation and stock release timing |
| Unauthorised access attempts | Works | 404 for other tenants, role checks, CSRF origin and token, rate limits; `team-isolation.int.test.ts`, `access-control.spec.ts` | Client IP behind Vercel rewrites unverified (rate-limit accuracy) |

## Broken transitions, missing states and dead ends

1. **Chargeback** state is missing from `PaymentState` (`CREATED, PENDING, CAPTURED, FAILED, CANCELLED, PARTIALLY_REFUNDED, REFUNDED`).
2. **Refund after payout** (for example a late chargeback or an admin goodwill refund after the supplier was paid) has no clawback or negative supplier balance. Refund creation after `PAID_OUT` needs a defined rule.
3. **Shipment** has only `DISPATCHED` and `DELIVERED`; no `FAILED_DELIVERY` or `RETURNED`.
4. **Order** has no production sub-states for made-to-order goods.
5. **Suspension** does not cascade to payouts (P0-01).
6. **Staff lockout** after a lost authenticator has no recovery path (P1-10).
