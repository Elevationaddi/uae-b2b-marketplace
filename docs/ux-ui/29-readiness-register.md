# 29. Implementation status, priority and planned or blocked register

This register answers three questions for every one of the 218 screens: is it functional today, what priority does it have, and what stops it if it is not built. It uses the code on `main` at d1fc621 (pull requests up to #28). Nothing that is not built is described as complete. The final product name and logo are pending.

## 29.1 Readiness categories

| Readiness | Meaning | Screens |
|---|---|---|
| Functional | Built on `main`, tested, and usable on private staging with fictional data. "Partial" screens work but have a recorded gap. | 162 |
| Functional in sandbox only | Built and tested, but every money movement is simulated. Going live needs a licensed payment processor, tax or legal sign-off and the founder's production approval. Staging-only tools (sandbox payment page, provider simulator, staging mailbox, staging banner) never appear in production. | 22 |
| Planned, not built | Approved or required by a founder decision, but not in the code. Design it as future work. | 6 |
| Proposed, not built | Recommended by the UX audit, not yet approved or built. Design it only as an option. | 16 |
| Needs production approval, not built | Not in the code and cannot be built or switched on until an external provider, legal or tax adviser, or the founder's production approval is in place. | 12 |


Readiness is derived from the implementation status in section 4: Implemented and Partial are functional; Planned and Recommended are not built; Blocked needs production approval.

## 29.2 Counts per interface (shared screens counted in each interface that uses them)

| Interface | Functional | Functional in sandbox only | Planned, not built | Proposed, not built | Needs production approval, not built | P0 | P1 | P2 | Total |
|---|---|---|---|---|---|---|---|---|---|
| Business buyers | 81 | 6 | 3 | 10 | 9 | 72 | 29 | 8 | 109 |
| Manufacturers and suppliers | 86 | 2 | 3 | 11 | 8 | 67 | 32 | 11 | 110 |
| Administrators | 47 | 16 | 1 | 5 | 1 | 36 | 22 | 12 | 70 |


## 29.3 Current implementation status

Pull requests merged up to #28; app in sandbox mode; nothing deployed. Automated evidence for PR #28: 317 unit and integration tests and 146 browser tests reported by the build. Staging (Vercel plus Render PostgreSQL, Option A) is approved as architecture only and waits for the founder's billing review and written authorisation. All production launch blockers remain open.

| Status | Screens |
|---|---|
| Implemented | 182 |
| Partial | 2 |
| Planned | 6 |
| Recommended | 16 |
| Blocked | 12 |


## 29.4 Functional in sandbox only

These screens work end to end, but money is simulated. Design them with the sandbox label visible.

| ID | Screen | Interface | Priority | Note |
|---|---|---|---|---|
| SYS-03 | Sandbox and staging banner | Business buyers, Manufacturers and suppliers, Platform administrators | P0 | Functional in sandbox only (staging tool, never shown in production) |
| BUY-17 | Checkout | Business buyers | P0 | Functional in sandbox only |
| BUY-18 | Checkout status and payment | Business buyers | P0 | Functional in sandbox only |
| BUY-19 | Cancel checkout dialog | Business buyers | P0 | Functional in sandbox only |
| BUY-37 | Invoice draft (order section) | Business buyers | P1 | Functional in sandbox only |
| FIN-01 | Sandbox payment page | Business buyers | P0 | Functional in sandbox only (staging tool, never shown in production) |
| SEL-32 | Seller finance | Manufacturers and suppliers | P0 | Functional in sandbox only |
| ADM-30 | Finance overview | Platform administrators | P0 | Functional in sandbox only |
| ADM-31 | Reconciliation case resolution | Platform administrators | P0 | Functional in sandbox only |
| ADM-32 | Refunds | Platform administrators | P0 | Functional in sandbox only |
| ADM-33 | Request refund form | Platform administrators | P0 | Functional in sandbox only |
| ADM-34 | Approve or reject refund dialog | Platform administrators | P0 | Functional in sandbox only |
| ADM-35 | Payouts | Platform administrators | P0 | Functional in sandbox only |
| ADM-61 | Confirm or withdraw a proposed payout | Platform administrators | P0 | Functional in sandbox only |
| ADM-62 | UAE public holidays (payout section) | Platform administrators | P1 | Functional in sandbox only |
| ADM-60 | Staging mailbox | Platform administrators | P1 | Functional in sandbox only (staging tool, never shown in production) |
| ADM-36 | Request payout dialog | Platform administrators | P0 | Functional in sandbox only |
| ADM-37 | Approve or reject payout dialog | Platform administrators | P0 | Functional in sandbox only |
| ADM-56 | Commission policy | Platform administrators | P0 | Functional in sandbox only |
| ADM-57 | Settlement holds | Platform administrators | P0 | Functional in sandbox only |
| ADM-58 | Release hold dialog | Platform administrators | P0 | Functional in sandbox only |
| ADM-53 | Sandbox provider simulator | Platform administrators | P2 | Functional in sandbox only (staging tool, never shown in production) |


## 29.5 Planned and blocked features register

Screens that do not exist in the code. Design them as future states; do not show them as working.

### Planned, not built

| ID | Screen | Interface | Priority | What it depends on |
|---|---|---|---|---|
| MSG-04 | Message attachments | Business buyers, Manufacturers and suppliers | P1 | Attach files to messages (column reserved; not built). |
| BUY-01 | Buyer dashboard | Business buyers | P0 | FD-21 answered (B); Gap G-01; monthly spend already built as its own page (BUY-33) |
| BUY-30 | Reorder | Business buyers | P2 | Gap G-11 |
| SEL-35 | Seller analytics | Manufacturers and suppliers | P2 | Analytics decision |
| SEL-37 | Returns handling | Manufacturers and suppliers | P2 | Returns policy (legal); PR #17 added storefront return policy text; a returns workflow stays planned (FD-09: disputes cover damaged, wrong, short or missing goods). |
| ADM-18 | Storefront detail (admin) | Platform administrators | P2 | Gap G-17 |


### Proposed, not built

| ID | Screen | Interface | Priority | What it depends on |
|---|---|---|---|---|
| PUB-08 | Product image viewer (lightbox) | Business buyers, Manufacturers and suppliers | P1 | Inspect product photography at full size (product imagery is the main visual focus). |
| PUB-16 | About the platform | Business buyers, Manufacturers and suppliers | P1 | Brand deferred; legal wording for payments (D05, D15) |
| PUB-17 | How it works | Business buyers, Manufacturers and suppliers | P1 | Payout timing wording depends on D05 integration |
| PUB-18 | Pricing and fees | Business buyers, Manufacturers and suppliers | P1 | Commission & fee policy legal review; tax model D06 |
| PUB-19 | Frequently asked questions | Business buyers, Manufacturers and suppliers | P1 | Policies pending legal review |
| PUB-20 | Help centre | Business buyers, Manufacturers and suppliers | P2 | Self-service articles and a route into support tickets. |
| PUB-21 | Contact | Business buyers, Manufacturers and suppliers | P1 | No approved email provider (founder 29 Nov: only Claude, ChatGPT, Vercel, GitHub and Render); business email placeholder until a domain is approved |
| PUB-26 | Become a supplier | Manufacturers and suppliers | P1 | A09, A10 |
| PUB-27 | Site footer and legal centre | Business buyers, Manufacturers and suppliers | P0 | Brand deferred (text placeholder only) |
| SYS-04 | Trading unavailable / maintenance | Business buyers, Manufacturers and suppliers, Platform administrators | P2 | Explain when checkout or trading is disabled (TRADING_ENABLED off, provider outage) while records stay readable. |
| BUY-29 | Payment history (buyer) | Business buyers | P2 | One list of all payments and refunds for the workspace (today visible only inside each checkout/order). |
| SEL-38 | Production milestones (made to order) | Manufacturers and suppliers | P2 | Share progress on long lead-time made-to-order orders (e.g. materials sourced, production started, QC passed). Only order state PROCESSING exists today. |
| ADM-47 | Platform settings (not built) | Platform administrators | P2 | FD-04 answered; P8-15 (schedule from environment); not requested |
| ADM-48 | Logistics and delivery settings | Platform administrators | P2 | FD-08 answered (A); P8-18 |
| ADM-49 | System health and webhooks | Platform administrators | P2 | Integration status, quarantined webhooks, queue depth, worker jobs. Public /status exists; admin view only shows a quarantine count. |
| ADM-52 | Executive analytics | Platform administrators | P2 | Analytics scope |


### Needs production approval, not built

| ID | Screen | Interface | Priority | What it depends on |
|---|---|---|---|---|
| PUB-22 | Terms and conditions | Business buyers, Manufacturers and suppliers | P0 | Legal drafting for UAE lawyer review (founder decision 11, D15) |
| PUB-23 | Privacy policy | Business buyers, Manufacturers and suppliers | P0 | D09, D15, founder decision 11 |
| PUB-24 | Returns, refunds and cancellation policy | Business buyers, Manufacturers and suppliers | P0 | Legal approval before production |
| PUB-25 | Other policy pages (template) | Business buyers, Manufacturers and suppliers | P1 | Founder decision 11 (12 documents for lawyer review) |
| ACC-17 | Billing, invoices and statements | Business buyers, Manufacturers and suppliers | P0 | D06 tax approval, founder decision 5 |
| ACC-18 | Policy acceptance and re-acceptance (clickwrap) | Business buyers, Manufacturers and suppliers | P0 | FD-16 answered (A); not built: policy texts and versions wait for a UAE legal adviser. Registration (AUTH-01) shows no acceptance checkbox today. |
| BUY-28 | Invoices and tax documents (buyer) | Business buyers | P1 | Tax approval; D06; Gap G-03; Non-binding drafts per order exist since PR #14 (BUY-37); this list of binding invoices stays blocked until a tax adviser approves (FD-06). |
| FIN-02 | Live payment provider checkout | Business buyers | P0 | Licensed payment processor (to be chosen before production); founder approval |
| FIN-03 | Bank transfer instructions | Business buyers | P1 | Provider choice; reconciliation UI (ADM-31) |
| SEL-33 | Payout account onboarding | Manufacturers and suppliers | P0 | Licensed payment processor (to be chosen before production) |
| SEL-34 | Statements and commission invoices | Manufacturers and suppliers | P1 | Tax approval; D06 |
| ADM-50 | Tax configuration and invoicing | Platform administrators | P1 | Tax adviser approval; Gap G-04; TAX_TREATMENT is a deployment setting since PR #14 (P8-9); a tax screen stays blocked until the tax adviser is appointed (FD-06). |


Feature-level gaps that are not separate screens (for example clickwrap texts, malware scanning, live email) are in section 26.

## 29.6 Screen priority register

P0 essential for launch · P1 important for launch · P2 post-launch. Within each interface, design P0 functional screens first.

### Business buyers

| Priority | ID | Screen | Type | Readiness |
|---|---|---|---|---|
| P0 | PUB-01 | Marketplace home | Page | Functional |
| P0 | PUB-02 | Category directory | Page | Functional |
| P0 | PUB-03 | Category page | Page | Functional |
| P0 | PUB-04 | Search results | Page | Functional |
| P0 | PUB-05 | Filter panel / mobile filter sheet | Overlay | Functional |
| P0 | PUB-07 | Product detail | Page | Functional |
| P0 | PUB-09 | Supplier directory | Page | Functional |
| P0 | PUB-10 | Supplier storefront (manufacturer profile) | Page | Functional |
| P0 | AUTH-01 | Create account (register) | Page | Functional |
| P0 | AUTH-02 | Check your email | Page | Functional |
| P0 | AUTH-03 | Verify email | Page | Functional |
| P0 | AUTH-04 | Sign in | Page | Functional |
| P0 | AUTH-05 | Forgot password | Page | Functional |
| P0 | AUTH-06 | Reset password | Page | Functional |
| P0 | AUTH-07 | Email verification gate | Page | Functional |
| P0 | AUTH-08 | Accept team invitation | Page | Functional |
| P0 | ACC-01 | Home (workspace hub) | Page | Functional |
| P0 | ACC-02 | Register a company (onboarding) | Page | Functional |
| P0 | ACC-03 | Company profile and verification | Page | Functional |
| P0 | ACC-04 | Edit company details | Page | Functional |
| P0 | ACC-05 | Verification document upload | Section | Functional |
| P0 | ACC-06 | Submit for verification (terms) | Section | Functional |
| P0 | ACC-07 | Licence renewal | Section | Functional |
| P0 | ACC-19 | VAT registration (company section) | Section | Functional |
| P0 | ACC-09 | Team management | Page | Functional |
| P0 | ACC-10 | Invite team member form | Section | Functional |
| P0 | ACC-13 | Account settings | Page | Functional |
| P0 | ACC-14 | Notification centre | Page | Functional |
| P0 | ACC-15 | Workspace switcher | Page | Functional |
| P0 | MSG-01 | Conversations list | Page | Functional |
| P0 | MSG-02 | Conversation thread | Page | Functional |
| P0 | SYS-01 | Not found / not available | Page | Functional |
| P0 | SYS-02 | Error with retry and reference | Page | Functional |
| P0 | BUY-33 | Monthly spend | Page | Functional |
| P0 | BUY-02 | Requests for quotation list | Page | Functional |
| P0 | BUY-03 | New request for quotation | Page | Functional |
| P0 | BUY-05 | Request for quotation detail (buyer) | Page | Functional |
| P0 | BUY-06 | Edit request draft | Page | Functional |
| P0 | BUY-07 | Publish request dialog | Dialog | Functional |
| P0 | BUY-08 | Cancel request dialog | Dialog | Functional |
| P0 | BUY-09 | Invite suppliers picker | Section | Functional |
| P0 | BUY-10 | Quote comparison | Section | Functional |
| P0 | BUY-11 | Quote detail and version history | Section | Functional |
| P0 | BUY-34 | Negotiation rounds and version changes | Section | Functional |
| P0 | BUY-12 | Accept quote dialog | Dialog | Functional |
| P0 | BUY-13 | Request revision (with optional counteroffer) | Dialog | Functional |
| P0 | BUY-14 | Decline quote dialog | Dialog | Functional |
| P0 | BUY-15 | Counteroffer (fields of the revision request) | Section | Functional |
| P0 | BUY-16 | Cart | Page | Functional |
| P0 | BUY-35 | Delivery or collection choice (checkout section) | Section | Functional |
| P0 | BUY-20 | Delivery addresses | Page | Functional |
| P0 | BUY-21 | Address form | Section | Functional |
| P0 | BUY-23 | Orders list (buyer) | Page | Functional |
| P0 | BUY-24 | Order detail (buyer) | Page | Functional |
| P0 | BUY-25 | Confirm receipt dialog | Dialog | Functional |
| P0 | BUY-27 | Open dispute form (buyer) | Dialog | Functional |
| P0 | BUY-31 | Request order cancellation (buyer) | Dialog | Functional |
| P0 | SHR-01 | Disputes list | Page | Functional |
| P0 | SHR-02 | Dispute detail | Page | Functional |
| P0 | SYS-03 | Sandbox and staging banner | Page | Functional in sandbox only |
| P0 | BUY-17 | Checkout | Page | Functional in sandbox only |
| P0 | BUY-18 | Checkout status and payment | Page | Functional in sandbox only |
| P0 | BUY-19 | Cancel checkout dialog | Dialog | Functional in sandbox only |
| P0 | FIN-01 | Sandbox payment page | Page | Functional in sandbox only |
| P0 | BUY-01 | Buyer dashboard | Page | Planned, not built |
| P0 | PUB-27 | Site footer and legal centre | Page | Proposed, not built |
| P0 | PUB-22 | Terms and conditions | Page | Needs production approval, not built |
| P0 | PUB-23 | Privacy policy | Page | Needs production approval, not built |
| P0 | PUB-24 | Returns, refunds and cancellation policy | Page | Needs production approval, not built |
| P0 | ACC-17 | Billing, invoices and statements | Page | Needs production approval, not built |
| P0 | ACC-18 | Policy acceptance and re-acceptance (clickwrap) | Dialog | Needs production approval, not built |
| P0 | FIN-02 | Live payment provider checkout | External page | Needs production approval, not built |
| P1 | PUB-06 | Search suggestions dropdown | Overlay | Functional |
| P1 | PUB-11 | Saved products and suppliers | Page | Functional |
| P1 | PUB-12 | Product comparison | Page | Functional |
| P1 | AUTH-09 | Session expired / signed out | Page | Functional |
| P1 | ACC-08 | Remove document dialog | Dialog | Functional |
| P1 | ACC-11 | Change role dialog | Dialog | Functional |
| P1 | ACC-12 | Remove access dialog | Dialog | Functional |
| P1 | ACC-16 | Company data and closure (company page section) | Section | Functional |
| P1 | MSG-03 | New message to supplier | Page | Functional |
| P1 | BUY-04 | Request quotation entry (workspace chooser) | Page | Functional |
| P1 | BUY-38 | Free sample delivery (buyer) | Section | Functional |
| P1 | BUY-22 | Remove address dialog | Dialog | Functional |
| P1 | BUY-36 | Delivery method and collection instructions (order section) | Section | Functional |
| P1 | BUY-26 | Rate supplier form | Section | Functional |
| P1 | BUY-32 | Sample request (RFQ request type) | Section | Functional |
| P1 | SHR-03 | Support tickets list | Page | Functional |
| P1 | SHR-04 | New support ticket | Page | Functional |
| P1 | SHR-05 | Support ticket detail | Page | Functional |
| P1 | BUY-37 | Invoice draft (order section) | Section | Functional in sandbox only |
| P1 | MSG-04 | Message attachments | Section | Planned, not built |
| P1 | PUB-08 | Product image viewer (lightbox) | Overlay | Proposed, not built |
| P1 | PUB-16 | About the platform | Page | Proposed, not built |
| P1 | PUB-17 | How it works | Page | Proposed, not built |
| P1 | PUB-18 | Pricing and fees | Page | Proposed, not built |
| P1 | PUB-19 | Frequently asked questions | Page | Proposed, not built |
| P1 | PUB-21 | Contact | Page | Proposed, not built |
| P1 | PUB-25 | Other policy pages (template) | Page | Needs production approval, not built |
| P1 | BUY-28 | Invoices and tax documents (buyer) | Page | Needs production approval, not built |
| P1 | FIN-03 | Bank transfer instructions | Page | Needs production approval, not built |
| P2 | PUB-13 | Recently viewed | Page | Functional |
| P2 | PUB-14 | Marketplace preferences | Page | Functional |
| P2 | PUB-15 | System status | Page | Functional |
| P2 | SHR-06 | Close or reopen ticket dialog | Dialog | Functional |
| P2 | BUY-30 | Reorder | Action | Planned, not built |
| P2 | PUB-20 | Help centre | Page | Proposed, not built |
| P2 | SYS-04 | Trading unavailable / maintenance | Page | Proposed, not built |
| P2 | BUY-29 | Payment history (buyer) | Page | Proposed, not built |


### Manufacturers and suppliers

| Priority | ID | Screen | Type | Readiness |
|---|---|---|---|---|
| P0 | PUB-01 | Marketplace home | Page | Functional |
| P0 | PUB-02 | Category directory | Page | Functional |
| P0 | PUB-03 | Category page | Page | Functional |
| P0 | PUB-04 | Search results | Page | Functional |
| P0 | PUB-05 | Filter panel / mobile filter sheet | Overlay | Functional |
| P0 | PUB-07 | Product detail | Page | Functional |
| P0 | PUB-09 | Supplier directory | Page | Functional |
| P0 | PUB-10 | Supplier storefront (manufacturer profile) | Page | Functional |
| P0 | AUTH-01 | Create account (register) | Page | Functional |
| P0 | AUTH-02 | Check your email | Page | Functional |
| P0 | AUTH-03 | Verify email | Page | Functional |
| P0 | AUTH-04 | Sign in | Page | Functional |
| P0 | AUTH-05 | Forgot password | Page | Functional |
| P0 | AUTH-06 | Reset password | Page | Functional |
| P0 | AUTH-07 | Email verification gate | Page | Functional |
| P0 | AUTH-08 | Accept team invitation | Page | Functional |
| P0 | ACC-01 | Home (workspace hub) | Page | Functional |
| P0 | ACC-02 | Register a company (onboarding) | Page | Functional |
| P0 | ACC-03 | Company profile and verification | Page | Functional |
| P0 | ACC-04 | Edit company details | Page | Functional |
| P0 | ACC-05 | Verification document upload | Section | Functional |
| P0 | ACC-06 | Submit for verification (terms) | Section | Functional |
| P0 | ACC-07 | Licence renewal | Section | Functional |
| P0 | ACC-19 | VAT registration (company section) | Section | Functional |
| P0 | ACC-09 | Team management | Page | Functional |
| P0 | ACC-10 | Invite team member form | Section | Functional |
| P0 | ACC-13 | Account settings | Page | Functional |
| P0 | ACC-14 | Notification centre | Page | Functional |
| P0 | ACC-15 | Workspace switcher | Page | Functional |
| P0 | MSG-01 | Conversations list | Page | Functional |
| P0 | MSG-02 | Conversation thread | Page | Functional |
| P0 | SYS-01 | Not found / not available | Page | Functional |
| P0 | SYS-02 | Error with retry and reference | Page | Functional |
| P0 | SHR-01 | Disputes list | Page | Functional |
| P0 | SHR-02 | Dispute detail | Page | Functional |
| P0 | SEL-01 | Seller overview (dashboard) | Page | Functional |
| P0 | SEL-02 | Storefront editor | Page | Functional |
| P0 | SEL-04 | Delivery terms | Section | Functional |
| P0 | SEL-06 | Product list | Page | Functional |
| P0 | SEL-07 | Add product | Page | Functional |
| P0 | SEL-08 | Product editor (content) | Page | Functional |
| P0 | SEL-09 | Product media manager | Section | Functional |
| P0 | SEL-10 | Variants (SKU) manager | Section | Functional |
| P0 | SEL-11 | Product pricing editor | Section | Functional |
| P0 | SEL-12 | Submit for review dialog | Dialog | Functional |
| P0 | SEL-15 | Inventory | Page | Functional |
| P0 | SEL-16 | Stock adjustment dialog | Dialog | Functional |
| P0 | SEL-20 | Quotation requests inbox | Page | Functional |
| P0 | SEL-21 | Request detail (seller) | Page | Functional |
| P0 | SEL-22 | Quote form | Section | Functional |
| P0 | SEL-23 | Submit quote dialog | Dialog | Functional |
| P0 | SEL-40 | Answer a revision request with counteroffer | Section | Functional |
| P0 | SEL-27 | Orders list (seller) | Page | Functional |
| P0 | SEL-28 | Order detail (seller) | Page | Functional |
| P0 | SEL-29 | Record dispatch dialog | Dialog | Functional |
| P0 | SEL-30 | Report delivery dialog | Dialog | Functional |
| P0 | SEL-36 | Supplier order cancellation | Dialog | Functional |
| P0 | SEL-41 | Accept or decline a buyer cancellation (custom goods) | Dialog | Functional |
| P0 | SYS-03 | Sandbox and staging banner | Page | Functional in sandbox only |
| P0 | SEL-32 | Seller finance | Page | Functional in sandbox only |
| P0 | PUB-27 | Site footer and legal centre | Page | Proposed, not built |
| P0 | PUB-22 | Terms and conditions | Page | Needs production approval, not built |
| P0 | PUB-23 | Privacy policy | Page | Needs production approval, not built |
| P0 | PUB-24 | Returns, refunds and cancellation policy | Page | Needs production approval, not built |
| P0 | ACC-17 | Billing, invoices and statements | Page | Needs production approval, not built |
| P0 | ACC-18 | Policy acceptance and re-acceptance (clickwrap) | Dialog | Needs production approval, not built |
| P0 | SEL-33 | Payout account onboarding | Page | Needs production approval, not built |
| P1 | PUB-06 | Search suggestions dropdown | Overlay | Functional |
| P1 | PUB-11 | Saved products and suppliers | Page | Functional |
| P1 | PUB-12 | Product comparison | Page | Functional |
| P1 | AUTH-09 | Session expired / signed out | Page | Functional |
| P1 | ACC-08 | Remove document dialog | Dialog | Functional |
| P1 | ACC-11 | Change role dialog | Dialog | Functional |
| P1 | ACC-12 | Remove access dialog | Dialog | Functional |
| P1 | ACC-16 | Company data and closure (company page section) | Section | Functional |
| P1 | SHR-03 | Support tickets list | Page | Functional |
| P1 | SHR-04 | New support ticket | Page | Functional |
| P1 | SHR-05 | Support ticket detail | Page | Functional |
| P1 | SEL-03 | Storefront media manager | Section | Functional |
| P1 | SEL-05 | Publish or take storefront offline dialog | Dialog | Functional |
| P1 | SEL-13 | Listing lifecycle dialogs | Dialog | Functional |
| P1 | SEL-14 | Moderation history | Section | Functional |
| P1 | SEL-39 | Sample terms (quote form section) | Section | Functional |
| P1 | SEL-18 | Stock movement history | Drawer | Functional |
| P1 | SEL-19 | Pricing overview | Page | Functional |
| P1 | SEL-24 | Withdraw quote dialog | Dialog | Functional |
| P1 | SEL-25 | Ask the buyer a question | Dialog | Functional |
| P1 | SEL-26 | Quotes list (seller) | Page | Functional |
| P1 | SEL-42 | Free sample delivery (supplier) | Section | Functional |
| P1 | MSG-04 | Message attachments | Section | Planned, not built |
| P1 | PUB-08 | Product image viewer (lightbox) | Overlay | Proposed, not built |
| P1 | PUB-16 | About the platform | Page | Proposed, not built |
| P1 | PUB-17 | How it works | Page | Proposed, not built |
| P1 | PUB-18 | Pricing and fees | Page | Proposed, not built |
| P1 | PUB-19 | Frequently asked questions | Page | Proposed, not built |
| P1 | PUB-21 | Contact | Page | Proposed, not built |
| P1 | PUB-26 | Become a supplier | Page | Proposed, not built |
| P1 | PUB-25 | Other policy pages (template) | Page | Needs production approval, not built |
| P1 | SEL-34 | Statements and commission invoices | Page | Needs production approval, not built |
| P2 | PUB-13 | Recently viewed | Page | Functional |
| P2 | PUB-14 | Marketplace preferences | Page | Functional |
| P2 | PUB-15 | System status | Page | Functional |
| P2 | SHR-06 | Close or reopen ticket dialog | Dialog | Functional |
| P2 | SEL-17 | Low-stock threshold and restock date | Section | Functional |
| P2 | SEL-31 | Open dispute (seller) | Dialog | Functional |
| P2 | SEL-35 | Seller analytics | Page | Planned, not built |
| P2 | SEL-37 | Returns handling | Page | Planned, not built |
| P2 | PUB-20 | Help centre | Page | Proposed, not built |
| P2 | SYS-04 | Trading unavailable / maintenance | Page | Proposed, not built |
| P2 | SEL-38 | Production milestones (made to order) | Section | Proposed, not built |


### Administrators

| Priority | ID | Screen | Type | Readiness |
|---|---|---|---|---|
| P0 | AUTH-10 | Admin sign in | Page | Functional |
| P0 | AUTH-11 | Admin MFA enrolment | Page | Functional |
| P0 | AUTH-12 | Admin recovery codes | Page | Functional |
| P0 | AUTH-13 | Admin MFA verification | Page | Functional |
| P0 | SYS-01 | Not found / not available | Page | Functional |
| P0 | SYS-02 | Error with retry and reference | Page | Functional |
| P0 | ADM-01 | Admin overview and operations | Page | Functional |
| P0 | ADM-02 | Verification queue | Page | Functional |
| P0 | ADM-03 | Verification case detail | Page | Functional |
| P0 | ADM-04 | Verification decision dialog | Dialog | Functional |
| P0 | ADM-05 | Companies | Page | Functional |
| P0 | ADM-06 | Company detail (admin) | Page | Functional |
| P0 | ADM-07 | Suspend or reactivate company dialog | Dialog | Functional |
| P0 | ADM-54 | Confirm VAT status dialog | Dialog | Functional |
| P0 | ADM-10 | Catalogue moderation overview | Page | Functional |
| P0 | ADM-11 | Moderation queue | Page | Functional |
| P0 | ADM-12 | Listing version review (diff) | Page | Functional |
| P0 | ADM-13 | Review decision dialog | Dialog | Functional |
| P0 | ADM-28 | Orders (admin) | Page | Functional |
| P0 | ADM-29 | Order detail (admin) | Page | Functional |
| P0 | ADM-38 | Disputes queue | Page | Functional |
| P0 | ADM-39 | Dispute detail (admin) | Page | Functional |
| P0 | ADM-40 | Dispute action dialogs | Dialog | Functional |
| P0 | SYS-03 | Sandbox and staging banner | Page | Functional in sandbox only |
| P0 | ADM-30 | Finance overview | Page | Functional in sandbox only |
| P0 | ADM-31 | Reconciliation case resolution | Dialog | Functional in sandbox only |
| P0 | ADM-32 | Refunds | Page | Functional in sandbox only |
| P0 | ADM-33 | Request refund form | Section | Functional in sandbox only |
| P0 | ADM-34 | Approve or reject refund dialog | Dialog | Functional in sandbox only |
| P0 | ADM-35 | Payouts | Page | Functional in sandbox only |
| P0 | ADM-61 | Confirm or withdraw a proposed payout | Dialog | Functional in sandbox only |
| P0 | ADM-36 | Request payout dialog | Dialog | Functional in sandbox only |
| P0 | ADM-37 | Approve or reject payout dialog | Dialog | Functional in sandbox only |
| P0 | ADM-56 | Commission policy | Page | Functional in sandbox only |
| P0 | ADM-57 | Settlement holds | Page | Functional in sandbox only |
| P0 | ADM-58 | Release hold dialog | Dialog | Functional in sandbox only |
| P1 | ADM-55 | Support ticket limit exception | Section | Functional |
| P1 | ADM-08 | Users | Page | Functional |
| P1 | ADM-09 | Revoke sessions dialog | Dialog | Functional |
| P1 | ADM-14 | All listings | Page | Functional |
| P1 | ADM-15 | Listing detail (admin) | Page | Functional |
| P1 | ADM-16 | Listing enforcement dialog | Dialog | Functional |
| P1 | ADM-17 | Storefront oversight | Page | Functional |
| P1 | ADM-19 | Hide or restore storefront dialog | Dialog | Functional |
| P1 | ADM-20 | Categories | Page | Functional |
| P1 | ADM-21 | Category editor | Page | Functional |
| P1 | ADM-25 | RFQ oversight | Page | Functional |
| P1 | ADM-26 | RFQ detail (admin) | Page | Functional |
| P1 | ADM-59 | Proof of delivery review (dispute section) | Section | Functional |
| P1 | ADM-42 | Support queue | Page | Functional |
| P1 | ADM-43 | Ticket detail (admin) | Page | Functional |
| P1 | ADM-44 | Reports (scoped CSV exports) | Page | Functional |
| P1 | ADM-45 | Audit log | Page | Functional |
| P1 | ADM-46 | Staff and roles | Page | Functional |
| P1 | ADM-51 | Legal holds and closure (company detail section) | Section | Functional |
| P1 | ADM-62 | UAE public holidays (payout section) | Section | Functional in sandbox only |
| P1 | ADM-60 | Staging mailbox | Page | Functional in sandbox only |
| P1 | ADM-50 | Tax configuration and invoicing | Page | Needs production approval, not built |
| P2 | ADM-22 | Category attribute editor | Dialog | Functional |
| P2 | ADM-23 | Restricted and prohibited terms | Page | Functional |
| P2 | ADM-24 | Featured placements | Page | Functional |
| P2 | ADM-27 | Hide or unhide RFQ dialog | Dialog | Functional |
| P2 | ADM-41 | Supplier reviews moderation | Page | Functional |
| P2 | ADM-53 | Sandbox provider simulator | Action | Functional in sandbox only |
| P2 | ADM-18 | Storefront detail (admin) | Page | Planned, not built |
| P2 | SYS-04 | Trading unavailable / maintenance | Page | Proposed, not built |
| P2 | ADM-47 | Platform settings (not built) | Page | Proposed, not built |
| P2 | ADM-48 | Logistics and delivery settings | Page | Proposed, not built |
| P2 | ADM-49 | System health and webhooks | Page | Proposed, not built |
| P2 | ADM-52 | Executive analytics | Page | Proposed, not built |
