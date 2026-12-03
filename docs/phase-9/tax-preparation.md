# Tax and accounting preparation (Phase 9F)

> **Not tax advice.** This note records what the software does today and what it is prepared for. No tax treatment has been approved by a professional adviser, the founder has not appointed a tax adviser, and nobody has been contacted on the founder's behalf. The Platform issues **no tax invoices and no tax credit notes**. Every document it produces is a draft marked "not a tax invoice" or "not a tax credit note", with no number and no issue date (decision P8-11).

## 1. What is recorded today

| Record | Where | Notes |
| --- | --- | --- |
| Company TRN | `companies.trn` | 15 digits; required when a company declares VAT registration |
| Supplier VAT status | `companies.vat_status`, `vat_status_confirmed_at/by` | Declared by the company, confirmed by compliance with a reason; any change by the company clears the confirmation (P8-10). Confirmation is audited (`company.vat_status_confirmed`) |
| VAT treatment setting | `TAX_TREATMENT` | `provisional_standard` (development) or `supplier_status`; production requires `supplier_status` and `TAX_APPROVAL_REFERENCE` (P8-9) |
| Per-order tax snapshot | `orders.snapshot.tax` | Treatment, tax code (standard, zero-rated, exempt, no VAT because the supplier is not registered, provisional standard), rate, tax base (merchandise and delivery), supplier VAT status and TRN, and **since Phase 9F** the buyer's and supplier's legal names, the buyer's TRN and whether the supplier's VAT status was confirmed |
| Quote tax | `quote_versions.tax_code`, `tax_bps`, `tax_fils` | Frozen when the quote is submitted |
| Commission | `orders.commission_bps`, `commission_policy_id` | Rate and policy version at order time (P8-6) |
| Refund parts | `refunds.merchandise_fils`, `shipping_fils`, `tax_fils` | The split approved by finance and posted to the ledger (P8-7) |
| Ledger | `ledger_entries` | Double entry in integer fils |

**Historical records (new in 9F).** Before this change, invoice drafts for old orders showed the parties' current legal names, the buyer's current TRN and the supplier's current confirmation. Orders created from now on keep those details as they stood at order time, and the drafts use them. Orders created earlier still fall back to the current company record because the details were not captured then. Test: `apps/api/test/tax.int.test.ts` (renaming both companies and changing the buyer's TRN leaves an existing draft unchanged).

**Configurable classifications.** Tax codes are an enum (`STANDARD`, `ZERO_RATED`, `EXEMPT`) on quotes, and the order records the resulting code. Catalogue products do not yet carry their own tax code: every catalogue order uses the supplier-status rule. Per-product classification is prepared for (the order snapshot already records the code per order) but is not built, because which goods are zero-rated or exempt is for the tax adviser.

## 2. Review: VAT on refunds

**Finding.** Refunds record their own merchandise, delivery and VAT parts, and the ledger posts those parts. The credit-note draft on the invoice page, however, re-calculated VAT as a share of the order total (`refundTaxFils`). The two could disagree:

- a delivery-only refund recorded with no VAT part still showed a VAT amount on the credit-note draft;
- an explicit split with a different VAT part than the pro rata share showed the pro rata figure;
- rounding of a pro rata split could differ by one fil.

**Fix (9F).** Credit-note drafts now show the refund's recorded parts (merchandise, delivery, VAT), the same figures as the ledger. `refundTaxFils` remains only as a documented estimate and is no longer used for documents. Test: `apps/api/test/fulfilment.int.test.ts` (credit-note draft equals the stored refund parts).

**Open for the tax adviser.**

1. When finance enters an explicit split, the VAT part may be any amount up to the VAT not yet refunded. Should the Platform instead derive the VAT part from the taxable parts at the order's rate (for example 5% of the merchandise and delivery refunded)?
2. Should a refund of delivery charges carry VAT when the order's delivery was taxed?
3. How are refunds treated when the supplier is not VAT registered (no VAT charged) but the commission is?

## 3. Invoice and credit-note architecture (prepared, not built)

Nothing below is built. It records the intended design so that it can be implemented quickly once the tax model is approved.

1. **Issuer.** Under the provisional disclosed-intermediary model, the supplier is the seller of the goods and would be shown as the issuer of the tax invoice for merchandise and delivery; the Platform would issue its own tax invoice to the supplier for commission. Both depend on the approved model (questionnaire items on tax).
2. **Numbering.** One gap-free sequence per issuer, allocated inside the transaction that issues the document, never reused, with a separate sequence for credit notes.
3. **Immutability.** Issued documents stored in their own append-only table (as policy acceptances are), with the rendered content, the tax snapshot, and a hash; corrections only by credit note.
4. **Credit notes.** Each refers to the original invoice number and carries the refund's recorded parts.
5. **Content.** Issuer and recipient legal names, addresses and TRNs from the order snapshot; tax code and rate per line; totals in AED; English and Arabic.
6. **Timing.** Issue on payment confirmation or delivery, as the adviser decides.
7. **Retention.** As set in the Data retention and deletion policy once the adviser confirms the period.
8. **Gate.** Production stays on drafts until `TAX_APPROVAL_REFERENCE` is set and a super-admin switches issuing on with a fresh authenticator code, audited.

## 4. E-invoicing

The UAE Ministry of Finance has announced a national electronic invoicing programme for business-to-business transactions using a Peppol-based exchange model through accredited service providers, with phased mandatory adoption. The dates, thresholds and scope that would apply to the Operator and to suppliers on the Platform must be confirmed by the tax adviser.

What this means for the Platform:

- Issued documents (section 3) would need to be produced in the structured format the programme requires and sent through an accredited service provider. That would be a new external provider, which is outside the founder's approved platform list and would need explicit approval.
- The data recorded today (TRNs, tax codes, rates, parts, snapshots) is the input such a format needs; nothing recorded today would need to be thrown away.
- Until the adviser confirms the obligations, no e-invoicing integration is built.
