# Founder setup form (deliverable 9)

**Date:** 2026-12-03. One form for every fact still pending (your message of 2026-12-03, section 11). Nothing here is assumed until you fill it in. Questions you have already answered are not repeated (see `docs/00-decisions.md`, "Founder decisions of 3 December 2026").

**Never write passwords, connection strings, API keys, private keys or recovery codes in this form, in chat or in email.** Secrets are pasted by you directly into the Vercel, Render or GitHub settings screen when a setup step asks for them.

## A. Company

| # | Item | Your answer | Used for |
| --- | --- | --- | --- |
| A1 | Operating company legal name (as on the trade licence, English and Arabic) | | Legal documents, invoices (later), footer, provider applications |
| A2 | Licensing authority (for example a mainland economic department or a free zone authority) | | Data-protection regime, lawyer's opinion on running a marketplace |
| A3 | Licence number and expiry date | | Provider applications, legal documents |
| A4 | Business activities listed on the licence (copy them exactly) | | Whether an extra activity or approval is needed |
| A5 | Registered address | | Legal documents |
| A6 | VAT registered? (yes / no / applying) | | Tax model, commission invoices |
| A7 | TRN, if registered | | Tax documents (only after the tax adviser approves them) |
| A8 | Company bank account in the company's name in the UAE? (yes / no; no account details here) | | Payment provider eligibility |

## B. Domain and email

| # | Item | Your answer | Used for |
| --- | --- | --- | --- |
| B1 | Production domain you already own (no domain will be bought) | | Website, admin origin, cookies |
| B2 | Where that domain's DNS is managed (company name of the DNS host only) | | Adding SPF, DKIM and DMARC records |
| B3 | Business mailbox provider (for example Microsoft 365 or Google Workspace) and plan name | | Checking automated sending is allowed and the sending limits (section F) |
| B4 | Sender address to use (for example no-reply@ or notifications@ your domain) | | Security, verification and password-reset emails |
| B5 | Reply-to and support address | | Support emails |
| B6 | Who can change mailbox and DNS settings (name and role) | | Setup steps |

## C. Staff (separate people are required where noted)

| # | Role | Name and work email | Notes |
| --- | --- | --- | --- |
| C1 | Super-admin 1 (you, or your delegate) | | Emergency controls, staff management |
| C2 | Super-admin 2 (a different person) | | Second approver for authenticator resets |
| C3 | Compliance officer | | Company and certificate verification, data-rights requests |
| C4 | Support agent(s) | | Tickets, disputes, identity checks for lost authenticators |
| C5 | Finance officer | | Payout runs, refunds |
| C6 | Second finance approver (**must be a different person from C5**) | | Dual approval of payouts and refunds |
| C7 | On-call technical contact (receives GitHub monitor notices) | | Outages |

Each staff member will set their own password and authenticator. No shared accounts.

## D. Vercel (existing subscription; nothing will be upgraded)

| # | Item | Your answer |
| --- | --- | --- |
| D1 | Plan name (Hobby, Pro or Enterprise) and whether the account is personal or a team | |
| D2 | Screenshot of the plan and usage page (included allowances, any spend limit already set) | Attach |
| D3 | Is Spend Management on, and at what amount? (Do not change it; we only need to know) | |
| D4 | Is the GitHub repository's organisation linked to this Vercel account? | |
| D5 | Function region options shown for the project (screenshot of the region setting) | Attach |

## E. Render (existing workspace; nothing will be created until you authorise)

| # | Item | Your answer |
| --- | --- | --- |
| E1 | Workspace name and plan (Hobby, Pro, Scale) | |
| E2 | Screenshot of the workspace's existing services and databases (so we never touch them) | Attach |
| E3 | Does the workspace already have a free PostgreSQL database? (Render allows one free database per workspace) | |
| E4 | Is a payment method on the workspace and is there a spending limit or alert? (Do not change it) | |
| E5 | May a separate Render workspace be used for this project, to keep billing and access apart from your other applications? (yes / no / later) | |

## F. Business mailbox checks (Q2, before any activation)

You or your IT contact confirm each line from the mailbox provider's admin console or documentation. We will check the answers; nothing is connected until you authorise it.

| # | Check | Answer |
| --- | --- | --- |
| F1 | The provider's terms allow automated transactional sending from an application | |
| F2 | Authenticated SMTP (port 587 with STARTTLS, or 465 with TLS) or an HTTP sending API is enabled for the sender mailbox | |
| F3 | The sign-in method for that SMTP or API (app password, OAuth or SMTP AUTH per mailbox); note that some providers turn SMTP AUTH off by default | |
| F4 | Daily and per-minute sending limits for that mailbox | |
| F5 | SPF, DKIM and DMARC can be published for the domain (B2) | |
| F6 | Whether bounces come back to a mailbox we can read | |

## G. Authorisations still pending (tick only when you decide)

| # | Authorisation | Yes / not yet |
| --- | --- | --- |
| G1 | Create private staging (Vercel + Render free database, fictional data) | |
| G2 | Turn on the outside uptime monitor on staging (GitHub, AED 0) | |
| G3 | Purchase the paid Render database and scanner for the pilot (see `infrastructure-plan.md`) | |
| G4 | Connect the business mailbox for staging-only test emails to your own address | |
