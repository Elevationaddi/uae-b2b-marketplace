# UAE legal and tax requirements

**Audit date:** 2026-11-30. **This is not legal or tax advice.** It lists what software can and cannot do and what a qualified UAE lawyer and tax adviser must confirm. Your decision register records that neither adviser has been appointed yet. **The application must not be described as legally compliant until those professionals have approved it.**

## Summary

The software has the technical hooks most of these items need (versioned company terms acceptance, configurable tax treatment that fails closed, invoice and credit-note drafts, retention settings that refuse deletion, legal holds, data export, audit trail). **No legal document exists**: no terms, privacy notice, cookie notice or policy pages in the app, and no drafts in the repository, although founder decision F11 asked for 12 drafts for lawyer review. The company terms version in code is the placeholder `dev-1` (`packages/contracts/src/companies.ts:168`).

## Item by item

| Item | What the application supports technically | Documentation missing | Needs UAE lawyer or tax adviser | Cannot be confirmed by software alone |
|---|---|---|---|---|
| Business licence activities | Configurable product name; nothing licence-specific | Licence copy and activity list | Lawyer: whether your licence covers operating an online B2B marketplace (e-commerce / portal activities) and acting as an intermediary | Whether the licensing authority (mainland DED or a free zone) permits the model |
| Marketplace intermediary structure | Disclosed-intermediary flows: suppliers sell, platform charges commission (F05); "never call it escrow" respected | Structure memo | Lawyer and tax adviser: agent vs principal, who is seller of record, liability allocation | Regulatory position |
| Payment processing arrangements | Provider-agnostic adapter interface; no funds held by the platform | Provider agreement | Lawyer: provider contract, whether any activity needs a Central Bank licence (avoided by using a licensed provider) | Provider underwriting |
| UAE data protection | Export, closure, legal holds, access control, audit | Privacy notice, records of processing, data processing terms with providers | Lawyer: Federal Decree-Law 45 of 2021 (PDPL) obligations and its implementing rules; DIFC or ADGM law instead if the company is licensed there | Lawful basis and notices |
| Cross-border data storage | Frankfurt hosting documented; no claim of UAE storage | Transfer assessment | Lawyer: whether storing UAE business and personal data in Germany is permitted and on what conditions | - |
| Supplier verification obligations | Trade licence, authorised representative evidence, expiry handling (A08, A10) | Verification policy and category-specific rules (D02 open) | Lawyer: KYB depth, regulated categories (food, cosmetics, electronics conformity) | Category regulators' requirements |
| Terms and conditions | Company-level versioned acceptance on submission | **Missing** | Lawyer drafts or reviews | - |
| Buyer agreement | Same mechanism | **Missing** | Lawyer | - |
| Supplier and manufacturer agreement | Same mechanism | **Missing** (must include commission, payout timing, chargeback liability, data use) | Lawyer | - |
| Privacy policy | No page | **Missing** | Lawyer | - |
| Cookie policy | Essential cookies only (session, CSRF, locale) | **Missing** | Lawyer | - |
| Commission policy | Versioned commission with 30-day notice (P8-16) | **Missing** text | Lawyer and tax adviser | - |
| Delivery policy | Per-emirate fees, collection, proof (P8-18) | **Missing** | Lawyer | - |
| Cancellation policy | Buyer and supplier cancellation rules (P8-14, P8-19) | **Missing** | Lawyer: consistency with UAE consumer rules where buyers are small businesses | - |
| Returns and refunds policy | Supplier return policy text on storefront; dispute-led refunds | **Missing** platform policy | Lawyer | - |
| Dispute resolution policy | Full workflow, 14-day window | **Missing** | Lawyer: governing law, escalation, limitation of platform liability | - |
| Prohibited and restricted products | Restricted terms (block or review) seeded in `apps/api/src/cli/seed-catalog.ts`; D14 provisional | **Missing** final list | Lawyer and category specialists | - |
| VAT registration and treatment | `TAX_TREATMENT`, supplier VAT status and TRN confirmed by compliance; production refuses without `TAX_APPROVAL_REFERENCE` | Tax memo | Tax adviser: your own VAT registration, VAT on commission, treatment of delivery charges, disclosed-agent rules | FTA position |
| Tax invoices | Drafts only (P8-11) | Invoice template and numbering rules | Tax adviser: who issues, mandatory fields (Arabic, TRN), simplified vs full | - |
| Credit notes | Drafts only (P8-25) | Template | Tax adviser, including the pro-rata VAT method on partial refunds | - |
| Financial record retention | Append-only financial tables; retention settings report-only | Retention schedule | Tax adviser and lawyer: retention period for tax records (commonly at least 5 years in the UAE; confirm) | - |
| E-invoicing | **Not supported** | Plan | Tax adviser: the Ministry of Finance published Ministerial Decisions 243 and 244 of 2025 phasing in mandatory e-invoicing (pilot from 2026, larger businesses first, then others in 2027, via Accredited Service Providers). Timelines have been revised since; confirm current dates. An Accredited Service Provider is an external, usually paid, platform that is **not** on your approved list | Whether you, your suppliers or both are in scope, and when |
| Data retention and deletion | Settings exist; deletion refused (A13) | Retention and deletion policy | Lawyer | - |

## What software development can do after professional approval

- Publish approved documents as versioned pages in English and Arabic and record each user's acceptance with time and version (2-3 days, P0-07).
- Turn invoice and credit-note drafts into binding documents with sequential numbering, Arabic fields and PDF (6-10 days, P0-08).
- Enable retention deletion with the approved schedule (3 days, P2-03).
- Integrate an Accredited Service Provider for e-invoicing if required (estimate unknown until a provider is chosen; also needs your platform exception).

## What cannot be confirmed through software alone

Licence scope, intermediary status, VAT treatment, data-transfer legality, payment-licensing position, consumer-law applicability, e-invoicing scope, and enforceability of the terms. Each needs a signed professional opinion recorded in the decision register before launch.
