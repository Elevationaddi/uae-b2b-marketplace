# 7. Buyer dashboard and buyer experience

Buyer workspace routes live under `/{locale}/app/buyer/[workspaceId]/…`. Navigation today: global app header (Home, Company, Team, RFQs, Messages, Notifications, Marketplace, Settings) plus the buyer sub-nav from `apps/web/src/components/buyer-shell.tsx`: **Cart** (purchase roles only), **Orders**, **Spend**, **Disputes**, **Support**, **RFQs**, **New request** (purchase roles only), **Addresses**, **Messages**, **Marketplace**, **Company settings**. There is **no buyer dashboard page yet** (gap G-01); buyers land on the Home hub (ACC-01). The founder approved a buyer dashboard with operational counts and monthly spending in AED (FD-21, answer B). The monthly spend part is **built as its own page** (BUY-33, `/spend`, PR #26); the dashboard with counts (BUY-01) is still Planned P0.

Recommended buyer navigation (design target): Dashboard · Marketplace · Requests (RFQs) · Orders · Cart · Messages · More (Disputes, Support, Addresses, Payments, Invoices, Company, Team, Settings). On mobile: bottom tabs Dashboard, Marketplace, Requests, Orders, More.

## 7.1 Dashboard overview (BUY-01, planned: FD-21, not built)
| Block | Data (source) | Indicator | Action |
|---|---|---|---|
| Verification banner | Company status, licence expiry (`/companies/{id}`) | Status badge; "Licence expires on …" warning 30 days before | Open company profile |
| Payments due | Checkouts PENDING_PAYMENT with pay-by (needs list endpoint or orders AWAITING_PAYMENT) | Count + earliest deadline countdown (Dubai) | Pay now |
| Quotes to review | RFQs OPEN with new quotes (`GET …/rfqs`, quote counts) | Count | Open RFQ |
| Deliveries to confirm | Orders DISPATCHED/DELIVERED (`GET …/orders?state=`) | Count; dispute window end date per order | Confirm receipt (records delivery only, FD-02) |
| Cancellation requests | Orders with an open buyer cancellation request (built, BUY-31) | Count, "Waiting for the supplier's decision" or "awaiting finance approval" | Open order |
| Revisions answered | Quotes where the supplier answered your last revision round with a new version (built, BUY-34) | Count | Review version |
| Open disputes | `GET …/disputes` (state ≠ CLOSED) | Count, "Awaiting evidence" flag | Open dispute |
| Support waiting for you | `GET /workspaces/{ws}/support` WAITING_CUSTOMER | Count | Reply |
| Recent orders | Last 5 orders | State badges | View all |
| Monthly spend (BUY-33) | Existing `GET …/spend` (built) | Net spend in AED for the current Dubai month and the last 12 months | Open the Spend page |
Empty first-use state: "Welcome. Start by searching the marketplace or posting a request for quotation." with two CTAs. VIEWER sees the same blocks without purchase CTAs.

## 7.1a Monthly spend (BUY-33, implemented: FD-21, P8-23)
Page `/{locale}/app/buyer/[workspaceId]/spend`, buyer navigation "Spend", visible to every buyer member who can read orders.
| Element | Content (as built) |
|---|---|
| Title and intro | "Monthly spend"; "What your company paid through the marketplace each month, in AED including VAT and delivery. Months follow UAE time." |
| Table | Caption "Spend per month for the last 12 months"; columns Month, Paid orders, Paid, Refunded, Net spend; months without spend show AED 0.00 |
| Total | "Last 12 months, net:" |
| Note | "An order counts in the month its payment was confirmed. Refunds are shown against that month once the provider confirms them." |
| Empty | "No paid orders in the last 12 months." |
There is no chart, period selector, supplier or category filter, top-supplier list or export in the build. These are not to be designed as current features; they may be proposed later. No budget or forecast features are implied.

## 7.2 Marketplace browsing, manufacturer discovery and product discovery
Uses the public marketplace (PUB-01…PUB-10) inside the signed-in header; buyers see prices, save, compare and trade actions. See section 10.

## 7.3 Saved products and manufacturers (PUB-11)
Two tabs (Products, Suppliers); cards with remove; unavailable items show "This listing is no longer available." Saved lists are per **user**, not per workspace.

## 7.4 Requests for quotation (BUY-02…BUY-09)
List with state tabs (All, Draft, Open, Awarded, Cancelled, Expired); columns reference, title, category, quantity, deadline, quotes, state. Create, edit draft, publish, cancel, invite suppliers. Full detail in section 11.

## 7.5 Quotation comparison (BUY-10…BUY-15)
Comparison table with lowest-total marker, details, versions, accept / revision / decline. Counteroffers (FD-10 C, P8-20, built): every "Request revision" (BUY-13) is a negotiation round and may carry an optional counteroffer: proposed unit price (AED), quantity and delivery date, plus the note (BUY-15). At most three rounds per supplier quote, one open at a time. The "Negotiation" panel shows "{used} of {max} negotiation rounds used" and "Changes in version {n}" (Item, Before, Now) (BUY-34). Only the latest version can be accepted; after round 3 the buyer can only accept or decline. Quote validity defaults to 7 days, allowed 1–90 (FD-12).

## 7.5a Sample requests (BUY-32, implemented: FD-13, P8-21)
On the new RFQ form the buyer chooses "Request type": "Quotation" or "Sample request". Everything else is a normal RFQ (matching or invited suppliers, deadline, messages, revision rounds). Suppliers answer with sample terms: "Free sample", "Paid sample" or "Sample not available" (SEL-39). Lists and details show a "Sample" badge. Accepting a paid sample, or a free one with a delivery charge, creates the order and checkout as for any quote; a free sample with nothing to pay creates no order ("This free sample was accepted. There is nothing to pay, so no order was created. Agree the shipping details in messages."), and the buyer follows its delivery and confirms arrival in the "Free sample delivery" card (BUY-38, PR #28). There is **no** "Request a sample" button on product or storefront pages.

## 7.6 Active orders and previous orders (BUY-23)
Single list with state filter today. Recommended split: **Active** (AWAITING_PAYMENT, CONFIRMED, PROCESSING, DISPATCHED, DELIVERED) and **Past** (COMPLETED, CANCELLED) tabs. Columns: order number, supplier, source (Catalogue order / From quotation), created (Dubai), total (AED), state. Search by order number (recommended, G-33).

## 7.7 Order tracking (BUY-24)
Status header with next-step sentence per state (section 12), recommended **stepper** (Paid → Processing → Dispatched → Delivered → Completed), fulfilment card (carrier, tracking reference, expected delivery, delivery note, proof download), "Delivery verified {date} (proof of delivery | buyer confirmed receipt)", "Dispute window: open until {date}", "Delivery method" (Supplier delivery / Buyer collection (free) / Delivery as agreed in the quote) and, for collection, "Collection in {emirate}" with instructions after payment (BUY-36), optional proof of dispatch, "Request cancellation" before dispatch with its state line (BUY-31), invoice draft with credit-note drafts (BUY-37), timeline.

## 7.7a Delivery or collection at checkout (BUY-35, implemented: FD-08, P8-18)
Per supplier group: "How do you want to receive this order?" with "Supplier delivery" (that supplier's fee per order and typical days for the address emirate) or "Collect it myself in {emirate} (free)" where offered, and the note "Collection address and instructions are shown on the order once payment is confirmed." The cart shows "Delivers to:", "delivery from" and "Free collection in {emirate}". An emirate without a rate cannot choose delivery. Quote orders use the delivery agreed in the quote.

## 7.7b Buyer cancellation requests (BUY-31, implemented: FD-09, P8-19)
After payment and before dispatch the buyer can ask once to cancel, with a reason ("Request cancellation" → "Ask to cancel order {number}?"). Ready-stock (catalogue) orders go straight to a full refund that finance reviews. Custom goods (quote orders) go to the supplier first, who accepts (full refund requested for finance approval) or declines with a reason (SEL-41). There is no partial deduction and nothing is refunded automatically. The order shows the state line ("…Waiting for the supplier's decision.", "…A full refund is awaiting finance approval.", "The cancellation requested on {date} was declined." or "Cancelled at the buyer's request and refunded in full.").

## 7.8 Payments (BUY-18; history BUY-29 recommended)
Checkout page shows payment attempts (Created, With provider, Captured, Failed, Cancelled) and pay-by deadline. A consolidated payment history is recommended. All payments stay in sandbox mode (founder, 29 Nov 2026); no payment provider account is needed for staging.

## 7.9 Invoices (BUY-28 blocked; drafts BUY-37 implemented)
Each paid order has a non-binding invoice draft ("Draft for review only. This is not a tax invoice…", PR #14) with "Credit note drafts" for completed refunds (PR #27, VAT pro rata, provisional). The binding invoice list (invoice number, supplier, supplier TRN, order, issue date, amount, VAT, PDF) stays blocked until the tax adviser approves (FD-06: disclosed-intermediary model).

## 7.10 Disputes (SHR-01, SHR-02, BUY-27)
List and detail with messages and evidence; open from order detail within the window.

## 7.11 Refunds
No separate buyer refund screen. Refunds appear on the order ("Refunded so far") and in the dispute ("Refunds" with state). Buyers cannot request a refund directly; it comes from a dispute resolution, a supplier cancellation, an accepted buyer cancellation request (BUY-31) or finance. Every refund needs a requester and a different approver (FD-01).

## 7.12 Messaging (MSG-01…MSG-03)
Conversations with suppliers, unread badge in header, started from storefront or RFQ. OWNER and PROCUREMENT only.

## 7.13 Notifications (ACC-14)
Notification centre with unread filter and "Mark all as read"; header badge refreshes every 60 seconds. Events in section 14. Channels are in-app and email only (FD-20).

## 7.14 Customer support (SHR-03…SHR-06)
Tickets with topics; linked order or RFQ.

## 7.15 Company profile (ACC-03, ACC-04)
Status, details, documents, verification history, renewal.

## 7.16 Account settings (ACC-13)
Profile, language, password, notification preferences, sessions.

## 7.17 Indicators and tables used across the buyer experience
- Status badges for RFQ, quote, checkout, payment, order, dispute, support states (section 16) with icon + text.
- Deadline indicators always in Dubai time with "(Dubai time)" suffix where a time is entered.
- Money in AED with two decimals, from server fils values (never computed in the browser).
- Tables collapse to cards below 720px (section 19).
