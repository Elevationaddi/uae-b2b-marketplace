# Scopes of work and quotation requests (Q14)

**Date:** 2026-12-03. Four ready-to-send requests for **you** to send when you choose. **Nobody has been contacted, appointed, hired or paid.** Each request goes with the matching briefing (01 to 04) and the common background (00). Replace the bracketed items with your setup-form answers. Do not attach secrets or real customer data.

---

## 1. UAE lawyer

**Subject:** Request for quotation: legal review for a UAE B2B procurement marketplace

We operate [legal name], licensed by [authority] for [activities]. We have built a B2B marketplace connecting verified UAE buyers with suppliers and manufacturers (RFQs, quotations, wholesale orders, payments through a licensed provider). We request a fixed-fee or capped quotation for:

1. **Licensing opinion:** whether our licence and activities allow operating the marketplace, and any additional approval needed.
2. **Payment and intermediary opinion:** whether our role (disclosed intermediary, payments collected and paid out by a licensed provider, payouts held until delivery plus a 14-day dispute window) needs any payment-services licence, and acceptable wording (not "escrow").
3. **Data protection:** applicable regime (federal or free zone), hosting outside the UAE (Frankfurt), cross-border transfer basis, DPO need, breach notification duties.
4. **Review and approval of 12 draft documents** (English, about 5,200 words in total): platform terms, privacy policy, buyer agreement, supplier agreement, commission and fees, payment and settlement, delivery and fulfilment, cancellation and returns, dispute resolution, prohibited products, data retention, cookies. Tracked changes and a sign-off reference for each approved version.
5. **Specific provisional rules:** chargeback loss recovery from suppliers, supplier suspension and payout holds, partial shipment and dispute rights, custom-manufacturing cancellation, full payment at order placement.
6. **Retention schedule** for business, financial and personal records.
7. **Minimum terms for an invitation-only sourcing pilot** (no payments).
8. Review of the payment provider agreement, once received.

**Please state:** fee per item or in total, hours included, who will work on it, timeline per item, whether Arabic translation is included or should be quoted separately (certified translation of approved texts), and your experience with UAE e-commerce or marketplace clients.

**Not in scope:** litigation, company formation, trademark filings.

---

## 2. UAE tax adviser

**Subject:** Request for quotation: VAT model and tax documents for a UAE B2B marketplace

We request a quotation for:

1. **VAT model** for a disclosed-intermediary marketplace: VAT on supplier sales, on our 10% commission (charged on merchandise excluding VAT and delivery), on delivery charges and on provider fees.
2. **Our VAT registration** position given our status [VAT registered / not / applying] and expected volumes.
3. **Documents:** which tax invoices, credit notes and commission invoices the platform may issue or must not issue, numbering, timing, mandatory content in English and Arabic. Review of our sample drafts (provided).
4. **Refunds and chargebacks:** VAT treatment and credit-note rules, including partial refunds split into merchandise, delivery and VAT.
5. **Supplier VAT status checks:** whether our process (TRN recorded, compliance confirmation, no VAT charged for confirmed non-registered suppliers) is adequate.
6. **E-invoicing:** obligations and dates under the UAE e-invoicing programme as they apply to us and our suppliers.
7. **Product categories:** VAT classification for fashion and textiles, packaging, and food and beverage.
8. A written approval reference we can record when the documents match your samples.

**Please state:** fee per item or total, timeline, and whether ongoing advice is offered separately.

---

## 3. Licensed payment provider (Stripe Connect or Mamo)

Use `../payment-provider-questions.md` section 1 (15 topics) as the body of the request, with briefing 03.

**Subject:** Marketplace payments for a UAE B2B platform: eligibility and pricing request

**Please provide:** written eligibility confirmation for our entity, the fund-flow model you recommend, your full fee schedule (including chargeback, account and payout fees), your marketplace agreement for legal review, report format specifications, test-mode capabilities, and onboarding timelines for us and for suppliers.

**We are not requesting** an account, credentials or a contract at this stage.

---

## 4. Penetration tester

**Subject:** Request for quotation: penetration test of a B2B marketplace (staging)

**Target:** a private staging environment with fictional data only (Vercel web, API and admin origins; Render PostgreSQL), available after staging is authorised. No production systems, no real customer data.

**Scope:**

1. Web application and API (about 380 documented operations, `docs/api/openapi.json`): authentication, two-step sign-in for staff and company users, recovery and reset procedures, sessions and CSRF, access control between companies (tenant isolation) and between roles, admin origin separation.
2. Business logic: checkout and totals, refunds and payouts with dual approval, disputes, emergency controls, policy acceptance, sourcing-only mode.
3. File uploads and downloads (type checks, malware scanning, signed access).
4. Webhook intake (signature verification, replay).
5. Configuration: security headers, CSP, cookies, TLS, rate limits.
6. One retest after fixes.

**Accounts provided:** test accounts for each company and staff role (fictional), authenticator secrets shared through a channel you specify, never by email.

**Please state:** method (for example OWASP ASVS level 2 / WSTG), days of testing, fee, report format with severity ratings, retest fee, availability, and certifications (for example OSCP, CREST).

**Rules of engagement to agree:** testing windows, no denial-of-service testing, no social engineering of staff, immediate notice of Critical findings.
