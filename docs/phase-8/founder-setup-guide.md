# Founder setup guide: Vercel, GitHub and Render only

**Date:** 2026-11-29 (UTC). **For:** the founder. **Replaces** the guide of 2026-11-28 (which used Neon, Upstash and Resend). **Status:** nothing has been deployed, provisioned, subscribed or connected.

**Rules this guide follows** (founder message of 2026-11-29 05:39 UTC):
- Only **Vercel, GitHub and Render** (plus Claude and ChatGPT). You will not be asked to join any other platform.
- AED 0. **Stop and tell us if any screen asks for a card, shows a price, offers a trial or offers an upgrade.** Do not accept it.
- Fictional data only. No real company documents, customers or money.
- No domain purchase: staging uses free `*.vercel.app` addresses.
- **Never send us passwords, database connection strings, private keys or tokens in chat or email.** You paste them straight from one provider's dashboard into another's. When we need to know that a step worked, a screenshot with secrets hidden, or a yes or no, is enough.
- Steps 5 to 9 happen **only after** your written staging authorisation (step 8 says what to write). Steps 1 to 4 change nothing and cost nothing.

Screenshots: we cannot see your accounts, so this guide cannot include screenshots of your own screens. Each step links to the provider's documentation, which has current screenshots, and says exactly what to send back.

Background: [staging-architecture.md](staging-architecture.md) (Option A recommended), [environment-variables.md](environment-variables.md), [staging-database.md](staging-database.md).

## Step 1. Confirm the Vercel plan and included usage (about 5 minutes)

1. Open <https://vercel.com/dashboard>, choose the team that pays the subscription, then **Settings → Billing**.
2. Note the plan (**Hobby**, **Pro** or **Enterprise**) and the billing cycle dates.
3. Note the included usage shown for **Function invocations / duration**, **Fast Data Transfer**, **Blob storage and transfer**, and **Cron jobs**. Pricing reference: <https://vercel.com/pricing>.
4. **If the plan is Hobby:** Hobby is for non-commercial use, and cron jobs there run at most every 15 minutes. Tell us; we will not ask you to upgrade (that is a cost and needs your approval), and we will set the scheduler to every 15 minutes.
5. **Send us:** the plan name, the cycle dates, and whether **Blob** appears in the included usage. A screenshot with card details hidden is fine.

## Step 2. Vercel spending controls (about 10 minutes; needs the Owner or Billing role)

Documentation: <https://vercel.com/docs/spend-management>.

1. **Settings → Billing → Spend Management**. Turn it on.
2. Set the **team budget** to the smallest amount the screen allows above the plan's included usage, and tick **Pause production deployments** when the budget is reached. This pauses all projects in the team, so it is the backstop.
3. After the projects exist (step 9), add a **project budget** with pause for each of the four marketplace projects, at the smallest amount allowed. A project budget pauses only that project.
4. Notifications at 50%, 75% and 100% are sent automatically; make sure the billing email is yours.
5. **Send us:** a screenshot of the Spend Management page (no card numbers).

What each control does:

| Control | Type |
|---|---|
| Team or project budget with **Pause** ticked | **Pause**: production deployments stop when the budget is reached |
| Product or organisation budget | **Alert only** |
| 50/75/100% notifications | **Alert** |
| Pausing a project by hand (project **Settings → General → Pause**) | **Immediate stop** |

**Limitation you asked us to state:** Vercel measures usage, then pauses. A small amount can accrue between reaching the budget and the pause, so on a paid Vercel plan AED 0 is very likely but **cannot be strictly guaranteed**. Light testing by a few testers should stay well inside the included usage.

## Step 3. GitHub Actions spending restriction (about 5 minutes)

1. Open the billing page of the account that owns the repository `Elevationaddi/uae-b2b-marketplace`:
   - organisation: <https://github.com/organizations/Elevationaddi/settings/billing>
   - or personal account: <https://github.com/settings/billing>
2. Under **Budgets and alerts** (older screens: **Spending limits**), make sure **Actions** and **Packages** have a budget of **USD 0** with **Stop usage when budget limit is reached** turned on.
3. Note the free Actions minutes included each month.
4. **Send us:** a screenshot of that page (no card numbers).

USD 0 is a **hard limit**: when the free minutes run out, CI stops; nothing is charged.

## Step 4. Connect or confirm your Render account (about 5 minutes)

1. Open <https://dashboard.render.com> and sign in, or sign up with **GitHub** (no new password to keep). If Render asks for a card, **stop and tell us**.
2. Open **Workspace Settings → Billing**: the plan should be **Hobby** (USD 0 per month) with **no payment method**. Do not add one. Without a payment method, Render can only **suspend** free services when a limit is passed; it cannot bill you (**hard limit**).
3. Open **Workspace Settings → Build Pipeline** and set the build **spend limit to USD 0** (**hard limit** on build minutes). Documentation: <https://render.com/docs/build-pipeline>.
4. Do **not** create anything yet.
5. **Send us:** a yes or no: "Hobby, no payment method, build spend limit USD 0".

Limits that apply (from <https://render.com/docs/free>): 5 GB of bandwidth and 500 build minutes per month are included; above them, without a card, services are suspended or builds stop.

## Step 5. Render PostgreSQL Free (only after step 8)

1. Open <https://dashboard.render.com/new/database>.
2. Name `marketplace-staging`; database `marketplace`; user `marketplace`; region **Frankfurt (EU Central)**; PostgreSQL version **16**; plan **Free**. Leave everything else as it is.
3. Check that the price shown is **USD 0** before pressing **Create Database**. If any price appears, stop.
4. Leave **Access Control** at its default (any IP with the password). The API runs on Vercel, which has no fixed address; every connection uses TLS and the long random password Render generated.
5. Write the creation date in your calendar: **it expires 30 days later** (Render deletes it 14 days after that). The plan for this is in [staging-database.md](staging-database.md).
6. **Do not copy the connection string anywhere except steps 7a and 7b.**

## Step 6. Private Vercel Blob (only after step 8)

1. In Vercel, open the project `marketplace-api` (created in step 9), then **Storage → Create → Blob**.
2. Choose **Private** access. Name `marketplace-staging-files`. If the screen shows a price or asks to upgrade, stop.
3. Connect it to **`marketplace-api` only** (Production environment). Vercel adds `BLOB_READ_WRITE_TOKEN` to that project by itself; you do not copy it.
4. Documentation: <https://vercel.com/docs/vercel-blob/private-storage>.

Files are never public: the API checks the staging password, the session and the company's permission before streaming a file. One company can never open another company's file (tested).

## Step 7. Environment variables, entered in the dashboards

The full list with every value or rule is in [environment-variables.md](environment-variables.md). For each project: **Settings → Environment Variables**, environment **Production**, tick **Sensitive** for every secret.

**7a. Vercel, `marketplace-api` and `marketplace-scheduler`:** `DATABASE_URL` = Render's **External Database URL** (Render database page, **Connect → External**) with `?sslmode=require&connection_limit=3` added at the end. Paste it directly from Render into Vercel.

**7b. GitHub:** repository **Settings → Environments → New environment** `staging`; tick **Required reviewers** and add yourself; then **Add environment secret** `STAGING_DATABASE_URL` = the same External Database URL with `?sslmode=require` added. This lets the manual "Staging database" workflow migrate, check and export the database without anyone handling the string.

**7c. Secrets you generate** (each a long random value; the Vercel screen can store but not generate them, so use a password manager's generator, 40 or more characters): `SESSION_SECRET`, `MFA_ENCRYPTION_KEY` (32 random bytes in base64), `CRON_SECRET`, `STAGING_ACCESS_PASSWORD`. Give `STAGING_ACCESS_PASSWORD` to your testers in person or by phone, not by email.

**7d. Settings, not secrets:** `APP_ENV=staging`, `PAYMENT_MODE=mock`, `EMAIL_PROVIDER=catcher`, `FILE_SCANNER=sandbox-eicar`, `STORAGE_DRIVER=vercel-blob`, `STAGING_ALLOWED_EMAIL_DOMAINS=example.test`, the origins, and leave **`REDIS_URL` unset**.

**7e. Preview protection:** in each project, **Settings → Deployment Protection → Vercel Authentication** on for previews.

## Step 8. Written staging authorisation

When steps 1 to 4 are done and you are content with the limitation in step 2, write in the project chat, in your own words, something like:

> "I authorise the staging deployment on Vercel and Render Free as described in docs/phase-8/staging-architecture.md, Option A, region Frankfurt, fictional data only, within my existing Vercel plan and with no Render payment method."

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
