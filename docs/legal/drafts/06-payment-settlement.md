---
kind: PAYMENT_SETTLEMENT
version: draft-2026-12
title_en: Payment and settlement policy
title_ar: سياسة الدفع والتسوية
---

# Payment and settlement policy

> **DRAFT PENDING UAE LEGAL REVIEW.** This text describes the payment design built into the Platform. No payment provider has been contracted and no live payments are processed. It is not legal or regulatory advice and is not binding. Items marked OPEN LEGAL QUESTION must be decided before approval.

## 1. Payment provider

Buyers pay through a **licensed payment service provider** selected by the Operator. Card and account details are entered on the provider's pages. The Operator does not hold buyer funds in its own bank accounts and does not operate an escrow.

> OPEN LEGAL QUESTION: Which provider and account structure will be used, whether the arrangement requires any Central Bank of the UAE licence or approval for the Operator, and how holding periods before payout must be described so that they are not presented as escrow.

## 2. Paying for an order

- Catalogue orders are paid at checkout. Stock is reserved for a short time while you pay.
- Orders from an accepted quote must be paid within the payment deadline (72 hours by default), or they lapse.
- An order is confirmed only after the provider confirms the payment.

## 3. When suppliers are paid

- An order's proceeds (merchandise and delivery, less commission) become **eligible** after delivery is verified with proof and the **14-day dispute window** has ended, and once no dispute, chargeback, recovery or hold is open.
- Eligible amounts are paid in a **weekly payout run every Monday at 10:00 UAE time**, or the next working day after a public holiday. There is no minimum payout.
- Each payout run needs approval by **two different finance approvers**.
- Payouts are held while the supplier is suspended.

## 4. Refunds

Refunds are proposed by support and approved by finance, then sent back through the provider to the original payment method. See the Cancellation, returns and refunds policy.

## 5. Chargebacks

If a buyer's bank reverses a payment, the case is handled with the provider. Where the supplier has already been paid, the amount may be recovered from the supplier's future payouts.

> OPEN LEGAL QUESTION: Allocation of chargeback losses between the Operator and suppliers.

## 6. Records

Every payment, refund, payout and recovery is recorded in a ledger and reconciled against provider reports. Statements are available to suppliers.

## 7. Sandbox

Before launch, the Platform runs a clearly labelled sandbox. Sandbox payments are not real and no money moves.
