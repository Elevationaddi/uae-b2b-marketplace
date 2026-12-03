# Common background for all four briefing packages

> Prepared by the development team on 2026-12-03 for the founder to share **if she chooses to**. Nobody has been appointed, contacted, hired or paid. Nothing in these packages is legal, tax, payment or security advice. Where a fact about the operating company is not yet confirmed by the founder, it is marked **pending founder input** and must not be assumed.

## 1. The business in one page

- **What it is.** A UAE business-to-business procurement marketplace. Verified buying companies find verified manufacturers and suppliers, ask for quotations (RFQs), negotiate, order samples and buy wholesale. It is not a consumer shop.
- **Who uses it.** Companies only. Every company is checked by the operator's compliance staff (trade licence and documents) before it can trade. Individuals act for a company with a role (owner, procurement, finance, sales, warehouse, viewer).
- **Proposed role of the operator.** A **disclosed intermediary**: the supplier is the seller of the goods; the operator runs the platform, earns a commission and arranges payment through a licensed payment provider. This model is **provisional** and needs legal and tax confirmation.
- **Revenue.** 10% commission on merchandise, excluding VAT and delivery (founder decision D04/FD), configurable and recorded per order so later changes never affect old orders. A change needs 30 days' notice to suppliers (P8-16) and two finance approvers with authenticator codes.
- **Money flow (proposed).** The buyer pays through a licensed provider's hosted checkout. Stripe Connect is the founder's preferred provider, Mamo the alternative. The platform never holds customer funds in its own corporate account and does not describe any holding as escrow. Supplier payouts are proposed weekly (Monday 10:00 UAE time, next working day on public holidays, no minimum), only after verified delivery plus a 14-day dispute window, and only with two separate finance approvers.
- **Disputes and refunds.** Buyers can dispute within 14 days of verified delivery; buyer confirmation never shortens that window. Refunds always need two finance people (requester cannot approve) and go back through the provider.
- **Priority categories for a pilot.** Fashion and textiles, packaging and printing, food and beverage (decided). Pilot size is a founder question.

## 2. Facts that are pending founder input

These are **not** confirmed and must not be assumed by any adviser:

1. Which authority issued the operating company's licence (mainland economic department or which free zone) and which activities it lists.
2. Whether the operating company is VAT registered and its TRN.
3. Which production domain will be used.
4. Which Vercel plan the founder's team is on (affects commercial use and scheduling).
5. Who will fill the operational roles (compliance and support, finance officer, second finance approver, on-call technical contact).
6. Whether the founder will appoint each adviser; scope and budget for each engagement.

## 3. Architecture in one page

| Part | Technology | Hosting (approved platforms only) | State |
| --- | --- | --- | --- |
| Web application (EN/AR, responsive) | Next.js | Vercel | Built; not deployed |
| API | NestJS on Node.js, Prisma ORM | Vercel functions | Built; not deployed |
| Background scheduler | PostgreSQL task table with leases, run by Vercel Cron or a worker | Vercel (or Render) | Built |
| Database | PostgreSQL 16 | Render (paid plan needed for backups and point-in-time recovery) | Not provisioned; a free staging database is planned for fictional data only |
| Private file storage | S3-compatible locally; Vercel Blob adapter for staging/production | Vercel Blob | Built; not provisioned |
| Malware scanning | Operator's own ClamAV with a small authenticated HTTPS gateway | Render (paid service) | Code built; not hosted |
| Email | Bilingual templates; staging stores emails in an admin mailbox; an adapter for the company's existing business mailbox exists but is switched off | Existing business mailbox, if its provider permits transactional sending | Not sending |
| Payments | Provider-independent double-entry ledger in integer fils (AED); a clearly labelled sandbox provider | Licensed provider (to be approved) | Sandbox only; no live adapter |

Security model: separate admin origin with mandatory authenticator (TOTP) and recovery codes; server-side sessions in PostgreSQL; Argon2id passwords; CSRF protection; nonce-based Content Security Policy; tenant isolation on every request (other companies' resources answer 404); append-only, hash-chained audit log; production refuses to start without the required integrations configured.

## 4. Where to read more (repository paths)

- Decisions and provisional rules: `docs/00-decisions.md` (P3-1 to P9-22 provisional rules need founder approval).
- Product and roles: `docs/01-product.md` to `docs/04-admin.md`; workflows `docs/09-workflows.md`; finance `docs/08-finance.md`; security `docs/10-security.md`.
- Phase 9 work: `docs/phase-9/README.md`.
- Legal drafts: `docs/legal/drafts/` (twelve documents, all marked draft) and `docs/legal/README.md` (34 open legal questions).
- Tax preparation: `docs/phase-9/tax-preparation.md`.
- Payment provider comparison: `docs/phase-8/payment-providers.md`.
- Production preparation: `docs/operations/production-preparation.md`; incident response `docs/operations/incident-response.md`.
- Test inventory and results: `docs/testing/test-inventory.md`, `docs/testing/test-results.md`.
