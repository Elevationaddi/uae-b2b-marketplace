# Founder setup guide: Vercel plan, spend controls, free services and staging

**Date:** 2026-11-28 (UTC). **For:** the founder. **Status:** nothing has been deployed, provisioned, subscribed or connected. Every step below is done by the founder (or by someone the founder authorises) in the founder's own accounts.

**Rules this guide follows** (founder decisions of 2026-11-28, 09:28 and 16:33 UTC):
- AED 0 of added cost. Free tiers may be joined directly **only** if they need no card, no trial that turns paid, and no overage billing. Stop and ask if any screen asks for a card or shows a price.
- Fictional data only in staging. No real company documents, no real customers.
- No domain purchase. Staging uses the free `*.vercel.app` addresses.
- No live payments, no email sending, no paid malware scanner, no paid database.
- **Staging is not deployed until the founder confirms the Vercel plan, the spending controls and the deployment authorisation (step 4).**

Free-tier limits change. Where this guide says **confirm**, read the number on the provider's own pricing or billing page on the day you sign up; do not rely on a number in this document.

## Step 1. Check the Vercel plan (founder, about 5 minutes)

1. Sign in to Vercel and open the team that pays the existing subscription.
2. Go to **Settings → Billing**. Note the plan name (Hobby, Pro or Enterprise) and the billing cycle.
3. **Hobby is for non-commercial use only.** A business marketplace, even in staging, should run on a paid team plan. If the account is Hobby, stop here and tell us; moving to Pro would be a new cost and needs your approval.
4. On the same page, note the included usage for Functions, bandwidth and Blob storage (**confirm**). Send us the plan name and these figures.
5. Under **Settings → Functions** (or the project's Functions settings), check whether **Dubai (dxb1)** is offered as a function region. Send us yes or no. If not, we use the nearest region offered. We will never claim that all data is stored in the UAE: the database and Blob store regions are listed separately below.

## Step 2. Set spending controls before anything is created (founder, about 10 minutes)

On Vercel (needs the Owner or Billing role):
1. **Settings → Billing → Spend Management.** Turn it on.
2. Set the budget to the smallest amount the screen allows above what the plan already includes (for on-demand usage, ideally USD 0), and tick **pause production deployments** when the budget is reached. Pausing takes the site offline, which is acceptable for staging.
3. Add notifications at 50% and 80%.
4. Send us a screenshot of the Spend Management page (no card numbers in it).

On GitHub:
5. **Settings → Billing and plans → Spending limits** (personal or organisation that owns the repository). Keep **Actions** and **Packages** at **USD 0**. With a USD 0 limit, CI simply stops when the free minutes run out.

## Step 3. Join the free services (founder, only after steps 1 and 2)

Join each with the company email, choose the **Free** plan, and **stop if a card is requested**. Do not start any trial.

| Service | Used for | What to create | Region | Check before you finish |
|---|---|---|---|---|
| **Neon** (PostgreSQL) | Staging database | One project, one database `marketplace_staging` | The closest region offered (no UAE region is known; **confirm**) | Plan shows Free, no card on file, no "upgrade" pending. Note the compute and storage limits (**confirm**) |
| **Upstash** (Redis), optional | Rate limits only | One Redis database | Closest region offered | Free plan, no card. If skipped, the app uses PostgreSQL for rate limits (already built) |
| **Vercel Blob** | Staging uploads (fictional only) | One store, **Private** access, connected to the API project | Choose the closest region offered (**confirm**) | It is part of the Vercel plan; usage above the included amount is covered by the Step 2 budget |
| **Resend** | Not used in staging | Nothing for now | n/a | Staging keeps emails in the built-in mail catcher (admin "Staging mailbox"). Do not add a Resend key until you approve sending and a domain exists |
| **GitHub** | Code and CI | Already in place | n/a | Spending limit USD 0 (Step 2) |

Do **not** paste any password, connection string or key into chat or email. Enter them only in Vercel (Step 5).

## Step 4. Authorise the staging deployment (founder decision)

When steps 1 to 3 are done, reply in the project with:
- the Vercel plan name and included usage,
- the Spend Management screenshot,
- whether Dubai is available as a function region,
- the regions chosen for Neon and the Blob store,
- and the words "staging deployment authorised".

Until we receive this, nothing is deployed.

## Step 5. What happens after authorisation (we do it, you watch)

1. Create three Vercel projects from the GitHub repository: **web** (`apps/web`), **admin** (the same web app on its own `vercel.app` host) and **api** (`apps/api`), plus the scheduler entry (`apps/worker`). The scheduler runs every minute where the plan allows it; if the plan allows less often, staging still works with delays (see [vercel-architecture.md](vercel-architecture.md)).
2. You enter the secrets in each project's **Settings → Environment Variables** as **Sensitive**, using [environment-variables.md](environment-variables.md). We give you the exact list and generate nothing in chat.
3. We run the database migrations once against the direct Neon connection (`prisma migrate deploy`; additive migrations only).
4. You create the first admin from your own terminal with `pnpm --filter @app/api admin:create` (the password stays with you), then set up its authenticator app.
5. We check `/api/v1/health/ready`, sign in behind the staging password, register fictional companies on the allowed fictional email domain, and confirm the admin overview shows the background tasks running.

## Staging checklist (all must be true before staging is used)

| # | Check | Who | Done |
|---|---|---|---|
| 1 | Vercel plan confirmed as a paid team plan (not Hobby) | Founder | ☐ |
| 2 | Spend Management on, budget with pause, alerts at 50% and 80% | Founder | ☐ |
| 3 | GitHub spending limit USD 0 | Founder | ☐ |
| 4 | Neon Free project, no card | Founder | ☐ |
| 5 | Upstash Free database or decision to skip it, no card | Founder | ☐ |
| 6 | Private Vercel Blob store connected to the API project | Founder | ☐ |
| 7 | Deployment authorised in writing | Founder | ☐ |
| 8 | `APP_ENV=staging`, `PAYMENT_MODE=mock`, `EMAIL_PROVIDER=catcher`, `FILE_SCANNER=sandbox-eicar` | Us | ☐ |
| 9 | `STAGING_ACCESS_PASSWORD` (16+ characters) and `STAGING_ALLOWED_EMAIL_DOMAINS` set; public registration closed | Founder enters, we verify | ☐ |
| 10 | Strong `SESSION_SECRET`, `MFA_ENCRYPTION_KEY`, `CRON_SECRET` | Founder enters | ☐ |
| 11 | Migrations applied; first admin created with TOTP | Us and founder | ☐ |
| 12 | Staging banner visible on every page; only fictional companies and documents | Us | ☐ |
| 13 | Health check green; scheduler tasks running on the admin overview | Us | ☐ |
| 14 | First week: check Vercel and Neon usage pages; no charge shown | Founder | ☐ |

## What staging can and cannot prove

- It **can** show every workflow end to end with fictional companies: registration, verification, catalogue, RFQs and quotes, checkout with the sandbox payment provider, fulfilment, disputes, refunds, payouts proposals, support and reports.
- It **cannot** prove production recovery targets (15-minute RPO, 4-hour RTO). Free databases have short restore history. No real financial transaction happens until a paid database and a tested restore are approved.
- Uploaded files are not malware scanned (C-22). Never upload real confidential documents.
- Emails are never sent; they appear in the admin Staging mailbox for 7 days.

## Where data lives (say this accurately)

- Application code runs in the Vercel function region chosen in Step 1 (Dubai only if offered).
- The database is in the Neon region chosen in Step 3, and files are in the Blob store region. Neither is known to be in the UAE.
- So we must **not** say that all data is stored in the UAE. A UAE-hosted database for production is a later decision with its own cost.
