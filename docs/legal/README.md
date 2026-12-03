# Legal policy drafts

> **These are drafts pending professional UAE legal review.** They were written by the development team to describe how the marketplace works as built. They are not legal advice, have not been reviewed by a qualified UAE lawyer and are not binding. No policy has been approved. The founder has not appointed a legal adviser yet, and nobody has been contacted on the founder's behalf.

## How the drafts are used

- The development seed and `pnpm --filter api legal:import-drafts` load each file as a **DRAFT** policy version. Approved or retired versions are never changed by the import.
- Outside production, the latest draft is shown on `/legal` with a label saying it is pending legal review and not binding, and acceptances record that a draft was accepted.
- In production, drafts are not published and registration, company submission and checkout are refused until a super-admin approves each required policy with the legal adviser's sign-off reference (decision P9-15).
- The Arabic text is a placeholder. A qualified legal translation should be made from the approved English text.

## The twelve drafts

| File | Policy | Accepted at |
| --- | --- | --- |
| [`01-platform-terms.md`](drafts/01-platform-terms.md) | Platform terms of use | Registration |
| [`02-privacy.md`](drafts/02-privacy.md) | Privacy policy | Registration |
| [`03-buyer-agreement.md`](drafts/03-buyer-agreement.md) | Business buyer agreement | Company submission (buyer) |
| [`04-supplier-agreement.md`](drafts/04-supplier-agreement.md) | Manufacturer and supplier agreement | Company submission (seller) |
| [`05-commission-fees.md`](drafts/05-commission-fees.md) | Commission and fee policy | Company submission (seller) |
| [`06-payment-settlement.md`](drafts/06-payment-settlement.md) | Payment and settlement policy | Company submission (seller); checkout and quote acceptance |
| [`07-delivery-fulfilment.md`](drafts/07-delivery-fulfilment.md) | Delivery and fulfilment policy | Company submission (seller); checkout and quote acceptance |
| [`08-cancellation-returns.md`](drafts/08-cancellation-returns.md) | Cancellation, returns and refunds policy | Checkout and quote acceptance |
| [`09-dispute-resolution.md`](drafts/09-dispute-resolution.md) | Dispute resolution policy | Company submission (buyer and seller); checkout and quote acceptance |
| [`10-prohibited-products.md`](drafts/10-prohibited-products.md) | Prohibited and restricted products policy | Company submission (seller) |
| [`11-data-retention.md`](drafts/11-data-retention.md) | Data retention and deletion policy | Published for information, not accepted separately |
| [`12-cookies.md`](drafts/12-cookies.md) | Cookie policy | Registration |

## Open legal questions

The drafts leave 34 points for the legal adviser. They are listed here so they can be answered in one pass.


### Platform terms of use

1. Which licensed entity operates the Platform, under which licensing authority and activity (for example an e-commerce or marketplace activity), and whether any additional approval is needed to intermediate business-to-business sales.
2. Confirm the Operator's role (disclosed agent or intermediary, not the seller of record) and how this is stated on order confirmations and invoices. The current tax configuration assumes a disclosed-intermediary model that has not been professionally approved.
3. Which documents are legally required for verification (for example Emirates ID of the signatory, VAT registration certificate, free zone licences) and how long they must be kept.
4. Confirm that the chosen provider's structure (for example connected accounts) means the Operator does not perform a regulated payment or stored-value activity, and what the Operator may say about it.
5. The limitation of liability, exclusions, indemnities and any cap must be drafted by the legal adviser in line with UAE Civil Code limits on excluding liability.
6. Minimum notice period for material changes, and whether continued use can amount to acceptance for business users.
7. Whether the Arabic text must prevail, and the arrangements for a certified legal translation. The Arabic version will be added after the English text is approved.
8. Governing law (UAE federal law and the law of which emirate) and forum (onshore courts, DIFC or ADGM courts, or arbitration). See also the Dispute resolution policy.

### Privacy policy

9. Which data protection regime applies (Federal Decree-Law No. 45 of 2021 on personal data protection, and/or DIFC or ADGM rules if the Operator is in a financial free zone), and whether a data protection officer must be appointed.
10. The legal basis for each purpose, and whether any processing needs consent.
11. Conditions for transferring personal data outside the UAE, and whether production hosting must be in the UAE.
12. The full set of data subject rights that apply, response times, and how requests from team members (not owners) are handled.

### Business buyer agreement

13. How the Operator's intermediary role is described, and which party a buyer may claim against for non-conformity, late delivery or defective goods.
14. Limits of the Operator's liability to buyers, termination rights and the effect of termination on open orders.

### Manufacturer and supplier agreement

15. Which product safety, labelling, conformity (for example ECAS/EQM) and permit obligations suppliers must confirm, and whether the Operator must verify any of them.
16. The contractual basis and limits for recovering amounts from suppliers, including set-off against future payouts.
17. Whether, and for how long, a supplier may be prohibited from completing transactions introduced through the Platform outside it, and whether such a clause is enforceable.
18. Who issues the tax invoice to the buyer, and for which amounts, under the approved tax model.
19. Notice, appeal and termination rights, and the treatment of held balances on termination.

### Commission and fee policy

20. Whether VAT is charged on the commission, by whom, and how it is invoiced to the supplier.
21. Whether payment processing fees are borne by the Operator or passed to suppliers, and how this is disclosed.

### Payment and settlement policy

22. Which provider and account structure will be used, whether the arrangement requires any Central Bank of the UAE licence or approval for the Operator, and how holding periods before payout must be described so that they are not presented as escrow.
23. Allocation of chargeback losses between the Operator and suppliers.

### Delivery and fulfilment policy

24. When risk of loss and ownership pass from supplier to buyer (dispatch, delivery or collection), and how this interacts with Incoterms for business buyers.
25. Remedies for late delivery, including when a buyer may cancel for delay.

### Cancellation, returns and refunds policy

26. Whether a business buyer may be charged for costs already incurred on made-to-order goods when cancelling.
27. Who pays return shipping in each case, and the legal position on returns of custom goods between businesses.
28. Refund timelines, and VAT treatment of partial refunds (credit notes).

### Dispute resolution policy

29. Whether the Operator's outcome is a binding decision, a recommendation, or an internal process that leaves the parties free to go to court or arbitration, and how that is worded.
30. The forum for disputes that the Platform process does not resolve (UAE onshore courts, DIFC or ADGM courts, or arbitration), and any time limits.

### Prohibited and restricted products policy

31. Confirm the final lists against UAE federal and emirate rules, which permits suppliers and buyers must hold for each restricted category, and what the Operator must check before listing.

### Data retention and deletion policy

32. The retention period for each category (for example the record-keeping periods under UAE commercial and tax law), and when data must be deleted or anonymised.
33. How deletion requests apply to backups.

### Cookie policy

34. Whether a consent banner is required for strictly necessary cookies under the applicable regime, and what must change if analytics are added later.
