# Founder setup guide: your existing Vercel, GitHub and Render accounts

**Date:** 2026-11-29 (UTC), revised after the founder's review at 07:03 UTC. **For:** the founder. **Status:** nothing has been deployed, provisioned, subscribed or connected. Option A (Frankfurt) is approved as the architecture; **deployment is not authorised**.

**Rules this guide follows** (founder messages of 2026-11-29):
- Use your **existing** Vercel, GitHub and Render accounts. No new account, workspace, team, subscription or trial, and no other platform.
- AED 0 beyond your existing subscriptions. **Stop and tell us if any screen asks for a card, shows a price, offers a trial or offers an upgrade.**
- **Do not change team-wide or workspace-wide spending settings, and do not remove payment methods,** if that could affect your other applications. Every control below is project-specific unless it says otherwise, and anything workspace-wide is your decision after you have seen its effect.
- Never touch your existing applications or databases (for example the Vercel project `elevation-platform`).
- Fictional data only. No domain purchase. No real payments, customer data, live emails, public registration or confidential documents.
- **Never send us passwords, connection strings, private keys or tokens.** Screenshots with card numbers and secrets hidden are enough.

**How this works:** steps 1 to 4 only *read* your settings; you send us screenshots and we reply with the exact settings for your accounts. Steps 5 to 9 happen **only after your explicit staging deployment authorisation** (step 8).

What we could already see (read-only, through the Vercel connection in this session, 2026-11-29): one Vercel team, **"elevationaddi's projects"**, with one existing project, **`elevation-platform`**. The connection does not show the plan, credit or budgets, so step 1 is still needed. We cannot see GitHub billing or anything in Render.

Background: [staging-architecture.md](staging-architecture.md), [environment-variables.md](environment-variables.md), [staging-database.md](staging-database.md).

## Step 1. Vercel plan and remaining included usage (screenshots only)

1. Open <https://vercel.com/dashboard>, choose **elevationaddi's projects**, then **Settings → Billing**.
2. Screenshot the top of the page: **plan name** (Hobby, Pro or Enterprise) and the **billing cycle dates**.
3. Open **Usage** (left menu, or <https://vercel.com/dashboard/usage>) and screenshot the current cycle: **credit used and remaining** (Pro includes USD 20 a month), **Function invocations and duration**, **Fast Data Transfer**, **Blob**, and the **Cron Jobs** count.
4. On the Billing page, open **Spend Management** if it is shown, and screenshot it **without changing anything**. We need to see whether a budget exists and the **smallest amount the screen accepts** (Vercel's documentation does not state a minimum).
5. Send us the screenshots.

What we will tell you back: whether the marketplace fits in your remaining credit next to `elevation-platform`, the exact project budget amount to set, and the remaining charge exposure, for your approval.

**Why the plan matters for the scheduler** (corrected): on **Hobby**, Vercel Cron Jobs run **at most once a day** and a more frequent schedule **fails to deploy**. The marketplace needs its scheduler every minute (emails into the mail catcher, sandbox payment confirmation, releasing stock holds), which needs **Pro or Enterprise**. Hobby also has no Spend Management and is positioned for personal, non-commercial use. If your plan is Hobby, we will not ask you to upgrade; the options are in [staging-architecture.md, section 4a](staging-architecture.md#4a-scheduler-on-each-vercel-plan) for your decision.

## Step 2. Vercel project spending controls (after step 1; only after step 8 do the projects exist)

Pro or Enterprise only (Spend Management is not available on Hobby). Documentation: <https://vercel.com/docs/spend-management>.

1. **Do not change the team budget or any team-wide setting.**
2. When the four marketplace projects exist (step 9), add a **project budget** for each: **Settings → Billing → Spend Management → Add Budget → Project**, choose the project, enter the amount we agree from step 1, tick **Pause production deployments**. A project budget pauses only that project, so `elevation-platform` is never affected.
3. Notifications at 50%, 75% and 100% are switched on automatically.

| Control | Type |
|---|---|
| Project budget with **Pause** ticked | **Pause**: that project's production deployment stops when the budget is reached |
| Budget without pause, product or organisation budget | **Alert only** |
| Pausing a project by hand (project **Settings → General**) | **Immediate stop** of that project |

**Exposure in plain words (Pro):** your USD 20 monthly credit is shared with `elevation-platform`. Marketplace usage above what is left of the credit is billed, up to the project budgets, plus whatever is measured after a budget is reached and before the pause takes effect. Light testing should stay inside the credit, but this is not a guarantee. We will state a figure after step 1, and nothing is deployed until you accept it.

## Step 3. GitHub Actions spending restriction (screenshot only)

1. The repository is owned by your **personal** GitHub account `Elevationaddi` and is **private**. Open <https://github.com/settings/billing>.
2. Screenshot **Budgets and alerts** (older screens: **Spending limits**) and the **Actions** usage for this month, including free minutes remaining.
3. We expect **Actions: USD 0 budget, stop usage when the limit is reached**. If it is not set, setting it affects only GitHub Actions usage on your personal account; it is your decision.

A USD 0 Actions budget is a **hard limit**: CI stops when the free minutes run out; nothing is charged.

## Step 4. Render workspace and databases (screenshots only)

1. Open <https://dashboard.render.com> and sign in to your **existing** workspace. Do not create a new workspace.
2. Screenshot the **dashboard list of services and databases**. Render allows **one free PostgreSQL database per workspace**. If your other application already uses the free database, **we will not touch, delete, replace or modify it**, and we will not create the marketplace database until you decide what to do.
3. Screenshot **Workspace Settings → Billing**: the plan and whether a **payment method** is on file (hide card numbers). Do not add or remove anything.
   - **No payment method:** Render can only suspend free services when a limit is passed; it cannot bill (**hard limit**).
   - **A payment method exists** (for example for your other application): Render can bill overage, chiefly bandwidth above 5 GB at USD 0.15 per GB, which has no spend cap. We will tell you the expected usage, which for light testing is far below 5 GB.
4. Screenshot **Workspace Settings → Build Pipeline**. Option A runs no builds on Render. The build spend limit is workspace-wide, so we only suggest USD 0 if it cannot affect your other services.

## Step 5. Render PostgreSQL Free (only after step 8, and only if step 4 shows no free database in use)

1. Open <https://dashboard.render.com/new/database>.
2. Name `marketplace-staging`; database `marketplace`; user `marketplace`; region **Frankfurt (EU Central)**; PostgreSQL version **16**; plan **Free**.
3. Check that the price shown is **USD 0** before pressing **Create Database**. If any price appears, stop.
4. Leave **Access Control** at its default (any IP with the password): Vercel has no fixed address. Every connection uses TLS and Render's long random password.
5. Note the creation date: **it expires 30 days later** (deleted 14 days after that). We export it weekly and before day 28 ([staging-database.md](staging-database.md)).
6. Copy the connection string only into steps 7a and 7b, never anywhere else.

## Step 6. Private Vercel Blob in Frankfurt (only after step 8)

1. In Vercel, open the project `marketplace-api` (created in step 9), then **Storage → Create → Blob**.
2. Choose **Private** access, name `marketplace-staging-files`, and set the **region to Frankfurt (fra1)**. **The region cannot be changed later**, and the default is Washington, D.C. (`iad1`), so check it before creating. If the screen shows a price or asks to upgrade, stop.
3. Connect it to **`marketplace-api` only** (Production). Vercel adds `BLOB_READ_WRITE_TOKEN` to that project itself.
4. Screenshot the store's settings page showing **Private** and **fra1**, so the actual storage location is confirmed and recorded.
5. Documentation: <https://vercel.com/docs/vercel-blob/private-storage>.

Files are never public: the API checks the staging password, the session and the company's permission before streaming a file.

## Step 7. Environment variables, entered in the dashboards

The full list with every value or rule is in [environment-variables.md](environment-variables.md). For each project: **Settings → Environment Variables**, environment **Production**, tick **Sensitive** for every secret.

**7a. Vercel, `marketplace-api` and `marketplace-scheduler`:** `DATABASE_URL` = Render's **External Database URL** (Render database page, **Connect → External**) with `?sslmode=require&connection_limit=3` added at the end. Paste it directly from Render into Vercel.

**7b. GitHub:** repository **Settings → Environments → New environment** `staging`; tick **Required reviewers** and add yourself; then **Add environment secret** `STAGING_DATABASE_URL` = the same External Database URL with `?sslmode=require` added. This lets the manual "Staging database" workflow migrate, check and export the database without anyone handling the string.

**7c. Secrets you generate** (each a long random value; the Vercel screen can store but not generate them, so use a password manager's generator, 40 or more characters): `SESSION_SECRET`, `MFA_ENCRYPTION_KEY` (32 random bytes in base64), `CRON_SECRET`, `STAGING_ACCESS_PASSWORD`. Give `STAGING_ACCESS_PASSWORD` to your testers in person or by phone, not by email.

**7d. Settings, not secrets:** `APP_ENV=staging`, `PAYMENT_MODE=mock`, `EMAIL_PROVIDER=catcher`, `FILE_SCANNER=sandbox-eicar`, `STORAGE_DRIVER=vercel-blob`, `STAGING_ALLOWED_EMAIL_DOMAINS=example.test`, the origins, and leave **`REDIS_URL` unset**.

**7e. Preview protection:** in each project, **Settings → Deployment Protection → Vercel Authentication** on for previews.

## Step 8. Written staging authorisation

Before you authorise, these must all be confirmed (your list of 2026-11-29): your Vercel subscription, your remaining included usage, the spending controls and the exposure figure, your Render workspace capacity (free database slot), your GitHub spending restriction, and the scheduler configuration for your plan. When they are, write in the project chat, in your own words, something like:

> "I authorise the staging deployment on Vercel and Render Free as described in docs/phase-8/staging-architecture.md, Option A, region Frankfurt, fictional data only, within my existing Vercel plan, with project budgets of USD [amount]."

Nothing in steps 5, 6, 7 or 9 happens before this message.

## Step 9. Deploy and test with fictional data only

Done by you, or by someone you authorise, with our guidance in the chat (we cannot press buttons in your accounts):

1. In Vercel, **Add New → Project → Import** `Elevationaddi/uae-b2b-marketplace` four times, as in [staging-architecture.md, section 12](staging-architecture.md#12-deployment-configuration-prepared-not-applied): `marketplace-web` and `marketplace-admin` (root `apps/web`), `marketplace-api` (root `apps/api`), `marketplace-scheduler` (root `apps/worker`). In each, **Settings → Functions → Function Region: Frankfurt (fra1)**. Do not add a domain.
2. Do steps 5, 6 and 7, then add the project budgets from step 2.
3. In GitHub, **Actions → Staging database (manual) → Run workflow** with `migrate`, then `check`. Approve each run when GitHub asks you as the reviewer.
4. Create the first admin and the fictional companies ([staging-database.md, section 3](staging-database.md#3-first-set-up-after-written-staging-authorisation)).
5. Redeploy the four Vercel projects so they pick up the variables.
6. Test, using only `@example.test` addresses:
   - every page asks for the staging password, and the API address alone answers 401 without it;
   - register a buyer and a supplier; the verification emails appear in the admin **Staging mailbox**, in English and Arabic;
   - upload a fictional document, then download it; from the other company, the same link answers "not found";
   - complete a sandbox purchase, a dispute, a refund and a payout run; then run the workflow with `check`;
   - the admin overview shows the scheduler running.
7. Run the workflow with `export` to keep a first copy.

If anything in this step shows a price, a card request or an upgrade, stop and tell us.
