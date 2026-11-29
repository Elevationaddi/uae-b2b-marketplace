# 00. Claude Design brief

This is the starting point for designing Manufacturers Marketplace (working title) in Claude Design. It describes the application as built on `main` at d1fc621 (pull requests up to #28; checked 29 November 2026), the founder's answers to all 21 UX decisions and the founder's decisions of 29 November 2026. Everything here is documentation; nothing in the application was changed.

## What to design

Three interfaces, each documented on its own so it can be designed independently. Every screen has the founder's 19 items: purpose, navigation location, permissions, layout, components, displayed data, buttons and actions, form fields, validation, API dependencies, loading, empty, error and success states, confirmation dialogs, mobile, desktop, Arabic/RTL, and interactions with other roles.

| Interface | Standalone document | Screens (incl. shared) | Functional / sandbox only / planned or proposed / needs production approval | P0 | Current navigation (English / Arabic labels from the app) | Design first |
|---|---|---|---|---|---|---|
| Business buyers | [experiences/buyer.md](experiences/buyer.md) | 109 | 81 / 6 / 13 / 9 | 72 | Addresses (العناوين) · Disputes (النزاعات) · Support (الدعم) · Requests for quotation (طلبات عروض الأسعار) · New request (طلب جديد) · Cart (السلة) · Orders (الطلبات) · Spend (الإنفاق) | Marketplace (PUB-01…PUB-10), RFQ and quotes (BUY-03…BUY-15, BUY-32, BUY-34, BUY-38), cart and checkout with delivery or collection (BUY-16, BUY-17, BUY-35), order detail with cancellation, disputes and invoice drafts (BUY-24, BUY-31, BUY-27, BUY-37), monthly spend (BUY-33) |
| Manufacturers and suppliers | [experiences/supplier.md](experiences/supplier.md) | 110 | 86 / 2 / 14 / 8 | 67 | Overview (نظرة عامة) · Storefront (واجهة المتجر) · Products (المنتجات) · Add product (إضافة منتج) · Inventory (المخزون) · Pricing (الأسعار) · Company settings (إعدادات الشركة) · Orders (الطلبات) · Quotation requests (طلبات عروض الأسعار) · Messages (الرسائل) · Finance (المالية) · Disputes (النزاعات) · Support (الدعم) · Quotes (عروض الأسعار) | Overview (SEL-01), storefront with delivery rates and collection (SEL-02, SEL-04), product editor and pricing (SEL-08, SEL-11), RFQ inbox and quote form with sample terms and revision rounds (SEL-20…SEL-23, SEL-39, SEL-40), free sample delivery (SEL-42), orders and fulfilment (SEL-28, SEL-29, SEL-36, SEL-41), finance and payouts (SEL-32) |
| Platform administrators | [experiences/admin.md](experiences/admin.md) | 70 | 47 / 16 / 6 / 1 | 36 | Staging mailbox (صندوق بريد الاختبار) · Overview (نظرة عامة) · Verification (التحقق) · Companies (الشركات) · Users (المستخدمون) · Audit log (سجل التدقيق) · Staff (الموظفون) · Catalog (الكتالوج) · Listings (الإدراجات) · Storefronts (واجهات المتاجر) · Categories (الفئات) · Restricted terms (الكلمات المحظورة) · Featured (المميزة) · Orders (الطلبات) · Payments and ledger (المدفوعات والدفتر) · Disputes (النزاعات) · Refunds (المبالغ المستردة) · Payouts (التحويلات للموردين) · Supplier reviews (تقييمات الموردين) · Support queue (قائمة الدعم) · Reports (التقارير) · Requests for quotation (طلبات عروض الأسعار) · Settlement holds (تعليق التسويات) · Commission (العمولة) | Operations overview (ADM-01), verification (ADM-02…ADM-04), company detail with VAT, legal holds and closure (ADM-06, ADM-51, ADM-54), moderation (ADM-11…ADM-16), disputes with proof review (ADM-39, ADM-59), refunds and payouts with dual control and the weekly schedule (ADM-32…ADM-37, ADM-61, ADM-62), commission and holds (ADM-56, ADM-57), reports (ADM-44), staging mailbox (ADM-60) |


Shared, public and system screens (marketplace, sign-in, company, messages, notifications, support, errors) are repeated inside each interface document. Totals for the whole product: 218 screens, 86 components, 33 journeys, about 1310 frames.

## Functional, planned and needing production approval

Every screen heading ends with its readiness, and every specification table has a Readiness row. Only screens marked Functional or Functional in sandbox only exist in the application. The full register, with priorities and what each unbuilt screen depends on, is section 29.

| Readiness | Meaning | Screens |
|---|---|---|
| Functional | Built on `main`, tested, and usable on private staging with fictional data. "Partial" screens work but have a recorded gap. | 162 |
| Functional in sandbox only | Built and tested, but every money movement is simulated. Going live needs a licensed payment processor, tax or legal sign-off and the founder's production approval. Staging-only tools (sandbox payment page, provider simulator, staging mailbox, staging banner) never appear in production. | 22 |
| Planned, not built | Approved or required by a founder decision, but not in the code. Design it as future work. | 6 |
| Proposed, not built | Recommended by the UX audit, not yet approved or built. Design it only as an option. | 16 |
| Needs production approval, not built | Not in the code and cannot be built or switched on until an external provider, legal or tax adviser, or the founder's production approval is in place. | 12 |


## How to use this package

1. Read this brief and section 28 (visual direction: approved palette, temporary free font, text placeholder logo).
2. Design the components in section 17 first (86 components with variants and states, deliverable 04). Components C-77 to C-86 cover the newest flows: negotiation rounds, samples, delivery rates, delivery choice, request state lines, free sample delivery, data rights, proof review, payout schedule and staging.
3. Design each interface from its experience document, P0 screens first, following the journeys in section 5 (deliverable 02 has every flow as a diagram).
4. For every screen produce desktop (1440px) and mobile (360px) in English, and Arabic RTL for P0 pages (section 19 responsive rules, section 20 localisation). Use the real copy in section 22; section 22.3a lists the strings added by the latest pull requests.
5. Include the loading, empty, error, forbidden and success variants listed per screen (section 18) and the confirmation dialogs.
6. Use the wireframes in section 23 (W-01 to W-23) as layout starting points, not as visual design.

## Financial workflows to cover

- Checkout with per-supplier delivery or free collection, VAT by confirmed supplier status, 15-minute stock hold and sandbox payment (BUY-16…BUY-18, BUY-35, FIN-01).
- Quote orders with a 72-hour payment window; counteroffers inside revision requests (3 rounds); paid and free samples.
- Order money views per role: buyer (no commission), supplier (commission and payable), admin (payments, refunds, payouts) (section 13).
- Buyer and supplier cancellation, disputes, refunds split by merchandise, delivery and VAT, with requester and different approver (FD-01).
- Settlement states, holds, weekly proposed payouts (Monday 10:00 Dubai, holidays), confirm, withdraw and approve (ADM-35, ADM-61, ADM-62, ADM-37).
- Versioned commission with 30 days' notice (ADM-56); invoice and credit-note drafts that are not tax documents (BUY-37); monthly spend (BUY-33).
- Every money screen outside production carries the sandbox label. All amounts come from the server in integer fils and display as AED.

## Constraints

- Do not finalise the product name or logo. The founder will complete and approve the visual design before final frontend styling is applied to the application.
- Use only free, open-licence fonts and icons. No paid fonts, stock imagery, icon subscriptions, design platforms or third-party design services.
- External platforms are limited to Claude, ChatGPT, Vercel, GitHub and Render. Do not design integrations with any other provider. Payments stay in sandbox; there is no live payment, payout onboarding or production email.
- Do not show figures, statuses or actions the server does not provide. Screens marked Planned, Recommended or Blocked are not built and are included only so they can be planned (section 4 legend).

## Not built: planned or needing production approval

Proposed screens (not approved) are listed in section 29.5.

| Screen | Readiness | Why |
|---|---|---|
| PUB-22 Terms and conditions | Needs production approval, not built | Legal drafting for UAE lawyer review (founder decision 11, D15) |
| PUB-23 Privacy policy | Needs production approval, not built | D09, D15, founder decision 11 |
| PUB-24 Returns, refunds and cancellation policy | Needs production approval, not built | Legal approval before production |
| PUB-25 Other policy pages (template) | Needs production approval, not built | Founder decision 11 (12 documents for lawyer review) |
| ACC-17 Billing, invoices and statements | Needs production approval, not built | D06 tax approval, founder decision 5 |
| ACC-18 Policy acceptance and re-acceptance (clickwrap) | Needs production approval, not built | FD-16 answered (A); not built: policy texts and versions wait for a UAE legal adviser. Registration (AUTH-01) shows no acceptance checkbox today. |
| MSG-04 Message attachments | Planned, not built | Attach files to messages (column reserved; not built). |
| BUY-01 Buyer dashboard | Planned, not built | FD-21 answered (B); Gap G-01; monthly spend already built as its own page (BUY-33) |
| BUY-28 Invoices and tax documents (buyer) | Needs production approval, not built | Tax approval; D06; Gap G-03; Non-binding drafts per order exist since PR #14 (BUY-37); this list of binding invoices stays blocked until a tax adviser approves (FD-06). |
| BUY-30 Reorder | Planned, not built | Gap G-11 |
| FIN-02 Live payment provider checkout | Needs production approval, not built | Licensed payment processor (to be chosen before production); founder approval |
| FIN-03 Bank transfer instructions | Needs production approval, not built | Provider choice; reconciliation UI (ADM-31) |
| SEL-33 Payout account onboarding | Needs production approval, not built | Licensed payment processor (to be chosen before production) |
| SEL-34 Statements and commission invoices | Needs production approval, not built | Tax approval; D06 |
| SEL-35 Seller analytics | Planned, not built | Analytics decision |
| SEL-37 Returns handling | Planned, not built | Returns policy (legal); PR #17 added storefront return policy text; a returns workflow stays planned (FD-09: disputes cover damaged, wrong, short or missing goods). |
| ADM-18 Storefront detail (admin) | Planned, not built | Gap G-17 |
| ADM-50 Tax configuration and invoicing | Needs production approval, not built | Tax adviser approval; Gap G-04; TAX_TREATMENT is a deployment setting since PR #14 (P8-9); a tax screen stays blocked until the tax adviser is appointed (FD-06). |
