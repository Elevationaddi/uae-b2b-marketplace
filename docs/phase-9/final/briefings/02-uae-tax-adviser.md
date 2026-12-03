# Briefing package: UAE tax adviser

> Draft for the founder. **No tax adviser has been appointed or contacted.** Read with [00-common-background.md](00-common-background.md) and `docs/phase-9/tax-preparation.md`. The platform issues no tax invoices and no tax credit notes today, and does not claim UAE tax compliance.

## 1. Purpose of the engagement

Approve the VAT model for the marketplace, the invoice and credit-note rules, and the e-invoicing obligations, so that binding documents can be switched on.

## 2. Business model relevant to tax

- Operator as **disclosed intermediary** (provisional); suppliers sell the goods; the operator earns a 10% commission on merchandise excluding VAT and delivery.
- Buyers are VAT-registered or unregistered UAE businesses; suppliers may be registered (with TRN) or not registered.
- One checkout can contain several suppliers: one payment, one order per supplier.
- Delivery is charged per supplier (per-emirate rates or free buyer collection).
- Refunds can be full or partial, split into merchandise, delivery and VAT parts by finance.
- Chargebacks may be lost; the supplier bears its share and the platform its commission share (provisional).
- **Operating company VAT registration and TRN: pending founder input.**

## 3. What the application records today (safeguards)

| Item | How |
| --- | --- |
| Supplier VAT status and TRN | Declared by the company; confirmed by compliance with a reason; any change clears the confirmation. A supplier with unconfirmed status cannot sell in production. |
| VAT treatment switch | `TAX_TREATMENT=supplier_status` in production, which also requires `TAX_APPROVAL_REFERENCE` (the adviser's approval reference). Development uses a provisional standard rate. |
| Per-order tax snapshot | Treatment, tax code (standard, zero-rated, exempt, not registered), rate, tax base, both parties' legal names, buyer TRN and supplier VAT status as at order time. |
| Commission | Rate and policy version stored on each order; VAT on commission is **not charged** and shown as pending adviser confirmation. |
| Refund parts | Merchandise, delivery and VAT parts recorded per refund and posted to the double-entry ledger in integer fils. Credit-note drafts show these recorded parts (fixed in Phase 9F; previously they recalculated pro rata). |
| Documents | Invoice and credit-note **drafts** only, marked "not a tax invoice" / "not a tax credit note", with no number and no issue date. |
| Statements | Monthly supplier statements from the ledger (sales, commission, reversals, refunds, chargebacks, payouts), with "VAT on commission pending adviser" shown instead of a figure. |
| Exports | Finance and compliance exports (CSV), audited. |

## 4. Questions requiring tax confirmation

1. **Model.** Is the disclosed-intermediary model correct for VAT? Who is the supplier of goods for VAT purposes, and who issues the tax invoice to the buyer for merchandise and delivery?
2. **Commission.** Is VAT due on the 10% commission, who issues the invoice for it, and on what timing? What if the supplier is not VAT registered?
3. **Operator registration.** Given the expected volumes, when must the operating company register (pending founder input on current status)?
4. **Unregistered suppliers.** Confirm that no VAT is shown or charged on goods sold by unregistered suppliers, and what the buyer's document should say.
5. **Classification.** Which goods in the priority categories (textiles, packaging and printing, food and beverage) can be zero-rated or exempt, and should tax codes be set per product?
6. **Delivery.** Does delivery follow the VAT treatment of the goods? How is free collection treated?
7. **Refunds.** Should the VAT part of a partial refund be derived at the order's rate from the taxable parts, rather than entered by finance? Should a delivery-only refund carry VAT when delivery was taxed?
8. **Chargebacks.** VAT treatment of a lost chargeback for the supplier's share and the commission share.
9. **Document content and timing.** Mandatory fields (Arabic requirements, TRNs, addresses), issue timing (payment confirmation or delivery), numbering per issuer, retention period.
10. **E-invoicing.** Which phase of the UAE e-invoicing programme applies to the operator and to suppliers on the platform, from when, and whether an accredited service provider is needed (that would be a new external provider outside the founder's approved list, needing her approval).
11. **Multi-supplier checkout.** Any document or VAT consequence of one payment covering several suppliers.
12. **Self-billing.** Whether the platform may issue invoices on behalf of suppliers (self-billing) and what agreements that requires.

## 5. Outstanding decisions (founder)

- Appoint a tax adviser (scope, budget). Pending.
- Operating company VAT registration and TRN (fact). Pending.
- Whether provider fees are passed to suppliers (affects documents and the fee policy).

## 6. Required deliverables from the adviser

1. Written opinion on items 1 to 4 with an approval reference (entered as `TAX_APPROVAL_REFERENCE`).
2. Sample documents for: registered supplier invoice, unregistered supplier document, commission invoice, credit note for a partial refund, credit note for a delivery-only refund.
3. Rules for refund VAT parts and chargebacks.
4. Product classification guidance for the priority categories.
5. E-invoicing obligations memo with dates.
6. Retention period for tax records.

## 7. Acceptance requirements

- The issuing feature (gap-free numbering per issuer, immutable stored documents, credit notes linked to invoices, English and Arabic) is built to the adviser's samples; output for each sample scenario matches the approved sample.
- `TAX_TREATMENT=supplier_status` and `TAX_APPROVAL_REFERENCE` are set in production; the start-up check passes.
- Supplier statements show VAT on commission as approved.
- E-invoicing work, if required, is scheduled with the founder's approval of any provider.
