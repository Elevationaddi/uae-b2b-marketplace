# 23. Low-fidelity wireframe specifications

Functional structure only; no final styling. Widths: desktop 1440, mobile 360. `[Button]` primary, `(Button)` secondary, `{badge}`, `▢` image, `☐` checkbox, `◉` radio, `▾` select. Arabic layouts mirror horizontally (section 20). Logo is always the text placeholder **Manufacturers Marketplace**.

## W-01 Marketplace home (PUB-01)
```
DESKTOP
┌──────────────────────────────────────────────────────────────────────────────┐
│ Manufacturers Marketplace   [ Search products, suppliers, categories    🔍 ]  │
│                                              (Sign in) [Create account] العربية│
├──────────────────────────────────────────────────────────────────────────────┤
│ Categories  Suppliers  Saved  Compare  Recently viewed                        │
├──────────────────────────────────────────────────────────────────────────────┤
│ {Sandbox banner – development only}                                           │
│ HERO  H1 Source from verified UAE suppliers                                   │
│       1,240 products from 86 verified suppliers   [Search]  (Request a quote) │
│ ── Featured categories ───────────────────────────────────── View all ›       │
│ ▢ Packaging  ▢ Food & bev.  ▢ Building  ▢ Textiles  ▢ Chemicals  ▢ …          │
│ chips: All categories (count) …                                               │
│ ── Featured products ─────────────────────────────────────── View all ›       │
│ [card][card][card][card][card]                                                │
│ ── Verified manufacturers ────────────────────────────────── View all ›       │
│ [supplier card][supplier card][supplier card]                                 │
│ ── New arrivals ── [card][card][card][card]                                   │
│ ── How it works (rec.) ── 1 Verify  2 Source/RFQ  3 Pay & receive             │
│ ── Become a supplier (rec.) ── [Start selling]                                │
├──────────────────────────────────────────────────────────────────────────────┤
│ FOOTER (rec.) Marketplace | Company | Support | Legal | language | ©          │
└──────────────────────────────────────────────────────────────────────────────┘
MOBILE: header (logo, account icon) → full-width search → chip nav (scroll) →
hero (stacked) → category tiles 2-up → horizontal card rows → footer accordions.
```

## W-02 Search results (PUB-04/PUB-05)
```
┌ header + search ─────────────────────────────────────────────────────────────┐
│ Breadcrumb: Marketplace › Search "steel shelving"                             │
├───────────────┬──────────────────────────────────────────────────────────────┤
│ FILTERS       │ 312 results   Sort ▾ Relevance   [▦ Grid][≣ List]            │
│ Category ▾    │ Active: (Dubai ×) (Ready stock ×)            Clear all        │
│ Product type  │ ┌card┐┌card┐┌card┐┌card┐                                      │
│ ◉ Any ◯ Ready │ │ ▢  ││ ▢  ││ ▢  ││ ▢  │  title · supplier ✓ · AED from …     │
│ Supplier type │ └────┘└────┘└────┘└────┘  MOQ · lead time · {Ready stock}     │
│ ☐ Manufacturer│ …                                                             │
│ Emirate ☐ …   │                [Show more results]                            │
│ Price (AED)   │                                                               │
│ MOQ up to     │ Guest note: "Price filters are available after signing in…"   │
│ Lead time ≤   │                                                               │
│ ☐ In stock    │                                                               │
│ ☐ Custom mfg  │                                                               │
│ Attributes…   │                                                               │
└───────────────┴──────────────────────────────────────────────────────────────┘
MOBILE: results bar with (Filters 2) (Sort) buttons → sheet with groups and
sticky [Show 312 results] (Clear all); cards 2-up grid or 1-up list.
```

## W-03 Product detail (PUB-07)
```
│ Breadcrumb Marketplace › Packaging › Corrugated boxes                         │
├─────────────────────────────────┬────────────────────────────────────────────┤
│ ▢ main image                    │ H1 Double-wall carton 40×30×30              │
│ ▢▢▢▢ thumbnails  (video link ↗) │ Supplier name ✓ Verified · Dubai            │
│                                 │ {Ready stock} {In stock}                    │
│                                 │ Price tiers: 100–499 AED 4.20 | 500+ 3.90   │
│                                 │ Variant ▾   Quantity [-][ 100 ][+]          │
│                                 │ "Minimum 100, in steps of 50"               │
│                                 │ Estimate: AED 420.00 excl. VAT              │
│                                 │ [Add to cart]  (Request quotation)          │
│                                 │ (♡ Save) (⇄ Compare)                        │
│                                 │ disabled reason text when not allowed       │
├─────────────────────────────────┴────────────────────────────────────────────┤
│ Key facts: MOQ · Lead time · Dispatch · Origin · Materials · Dimensions      │
│ Description │ Attributes │ Specifications │ Certifications (declared)        │
│ Supplier card [Visit storefront] (Message)                                   │
│ Related products [card][card][card][card]                                    │
MOBILE: swipe gallery → title/supplier → price tiers → accordions →
sticky bottom bar: AED estimate + [Add to cart] / (Quote).
```

## W-04 Supplier storefront (PUB-10)
```
│ ▢ cover image (16:5)                                                          │
│ ▢logo  Company name ✓ Verified since Mar 2026 · Manufacturer · Sharjah        │
│        Established 2008   ★ 4.6 (23)    [Request quotation] (Message) (♡)     │
│ Tabs: About | Capabilities | Factory & warehouse | Products | Reviews         │
│ About text · Specialisation · Production capacity · Certifications (declared) │
│ Capability tags: Custom manufacturing · Private label · Samples              │
│ Products: embedded search results scoped to storefront                       │
│ Reviews: "Verified buyer" ★★★★☆ comment · date                                │
│ Note: contact details, documents and bank information are never public       │
```

## W-05 Buyer dashboard (BUY-01, planned: FD-21, not built)
```
┌ app header: logo | workspace ▾ | Marketplace | Messages(2) | 🔔(5) | Account ┐
├ sidebar ──────┬──────────────────────────────────────────────────────────────┤
│ Dashboard     │ H1 Dashboard                              [New request]      │
│ Marketplace   │ {Verified} Licence expires 12 Jan 2027                        │
│ Requests      │ ┌Payments due┐┌Quotes to review┐┌Deliveries┐┌Disputes┐        │
│ Orders        │ │ 2 · 3h left││ 5              ││ 1        ││ 0      │        │
│ Cart          │ └────────────┘└────────────────┘└──────────┘└────────┘        │
│ Disputes      │ Tasks (by deadline, Dubai time)          │ Recent orders      │
│ Support       │ • Pay ORD-1042 by 14:00                  │ ORD-1042 {Awaiting}│
│ Addresses     │ • Compare 3 quotes on RFQ-221            │ ORD-1038 {Dispatch}│
│ Company/Team  │ • Confirm receipt ORD-1031               │ View all ›         │
│               │ ── Monthly spend ── AED 84,200.00 net this month            │
│               │ Last 12 months, net: AED 612,400.00   (Open Spend ›)       │
│               │                                                              │
└───────────────┴──────────────────────────────────────────────────────────────┘
MOBILE: tiles 2-up, task list, bottom tabs Dashboard | Marketplace | Requests |
Orders | More.
```

## W-06 New request for quotation (BUY-03)
```
│ H1 New request for quotation                                                  │
│ Intro: stays a draft until you publish                                        │
│ ┌ What you need ───────────────────────────────┐ ┌ Attachments ─────────────┐ │
│ │ Title*  [__________________________]          │ │ PDF, PNG, JPEG ≤10 MB    │ │
│ │ Category* ▾   Quantity* [____] Unit* ▾        │ │ (Add attachment)         │ │
│ │ Specifications* [textarea …         ] 0/5000  │ │ file.pdf {Scanning}      │ │
│ ├ Delivery ────────────────────────────────────┤ └──────────────────────────┘ │
│ │ Delivery emirate* ▾   Needed by [date]        │                             │
│ ├ Quotes ──────────────────────────────────────┤                             │
│ │ Quote deadline (Dubai time)* [date][time]     │                             │
│ │ Who can quote* ◉ Matching suppliers ◯ Invited │                             │
│ │ (Invite suppliers) chips: Supplier A ×        │                             │
│ │ Budget (AED) [____] optional                  │                             │
│ └──────────────────────────────────────────────┘                             │
│ sticky bar: (Cancel)                                   [Save draft]           │
```

## W-07 RFQ detail with quote comparison (BUY-05/BUY-10)
```
│ RFQ-221  Steel shelving units   {Open}  Deadline 30 Nov, 17:00 (Dubai)        │
│ [Accept…] (Cancel request)                                                    │
│ Summary: Category · 500 pieces · Dubai · Needed by · Budget · Matching        │
│ Specifications ▸   Attachments ▸   Invited suppliers ▸                        │
│ ── Quotes (current version) ──────────────────────────────────────────────── │
│            │ Supplier A      │ Supplier B ★Lowest total │ Supplier C          │
│ State      │ {Submitted} v2  │ {Submitted} v1           │ {Revision requested}│
│ Unit price │ AED 120.00      │ AED 112.00               │ AED 118.00          │
│ Shipping   │ …               │ …                        │ …                   │
│ Tax        │ …               │ …                        │ …                   │
│ Total      │ AED 63,000.00   │ AED 59,640.00            │ …                   │
│ Lead time  │ 21 days         │ 30 days                  │ 25 days             │
│ Valid until│ 7 Dec           │ 5 Dec                    │ 9 Dec               │
│            │[Accept](Revise)(Decline)(Details) per column                     │
│ ── History timeline (Buyer / Supplier / System / Platform) ──                 │
MOBILE: one card per supplier, swipe; key figures pinned; actions in card.
```

## W-08 Cart and checkout (BUY-16/BUY-17)
```
CART                                         │ CHECKOUT
Supplier A · Delivery AED 50 / order · ~3 d  │ Deliver to: ◉ Main warehouse, Dubai
 ▢ Item  variant  AED 4.20 [-][100][+] 420   │            ◯ Site office, Sharjah
   "Minimum 100, in steps of 50"  (Remove)   │            (Add an address)
 ⚠ Only 80 available                          │ Supplier A: Items 420 · Delivery 50
Supplier B …                                 │            · Tax … · Total …
Summary: Items AED …                         │ Supplier B: …
"Delivery and tax are calculated at checkout"│ Total AED …  "Creates 2 orders, one payment"
[Continue to checkout]                       │ "Stock is held for 15 minutes"
                                             │ PO reference [____]
                                             │ ☐ I confirm … terms of purchase
                                             │ [Place order and pay]  {Sandbox}
```

## W-09 Order detail (BUY-24 buyer / SEL-28 seller)
```
│ Order ORD-1042  {Dispatched}   Supplier A    From quotation                   │
│ Next step: "The supplier has dispatched this order. Confirm receipt once …"   │
│ Stepper (rec.): Paid ● Processing ● Dispatched ● Delivered ○ Completed ○      │
│ [Confirm receipt]  (Open a dispute) (Message supplier) (Support)              │
│ Lines table: item · qty · unit price · line total                             │
│ Totals: items · delivery · tax · total  [seller adds: commission · payable]   │
│ Fulfilment: carrier · tracking · expected · delivered · proof ⬇               │
│ Address snapshot │ Refunded so far │ Settlement {Not yet eligible} (seller)   │
│ Review (after completion) ★★★★★ [Submit review]                              │
│ Timeline                                                                      │
```

## W-10 Seller overview (SEL-01)
```
│ H1 Seller dashboard                                         [Add product]     │
│ ✓ Your company can list products.  /  ⚠ Listing is paused: {reason}           │
│ Storefront: {Live} (Open storefront)                                          │
│ KPI tiles: Live · Pending review · Drafts · Rejected · Suspended · Low · Out  │
│ (rec.) Requests to quote · Orders to dispatch · Awaiting receipt · Disputes   │
│ Recent moderation decisions: product · {Approved} · date · reason             │
```

## W-11 Seller quote form (SEL-21/SEL-22)
```
│ RFQ-221 Steel shelving · Buyer Co · 500 pcs · Dubai · Deadline …             │
│ Request specs ▸ Attachments ▸                    (Ask the buyer a question)  │
│ ┌ Your quote {Draft} ───────────────────────────────────────────────────────┐ │
│ │ Quantity* [500]  Unit price (AED, before tax)* [____]                     │ │
│ │ Shipping (AED, before tax) [____]  Tax treatment* ▾ Standard              │ │
│ │ Lead time (days)* [__]  Delivery date [date]  Valid until (Dubai)* [ ]   │ │
│ │ What is offered* [textarea]                                               │ │
│ │ Differences from the request [textarea]   Terms [textarea]                │ │
│ │ Attachments (Add)                                                         │ │
│ │ "Subtotal plus shipping: AED 60,000.00 before tax."                       │ │
│ │ (Save draft)                                   [Submit quote]             │ │
│ └───────────────────────────────────────────────────────────────────────────┘ │
```

## W-12 Admin verification case (ADM-03/ADM-04)
```
┌ admin header: Manufacturers Marketplace · Admin | roles | Sign out ──────────┐
├ nav ─────────┬──────────────────────────────────────────┬────────────────────┤
│ Overview     │ Company legal name   {Under review}       │ DECISION           │
│ Verification │ Kind: Initial · Submitted 26 Nov 10:12    │ ◉ Approve          │
│ Companies    │ Licence no · Issuer · Expiry · Activity   │ ◯ Request info     │
│ Users        │ TRN · Address · Representative            │ ◯ Reject           │
│ Catalogue    │ Documents: Trade licence {Clean} ⬇        │ Reason [textarea]  │
│ RFQs         │            Authorised rep. {Clean} ⬇      │ [Record decision]  │
│ Orders …     │ History timeline                          │ Audit note         │
└──────────────┴──────────────────────────────────────────┴────────────────────┘
```

## W-13 Admin refunds with dual control (ADM-32…ADM-34)
```
│ H1 Refunds  {Sandbox}                                [Request a refund]       │
│ Intro: A second finance user approves each request…                           │
│ Table: Refund · Order · Amount · Commission share · State · Requested by ·    │
│        Decided by · Actions                                                   │
│ RF-12 · ORD-1031 · AED 125.50 · AED 12.55 · {Awaiting approval} · A · — ·     │
│        [Approve] (Reject)   ← hidden for requester: "You requested this…"     │
│ RF-11 · … {Sent to provider} (Simulate success)(Simulate failure) [sandbox]  │
```

## W-14 Messages (MSG-01/MSG-02)
```
DESKTOP two-pane                         │ MOBILE
┌ Conversations ───┬ Supplier A ───────┐ │ List screen → tap → thread screen
│ Supplier A  (2)  │ msg (them) 10:02  │ │ composer pinned above keyboard
│ Supplier B       │      msg (you) ✓  │ │
│ …                │ [Type a message ] │ │
│                  │           [Send]  │ │
└──────────────────┴───────────────────┘ │
```

## W-15 Monthly spend (BUY-33, implemented: /spend)
```
DESKTOP (own page; buyer navigation "Spend")
┌ H1 Monthly spend ─────────────────────────────────────────────────────────────┐
│ What your company paid through the marketplace each month, in AED including  │
│ VAT and delivery. Months follow UAE time.                                    │
│ ┌ Spend per month for the last 12 months ─────────────────────────────────┐  │
│ │ Month      │ Paid orders │ Paid           │ Refunded     │ Net spend      │  │
│ │ Nov 2026   │ 12          │ AED 85,100.00  │ AED 900.00   │ AED 84,200.00  │  │
│ │ Oct 2026   │ 0           │ AED 0.00       │ AED 0.00     │ AED 0.00       │  │
│ │ …12 rows                                                                │  │
│ └─────────────────────────────────────────────────────────────────────────┘  │
│ Last 12 months, net: AED 612,400.00                                          │
│ ⓘ An order counts in the month its payment was confirmed. Refunds are shown  │
│   against that month once the provider confirms them.                        │
└──────────────────────────────────────────────────────────────────────────────┘
MOBILE: total first, then one card per month (four label/value rows).
RTL: table mirrors (Month on the right); AED in ar-AE inside isolates.
EMPTY: "No paid orders in the last 12 months."
NOT BUILT: chart, period selector, filters, top suppliers, export.
```

## W-16 Revision request with counteroffer (BUY-13/BUY-15) and negotiation panel (BUY-34), implemented
```
DESKTOP dialog (≈560px)
┌ Request revision ───────────────────────────────────────────────────── ✕ ┐
│ Supplier A will be asked to revise the quote. The current version stays  │
│ valid.                                                                   │
│ Negotiation rounds left with this supplier: 2                            │
│ Reason / note to supplier [ We need 6,000 units by 15 Jan            ]   │
│ ┌ Counteroffer (optional) ─────────────────────────────────────────────┐ │
│ │ Proposed unit price (AED) [ 11.80 ]  Quantity [ 6000 ]               │ │
│ │ Delivery date [ 15 Jan 2027 ▾]                                       │ │
│ └──────────────────────────────────────────────────────────────────────┘ │
│                                        (Cancel)  [Request revision]      │
└──────────────────────────────────────────────────────────────────────────┘
NEGOTIATION PANEL (BUY-05 per supplier; same panel for the supplier on SEL-21)
│ Negotiation · 2 of 3 negotiation rounds used                              │
│ Round 1 on version 1 · 11.50 · note …           {Answered with a new version}│
│ Round 2 on version 2 · 11.80 × 6,000 · 15 Jan    {Waiting for the supplier}  │
│ Changes in version 2   Item        Before        Now                        │
│                        Unit price  AED 12.90     AED 12.60                   │
│                        Delivery    28 Jan 2027   22 Jan 2027                 │
│ [Accept] on the latest version only · (Request revision) · (Decline)        │
MOBILE: bottom sheet; comparison table becomes label / before / now rows.
LIMIT: "All negotiation rounds are used. You can accept or decline the latest version."
SUPPLIER: "The buyer asked for a revision. Submit a revised quote." [Submit revision] (no decline action)
```

## W-17 Sample request as an RFQ type (BUY-32 on BUY-03; supplier terms SEL-39), implemented
```
NEW RFQ (BUY-03), top of form
┌ Request type ────────────────────────────────────────────────────────────┐
│ ◯ Quotation        Suppliers quote prices for the quantity you need      │
│ ◉ Sample request   Suppliers say whether they send a sample free, for a  │
│                    price, or not at all                                  │
└──────────────────────────────────────────────────────────────────────────┘
…rest of the normal RFQ form (title, category, quantity, specs, emirate, deadline, who can quote, files)
LISTS: RFQ-231 {Sample}  ·  SUPPLIER QUOTE FORM (SEL-22) adds:
┌ Sample terms ────────────────────────────────────────────────────────────┐
│ ◉ Free sample  ◯ Paid sample  ◯ Sample not available                     │
│ A free sample has no unit price. If no sample is available, all amounts  │
│ stay at zero.                                                            │
└──────────────────────────────────────────────────────────────────────────┘
FREE + NOTHING TO PAY, after Accept: "This free sample was accepted. There is nothing to
pay, so no order was created…" and the card below (SEL-42 supplier / BUY-38 buyer):
┌ Free sample delivery ────────────────────────────────────────────────────┐
│ A free sample has no order or payment. Each step is recorded on the      │
│ timeline and in the audit log.          Status {Waiting for the supplier}│
│ SUPPLIER: How the sample reaches the buyer ◉ Delivery by the supplier or │
│ a courier ◯ Buyer collects it · Carrier* [ Courier name ] Tracking [ TRK-001 ]   │
│ [Mark as dispatched]  (Cancel the sample → Reason* 5–500 [Cancel the sample] (Back))│
│ BUYER after dispatch: Carrier · Tracking · Sent or made ready 29 Nov     │
│ [Confirm the sample arrived]                                             │
└──────────────────────────────────────────────────────────────────────────┘
NO "Request a sample" button on product or storefront pages.
```

## W-18 Delivery or collection at checkout (BUY-35) and supplier settings (SEL-04), implemented
```
┌ Checkout ─────────────────────────────────────────┬ Order summary (sticky) ────┐
│ Delivery address ▾ [Warehouse JAFZA, Dubai]        │ Supplier A   AED 12,000.00 │
│ ── Supplier A (3 items) ──                         │ Delivery     AED    150.00 │
│ How do you want to receive this order?             │ VAT (standard, supplier    │
│ ◉ Supplier delivery · AED 150.00 · 2–4 days        │   VAT registered) AED …    │
│ ◯ Collect it myself in Sharjah (free)              │ Supplier B   …             │
│   Collection address and instructions are shown on │ Total        AED …         │
│   the order once payment is confirmed.             │ [Place order and pay]      │
│ Returns: supplier policy text                      │ Stock held 15 min          │
│ ── Supplier B (1 item) ── only methods offered     │                            │
└────────────────────────────────────────────────────┴────────────────────────────┘
SUPPLIER STOREFRONT (SEL-04)
│ Set a fee for each emirate you deliver to. Buyers in an emirate you do not tick │
│ cannot choose delivery.                                                         │
│ Emirate        │ Deliver here │ Fee per order (AED) │ Typical days               │
│ Dubai          │ ☑            │ [ 150.00 ]          │ [ 2–4 ]                    │
│ Buyer collection: ☑ Offer free collection · Collection emirate ▾ [Sharjah]      │
│ Ready for collection in (days) [2] · Instructions (English)* · (Arabic)         │
ORDER (BUY-36): Delivery method · Buyer collection (free) · Collection in Sharjah · instructions
SUPPLIER ORDER (SEL-29): "Hand over for collection" · optional Proof of dispatch (waybill)
```

## W-19 Buyer cancellation (BUY-31) and supplier decision for custom goods (SEL-41), implemented
```
BUYER dialog                                     │ SUPPLIER dialogs (custom goods only)
┌ Ask to cancel order ORD-1042? ────────── ✕ ┐   │ ┌ Accept the buyer's cancellation of ORD-1042? ┐
│ You can ask to cancel before the order is  │   │ │ A full refund is requested for finance        │
│ dispatched. Ready-stock orders go to a full│   │ │ approval. You cannot process or dispatch the  │
│ refund that finance reviews. Custom or     │   │ │ order while it is pending.                    │
│ made-to-order goods are reviewed by the    │   │ │ Note for the buyer [                     ]    │
│ supplier first…                            │   │ │            (Cancel) [Accept cancellation]     │
│ Reason* [                              ]   │   │ └───────────────────────────────────────────────┘
│           (Cancel) [Request cancellation]  │   │ ┌ Decline the buyer's cancellation of ORD-1042? ┐
└────────────────────────────────────────────┘   │ │ The order stays active and you can continue   │
                                                 │ │ fulfilment. Reason for the buyer* [        ]  │
                                                 │ │            (Cancel) [Decline cancellation]    │
                                                 │ └───────────────────────────────────────────────┘
AFTER (order state line): "The buyer asked to cancel on {date}: {reason}. Waiting for the supplier's
decision." → "…A full refund is awaiting finance approval." → "Cancelled at the buyer's request and
refunded in full." or "The cancellation requested on {date} was declined."  No partial deduction.
```

## W-20 Commission policy and settlement holds (ADM-56, ADM-57), implemented
```
┌ Commission ──────────────────────────────────┐ ┌ Settlement holds ───────────────────────────┐
│ Current: 10% · Policy version 3              │ │ Place a hold: Order [ORD-…] Type ▾ Reason [ ] │
│ New rate (%) [ 9.5 ] Reason [            ]   │ │ Types: Compliance, Fraud, Reconciliation,     │
│ Effective from [ 05 Jan 2027 ▾]              │ │ Payment investigation, Suspicious proof of    │
│ Suppliers get at least 30 days' notice.      │ │ delivery                     [Place a hold]   │
│ Earliest: 29 Dec 2026 (Dubai).               │ │ (Active) (Released)                            │
│ Authenticator code [ ______ ] [Save new rate]│ │ Order   Type        Reason   Placed by  (Release)│
│ History: v4 9.5% {Scheduled} · v3 10% …      │ │ ORD-9   Compliance  …        A. Admin   (Release)│
└──────────────────────────────────────────────┘ └────────────────────────────────────────────────┘
Only FINANCE_APPROVER can save; supplier owners and finance users get an in-app notice.
```

## W-21 Payouts: weekly proposals and UAE holidays (ADM-35, ADM-61, ADM-62), implemented
```
┌ Payouts ───────────────────────────────────────────────────────────────────────┐
│ {Sandbox} Schedule: 8 payouts proposed on Mon 30 Nov 2026 · Next week's run: Mon 7 Dec │
│ Number  Supplier    Amount         Source            State                       │
│ PO-311  Supplier A  AED 41,200.00  Weekly schedule   {Proposed by the schedule}  │
│                                                       (Confirm) (Withdraw)       │
│ PO-305  Supplier B  AED 9,800.00   Manual            {Awaiting approval} [Approve]│
│ ── UAE public holidays ──                                                        │
│ A payout run due on a weekend or a recorded holiday moves to the next working day.│
│ Date [02 Dec 2026 ▾]  Holiday name [ National Day ]  [Add holiday]                │
│ 02 Dec 2026  National Day  (Remove)                                              │
└──────────────────────────────────────────────────────────────────────────────────┘
CONFIRM: "Confirming makes you the requester. A different finance approver must still approve it…"
WITHDRAW: reason required.  EMPTY HOLIDAYS: "No holidays recorded."
```

## W-22 Company data and closure (ACC-16) and legal holds (ADM-51), implemented
```
COMPANY PAGE (owner)                              │ ADMIN COMPANY DETAIL (compliance)
┌ Company data and closure ──────────────────┐    │ ┌ Legal holds and closure ─────────────────────┐
│ Download your company data                 │    │ │ Legal holds   Reason      By     {Active}     │
│ A JSON file with your company profile, …   │    │ │ Tax audit 2026 …          A. Adm (Release)    │
│ [Prepare data file]                        │    │ │ Reason* [            ] [Place another legal hold]│
│ 29 Nov 10:02 · until 30 Nov 10:02 (Download)│   │ │ Closure request: "We are merging…" 28 Nov     │
│ Close the company                          │    │ │ Closure cannot be approved now:               │
│ Closing stops all trading for good…        │    │ │ • Active legal hold • Open disputes           │
│ Why do you want to close the company?* [ ] │    │ │ Decision ◯ Approve closure ◉ Decline closure  │
│ [Ask to close the company]                 │    │ │ Reason* [              ]  [Record decision]   │
└────────────────────────────────────────────┘    │ └───────────────────────────────────────────────┘
OTHER MEMBERS: "Only company owners can download company data or ask to close the company."
The company never sees legal holds.
```

## W-23 Proof of delivery review (ADM-59 on ADM-39) and staging mailbox (ADM-60), implemented
```
┌ Dispute DSP-88 · Proof of delivery review ─────┐ ┌ Staging mailbox ──────────────────────────────┐
│ The buyer contests the proof of delivery. The  │ │ Staging only: emails the platform would have   │
│ marketplace team has not decided yet.          │ │ sent, kept for 7 days. Nothing is sent outside │
│ proof.pdf (Download)                           │ │ staging.   Recipient contains [ buyer@     ]   │
│ Decision ◯ Proof upheld ◉ Proof rejected       │ │ 29 Nov 10:14 buyer@example.test  Verify your…  │
│ Reason* [                              ]       │ │   template verify_email · en  ▸ body           │
│ Rejecting the proof means it no longer         │ │ 29 Nov 10:12 owner@example.test  Invitation…   │
│ verifies delivery…        [Record decision]    │ │ (Load more)                                    │
└────────────────────────────────────────────────┘ └────────────────────────────────────────────────┘
BUYER (BUY-27): ☐ I contest the supplier's proof of delivery. EMPTY MAILBOX: "No emails caught yet."
```
