# 11. RFQ and quotation system

Implemented in Phase 3 (PR #5). Contracts: `packages/contracts/src/rfq.ts`; services `apps/api/src/rfq/rfq.service.ts`, `quote.service.ts`; expiry runs as a background task in the PostgreSQL scheduler (PR #15, `apps/worker`). Provisional rules P3-1…P3-7 in `docs/00-decisions.md`. Founder answers of 28 November 2026 that change this section: public requests are labelled "Matching suppliers" and private requests are invitation-only (FD-11); quote validity defaults to 7 days, minimum 1, maximum 90 (FD-12, default built in PR #16); counteroffers inside revision requests with three rounds (FD-10, built in PR #24); sample requests as an RFQ request type (FD-13, built in PR #25).

## 11.1 Screens

| Step | Buyer | Supplier | Admin |
|---|---|---|---|
| Entry | BUY-04 entry chooser, BUY-02 list | SEL-20 inbox | ADM-25 list |
| Create | BUY-03 new request, BUY-09 invite picker | — | — |
| Draft | BUY-05 detail (draft), BUY-06 edit, BUY-08 cancel | — | — |
| Publish | BUY-07 publish dialog | notification rfq.invited / rfq.matched | — |
| Quote | — | SEL-21 detail, SEL-22 quote form, SEL-23 submit, SEL-25 ask buyer | — |
| Compare | BUY-10 comparison, BUY-11 details/versions | — | ADM-26 metadata + quote states |
| Negotiate | BUY-13 request revision with optional counteroffer (BUY-15 fields), BUY-34 negotiation rounds and changes | SEL-40 open round on the quote, SEL-23 submit revision, SEL-24 withdraw | — |
| Sample | BUY-32 "Request type: Sample request" on BUY-03 | SEL-20 "Sample" badge, SEL-39 sample terms in the quote form | — |
| Decide | BUY-12 accept, BUY-14 decline | outcome panels on SEL-21 | ADM-27 hide/unhide |
| Convert | BUY-18 checkout status (pay within 72 hours), BUY-24 order | SEL-28 order | ADM-29 |

## 11.2 RFQ creation form (BUY-03)

| Field | Type | Required | Rules / options | Stored as |
|---|---|---|---|---|
| Title | text | Yes | 1–160 characters | `rfqs.title` |
| Category | select | Yes | Active, non-BLOCKED category | `rfqs.category_id` |
| Quantity | integer | Yes | 1–10,000,000 | `rfqs.quantity` |
| Unit | select | Yes | PIECE, CARTON, BOX, PACK, SET, PAIR, ROLL, DOZEN | `rfqs.unit` |
| Specifications | textarea | Yes | 1–5000; hint "Describe the goods, standards, packaging and delivery terms you need." | `rfqs.specs` |
| Delivery emirate | select | Yes | Abu Dhabi, Dubai, Sharjah, Ajman, Umm Al Quwain, Ras Al Khaimah, Fujairah | `rfqs.delivery_emirate` |
| Needed by | date | No | Calendar date | `rfqs.target_date` |
| Quote deadline (Dubai time) | date-time | Yes | 60 minutes to 90 days from now, entered in Dubai time, stored UTC | `rfqs.deadline` |
| Request type | radio | Yes | **Quotation** (STANDARD, default) or **Sample request** (SAMPLE); hints "Suppliers quote prices for the quantity you need" / "Suppliers say whether they send a sample free, for a price, or not at all" (P8-21) | `rfqs.kind` |
| Who can quote | radio | Yes | **Matching suppliers** (POOL: verified suppliers with public listings in this category, plus invitees) or **Invited suppliers only** (INVITE) | `rfqs.visibility` |
| Budget (AED) | money | No | Optional; "Shared with suppliers who can see this request." | `rfqs.budget_fils` |
| Invited suppliers | multi-select | When INVITE | ≤20; public, trading-eligible suppliers; never own company | `rfq_invitations` |
| Attachments | file | No | ≤5, PDF/PNG/JPEG ≤10 MB, malware-scanned, private | `rfq_files` → `files` |

**Customisation requirements** are written in Specifications today; counteroffers carry price, quantity and delivery date only, with any customisation in the note. **Required product information**: when started from a product page, the RFQ is prefilled with the product and supplier (supplier added as invitee).

Limits: 50 open RFQs per workspace (`rfq.open_limit`). Draft saved first; attachments added to the draft; publish requires clean files (`rfq.files_not_clean`).

## 11.3 RFQ submission (publish)
Dialog copy: "Publish this request?" + POOL or INVITE body. On publish: state OPEN, invitees get `rfq.invited`, eligible pool sellers get `rfq.matched` (in-app + email if "RFQs" email preference on). Hidden RFQs cannot be published (`rfq.hidden`).

## 11.4 Supplier RFQ inbox (SEL-20)
Scopes: All, Invited, Matching, Quoted. Search by title or reference. Row: reference, title, buyer company, category, quantity + unit, deadline (Dubai), Invited badge, "Your quote" state or "Not quoted". A seller never sees another seller's quote. Hidden RFQs disappear for sellers.

## 11.5 Quotation creation form (SEL-22)

| Field | Type | Required | Rules |
|---|---|---|---|
| Quantity | integer | Yes | 1–10,000,000 |
| Unit price (AED, before tax) | money | Yes | ≥0, integer fils |
| Shipping (AED, before tax) | money | No | ≥0 |
| Tax treatment | select | Yes | STANDARD, ZERO_RATED, EXEMPT ("Tax is calculated by the platform on subtotal plus shipping."). Since PR #14 it must match the supplier's confirmed VAT status: unconfirmed suppliers cannot submit and unregistered suppliers cannot charge standard-rate VAT. |
| Lead time (days) | integer | Yes | 0–730 |
| Delivery date | date | No | — |
| Valid until (Dubai time) | date-time | Yes | Defaults to 7 days ahead (PR #16); at least 1 day and at most 90 days ahead (FD-12) |
| What is offered | textarea | Yes | — |
| Differences from the request | textarea | No | ≤2000 |
| Terms | textarea | No | ≤3000 |
| Sample terms (sample requests only) | radio | Yes on SAMPLE | "Free sample" (unit price 0; delivery may apply), "Paid sample" (unit price > 0), "Sample not available" (every amount 0); refused on ordinary quotations (SEL-39) |
| Attachments | file | No | PDF/PNG/JPEG ≤10 MB, scanned |

Live preview: "Subtotal plus shipping: AED {amount} before tax." The **server** computes subtotal (quantity × unit price), tax and total; the browser never totals money.

## 11.6 Pricing breakdown shown to the buyer
Per quote version: quantity, unit price, subtotal, shipping, tax (by treatment), total, lead time, delivery date, valid until. The comparison flags "Lowest total". Tax follows the supplier's confirmed VAT status (PR #14). The disclosed-intermediary model is confirmed (FD-06); binding tax wording waits for the tax adviser.

## 11.7 Lead times and validity
Lead time is a number of days; delivery date optional. Validity: when `valid_until` passes, the worker marks the quote and version EXPIRED. An OPEN RFQ past its deadline **stays open for award while at least one submitted quote is still valid**; it becomes EXPIRED when no valid quote remains.

## 11.8 Quotation comparison (BUY-10)
Columns = suppliers (current version only); rows = state, version, quantity, unit price, subtotal, shipping, tax, total, lead time, delivery date, valid until, deviations (yes/no with link), revision requested. Lowest total marked with icon + text. Actions per column: Accept, Request revision, Decline, Details. Mobile: one card per supplier (recommended).

## 11.9 Acceptance and rejection
- **Accept (BUY-12):** "Accept this quote? You are accepting version {version} from {company}. Other quotes will be declined. This cannot be undone." PO reference optional (≤60). Server: idempotent (Idempotency-Key), accepts the exact `version_id`, checks it is still current and the RFQ is OPEN, then awards RFQ (AWARDED), declines other quotes (sellers get `rfq.awarded_other`), creates a checkout (source QUOTE) and one order AWAITING_PAYMENT with a **72-hour payment deadline** (D05). The delivery address is chosen when the buyer starts payment on the checkout page (BUY-18) and must be in the quoted emirate ("Choose an address in the emirate from your request."). Buyer sees "Quote accepted. Payment is due by {due} (Dubai time)." and "Pay for this order".
- **Decline (BUY-14):** "Decline the quote from {company}? This cannot be undone." Seller notified (`quote.declined`).
- If checkout is disabled: "No order was created because checkout is not available right now."

## 11.10 Quotation revisions
- Buyer **Request revision (BUY-13)**: "{company} will be asked to revise the quote. The current version stays valid." Seller notified (`quote.revision_requested`); seller panel shows "The buyer asked for a revision. Submit a revised quote."
- Seller **Revise**: creates a new version; the previous version becomes SUPERSEDED; buyer notified (`quote.revised`). Allowed while the RFQ is OPEN and before the deadline.
- Each revision request is a **negotiation round** and may carry a counteroffer: see 11.10a.

## 11.10a Counteroffers and negotiation rounds (implemented: FD-10 C, C-14, P8-20)
| Rule | As built |
|---|---|
| Who | Buyer OWNER or PROCUREMENT, on the latest version of a supplier's quote while the RFQ is open |
| Where | The "Request revision" dialog (BUY-13) has an optional fieldset "Counteroffer (optional)" (BUY-15). There is no separate counteroffer dialog |
| Fields | Proposed unit price (AED, stored as integer fils; "Enter a price in AED, for example 12.50."), quantity, delivery date, and the note (≤ 1000). All optional; there is no "customisation changes" field |
| Rounds | Every revision request is a round, with or without figures. At most 3 per supplier quote (`NEGOTIATION_MAX_ROUNDS`); one open at a time ("Wait for the supplier to answer your last request first."). At the limit: "All negotiation rounds are used. You can accept or decline the latest version." |
| Supplier answer | Submits a new immutable version (SEL-40 → SEL-23); the round shows "Answered with a new version". There is no supplier "decline counteroffer"; the supplier can withdraw the quote (SEL-24) |
| History | "Negotiation" panel for both sides: "{used} of {max} negotiation rounds used", each "Round {round} on version {version}", and "Changes in version {version}" table (Item, Before, Now) for quantity, unit, unit price, delivery charge, VAT, total, lead time, delivery date, valid until, specifications, deviations, terms (BUY-34) |
| Acceptance | Only the latest version can be accepted |
| Notifications | In-app ("The buyer asked you to revise your quote on {number}", quote revised); email only through the staging mail catcher (no external email provider) |

## 11.10b Sample requests (implemented: FD-13 B, P8-21)
A sample request is an RFQ whose "Request type" is "Sample request", created from the normal new RFQ form (BUY-03/BUY-32). It uses the same audience rules (matching or invited suppliers), deadline, messages and revision rounds. There is no "Request a sample" button on product or storefront pages and no per-product sample settings. Each supplier must mark the sample terms in the quote form (SEL-39): free (unit price 0; a delivery charge may still apply), paid (unit price above 0) or unavailable (every amount 0); the database enforces this. "Sample not available" cannot be accepted ("This supplier cannot provide a sample, so the response cannot be accepted."). Accepting a paid sample, or a free one with a delivery charge, creates the unpaid order and checkout as for any quote. Accepting a free sample with nothing to pay creates no order, payment or dispute ("This free sample was accepted. There is nothing to pay, so no order was created. Agree the shipping details in messages."). Since PR #28 (P8-26) its delivery is tracked on the RFQ: the supplier marks it dispatched (carrier, optional tracking) or ready for collection (instructions), or cancels before dispatch with a reason; the buyer confirms it arrived ("Free sample delivery", BUY-38 and SEL-42). Each step is on the RFQ timeline and in the audit log, and the other side is notified.

## 11.11 Conversion into an order
Accepted quote → checkout (QUOTE) → payment page → on provider confirmation, order CONFIRMED (same lifecycle as catalogue orders, section 12). If not paid within 72 hours the checkout EXPIRES and the order is CANCELLED ("Not paid before the deadline").

## 11.12 Statuses

**RFQ (`RfqState`)**: DRAFT "Draft" → OPEN "Open" (publish) → AWARDED "Awarded" (quote accepted) | CANCELLED "Cancelled" (buyer, from DRAFT or OPEN without award) | EXPIRED "Expired" (deadline passed and no valid quote). Admin can hide/unhide an RFQ (flag, not a state; buyer sees "The platform has hidden this request from suppliers while it is reviewed.").

**Quote (`QuoteState`)**: DRAFT "Draft" → SUBMITTED "Submitted" → ACCEPTED "Accepted" | DECLINED "Declined" | WITHDRAWN "Withdrawn" | EXPIRED "Expired". **Quote version (`QuoteVersionState`)** adds SUPERSEDED "Superseded".

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> OPEN: buyer publishes
  DRAFT --> CANCELLED: buyer cancels
  OPEN --> CANCELLED: buyer cancels (no award)
  OPEN --> AWARDED: buyer accepts a quote
  OPEN --> EXPIRED: deadline passed and no valid quote
```

```mermaid
stateDiagram-v2
  [*] --> DRAFT: seller starts quote
  DRAFT --> SUBMITTED: submit (version frozen)
  SUBMITTED --> SUBMITTED: revise (new version, old SUPERSEDED)
  SUBMITTED --> ACCEPTED: buyer accepts
  SUBMITTED --> DECLINED: buyer declines / RFQ awarded to another
  SUBMITTED --> WITHDRAWN: seller withdraws
  SUBMITTED --> EXPIRED: valid-until passed
```

## 11.13 System states to design
Loading (skeleton), counteroffer waiting, round limit reached, newer revision exists, sample request, empty buyer list ("You have no requests for quotation yet."), VIEWER forbidden note, no eligible suppliers ("No eligible suppliers match."), no quotes yet ("No quotes yet."), deadline passed, hidden by platform, cancelled with reason ("Cancelled: {reason}"), awarded, expired, stale version conflict ("common.stale": someone else changed it, reload), attachment scanning/blocked, open-limit reached.
