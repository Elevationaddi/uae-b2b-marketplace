# Briefing package: UAE lawyer

> Draft for the founder. **No lawyer has been appointed or contacted.** Read with [00-common-background.md](00-common-background.md). The twelve policy drafts are written by the development team, are not legal advice and are not binding.

## 1. Purpose of the engagement

Confirm the legal structure of the marketplace and turn the twelve draft policies into approved English texts (with a qualified Arabic translation), so that registration, company onboarding and checkout can be switched on in production.

## 2. Business model the lawyer is asked to review

- Operator as disclosed intermediary; supplier as seller of record (provisional).
- Companies only, verified by the operator before trading; individuals act for companies with roles.
- 10% commission on merchandise ex VAT and delivery; changes with 30 days' notice.
- Payment through a licensed provider's hosted checkout (Stripe Connect preferred, Mamo alternative); the operator never holds customer funds itself; no "escrow" wording unless the provider and lawyer approve it.
- Payouts weekly after verified delivery plus 14 days, with two finance approvers.
- Disputes within 14 days of verified delivery; operator-run dispute process; refunds through the provider with dual approval.
- Buyer may ask to cancel before dispatch (made-to-order goods need supplier review); supplier may cancel, which goes to a finance-approved full refund.
- Returns are handled inside disputes: support may ask the buyer to send specific lines back; made-to-order goods are normally returnable for defects only (provisional).
- Sourcing-only pilot mode: companies can request and negotiate quotations with no checkout or payment.

## 3. Relevant application safeguards already built

| Area | What the application does |
| --- | --- |
| Policy versions | Twelve policy kinds with numbered versions (DRAFT, APPROVED, RETIRED). Only a super-admin can approve, entering the legal adviser's sign-off reference, an effective date and a fresh authenticator code. |
| Acceptance records | Registration, company submission and checkout or quote acceptance record which version each user accepted, when, from which IP and browser, and for which company. Material changes require re-acceptance before the next action. History is visible to the user and exportable. |
| Draft labelling | Outside production, drafts are shown with a "pending legal review, not binding" label. In production, drafts are never published and registration, company submission and checkout are refused until each required policy is approved. |
| Data rights | Company owners can download their company's data (JSON, 24-hour link) and ask to close the company; compliance reviews closure against blockers (open orders, disputes, unpaid balances) and can place legal holds. Nothing is deleted automatically: deletion is refused in code until a retention schedule is legally approved. |
| Verification | Trade licence number, expiry, documents and authorised signatory; expiry suspends trading and holds payouts. |
| Certificates | Suppliers may submit certificates; a badge appears only after compliance verifies the record with the issuer. The application never claims an independent inspection. |
| Audit | Every sensitive action is recorded in an append-only, hash-chained audit log. |

## 4. Questions requiring legal confirmation

The 34 questions in `docs/legal/README.md` are the full list. The most important, in order:

1. **Licence and activity.** Which licence and activity the operator needs to intermediate B2B sales online, and whether any further approval is needed (depends on the founder's licence authority, pending founder input).
2. **Intermediary role.** Confirm the disclosed-intermediary model, how it is stated on order confirmations and invoices, and which party buyers claim against.
3. **Payment regulation.** Whether the chosen provider's structure means the operator performs no regulated payment or stored-value activity, and how holding periods before payout must be described (not as escrow).
4. **Data protection.** Which regime applies (Federal Decree-Law 45/2021 or DIFC/ADGM rules), data protection officer, cross-border transfer rules, and whether production hosting must be in the UAE. Staging uses Frankfurt for fictional data only (founder approved); production data location is open.
5. **Liability and remedies.** Limitation of liability, indemnities, late-delivery remedies, risk and title transfer, made-to-order cancellation costs, return shipping costs.
6. **Chargebacks and set-off.** Contractual basis for recovering lost chargebacks from suppliers and setting off against future payouts (provisional rule P9-6).
7. **Disputes.** Whether the operator's dispute outcome is binding or a recommendation; governing law and forum (onshore courts, DIFC, ADGM or arbitration).
8. **Prohibited products.** Confirm the lists and permits per restricted category.
9. **Retention.** Retention period per data category and how deletion applies to backups.
10. **Arabic text.** Whether Arabic must prevail and the translation arrangements.
11. **Non-circumvention.** Whether a clause stopping suppliers from completing platform-introduced deals outside the platform is enforceable, and for how long.
12. **Sourcing pilot.** What minimum terms are needed for a sourcing-only pilot with real companies (no payments through the platform).

## 5. Provisional business rules the lawyer should see

These are built and marked provisional in `docs/00-decisions.md`: buyer cancellation before dispatch (P8-19), supplier cancellation by full refund (P8-14), partial shipments and the dispute window from the last proven delivery (P9-13), returns inside disputes (P9-14), chargeback liability (P9-6), suspension holds on payouts (P9-1), policy acceptance mapping (P9-15), sourcing-only pilot (P9-20), certificate verification wording (P9-12, P9-18), data rights and legal holds (P8-24).

## 6. Outstanding decisions (founder)

- Appoint a lawyer (scope, budget). Pending.
- Licence authority and activities (fact). Pending.
- Production data location (UAE or elsewhere) once the regime is confirmed.
- Pilot scope and terms.

## 7. Required deliverables from the lawyer

1. Written opinion on licence, intermediary role and payment-regulation questions (items 1 to 3).
2. Approved English texts of the twelve policies, with a sign-off reference per document (entered in the admin portal when approving each version).
3. Certified Arabic translations of the approved texts.
4. Data protection memo: regime, DPO, transfers, hosting location, consent and cookie banner requirements.
5. Retention schedule per data category (enables the deletion feature that is currently refused).
6. Minimum terms for a sourcing-only pilot.
7. Comments on the provisional rules listed in section 5.

## 8. Acceptance requirements

- Every required policy for registration, company submission and checkout has an approved version with an effective date and sign-off reference in the admin portal; the production start-up check and the registration gate pass.
- The data protection memo states the hosting location requirement explicitly; the infrastructure plan is updated to match before any real data is stored.
- The retention schedule is recorded in the Data retention policy and in `docs/00-decisions.md` before deletion is switched on.
- Any change the lawyer requires to a business rule is recorded as a decision and implemented before launch.
