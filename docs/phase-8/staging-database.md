# Staging database: expiry and recovery plan (Render PostgreSQL Free)

**Date:** 2026-11-29 (UTC). **Status:** prepared and drilled locally; nothing is provisioned.

**Rules (founder message of 2026-11-29 05:39 UTC):** Render PostgreSQL Free is for temporary staging only. Fictional data only. Never real customer, company or financial data. Never a permanent financial database. No automatic upgrade and no paid database without written approval.

## 1. What the free database gives and takes away

| Item | Render PostgreSQL Free |
|---|---|
| Lifetime | **Expires 30 days after creation.** Then a **14-day grace period**, then the database is **deleted with its data**. |
| Upgrade | Manual only. Render never upgrades it automatically. Upgrading is a paid change and needs the founder's approval. |
| Backups | **None.** Our own export (below) is the only copy. |
| Storage, memory, connections | 1 GB, 256 MB RAM, 100 connections, no pooling. |
| How many | One free database per Render workspace. |
| Region | Frankfurt (chosen). No UAE region exists. |
| Access | Internal URL (Render services in the same region) and external URL (anywhere, TLS required). Option A uses the **external URL** with `sslmode=require` because the API runs on Vercel. |
| Version | Choose **PostgreSQL 16** when creating it, to match CI, local development and the tool's client. |

Because the data is fictional and can be regenerated, the recovery objective for staging is "rebuild the same fictional world within an hour", not the production 15-minute RPO / 4-hour RTO. **Production needs a different, approved database** (launch blocker).

## 2. The tool

`scripts/staging-db.mjs` works on the database named by `STAGING_DATABASE_URL`. It never prints the connection string and refuses a remote URL without `sslmode=require`.

| Command | What it does |
|---|---|
| `status` | Lists applied and pending migrations. |
| `migrate` | Applies migrations with `prisma migrate deploy` (additive only; never reset). |
| `check` | Runs the consistency checks shared with `pnpm db:restore-check` (`scripts/lib/db-checks.mjs`): ledger balance, payout allocations, refunds not exceeding payments, no negative stock, no self-dealing orders, and others. Any value that must be zero and is not makes it fail. |
| `export <file>` | `pg_dump` to `<file>` and the check values to `<file>.json`. |
| `restore <file>` | Restores into an **empty** database only (refuses a non-empty one), migrates if needed, then compares every check with the values saved at export. |

Two ways to run it, both without sharing the connection string in chat:
1. **GitHub Actions (no terminal needed):** the manual workflow **Staging database (manual)** (`.github/workflows/staging-db.yml`) runs `status`, `check`, `migrate` or `export`. It reads `STAGING_DATABASE_URL` from a GitHub **environment** called `staging`, which the founder creates and fills in GitHub's settings, with herself as required reviewer. Exports are kept as a workflow artifact for 7 days.
2. **The operator's own terminal:** `STAGING_DATABASE_URL='…?sslmode=require' node scripts/staging-db.mjs migrate`. The variable is set for that one command and never written to a file.

## 3. First set-up (after written staging authorisation)

1. Confirm from the founder's Render screenshot that the workspace's one free database slot is not used by another application. If it is, stop: never delete, replace or modify an existing database. Then create the Render PostgreSQL Free database (setup guide step 5).
2. Copy its **External Database URL** from the Render dashboard directly into:
   - GitHub, environment `staging`, secret `STAGING_DATABASE_URL`, with `?sslmode=require` added;
   - Vercel, projects `marketplace-api` and `marketplace-scheduler`, variable `DATABASE_URL` (Sensitive), with `?sslmode=require&connection_limit=3` added.
3. Run the workflow with `migrate`, then `check`.
4. Create the first platform admin and the fictional companies (the operator, in a terminal with the staging variables pulled from Vercel into a git-ignored `.env.staging` file, deleted afterwards):
   - `pnpm --filter @app/api admin:create` (reads `ADMIN_INITIAL_PASSWORD` once; the admin then enrols TOTP).
   - `APP_ENV=staging STAGING_SEED_PASSWORD='<16+ characters>' pnpm db:seed`. In staging the seed creates no development admins, refuses placeholder passwords, writes files through the configured storage (private Vercel Blob) and refuses to run at all in production.
5. Run the workflow with `check` again, then `export` to keep a first copy.

## 4. Calendar for each 30-day database

| Day | Action | Who |
|---|---|---|
| 0 | Create, migrate, seed, check, export | Operator |
| Weekly | Run `export` (keeps the latest testing state) | Operator or Claude, on request |
| 25 | Decide: **re-seed fresh** (simplest) or **carry over** the latest export | Founder |
| 28 | Final `export`. Ask the founder for approval to delete the old database and create a new one (one free database per workspace) | Operator; founder approves |
| 28–30 | Delete the old database, create the new one, update the two secrets (GitHub and Vercel), `restore` the export or re-seed, `check` | Operator |
| 30–44 | If nothing was done, Render's grace period: the database stops working; data can still be recovered by upgrading, which is **paid and not authorised**. Treat the data as lost and re-seed. | — |

Never upgrade the free database to keep it alive. Losing it costs only fictional test data.

## 5. Local drill (2026-11-29)

Run against two empty local PostgreSQL 16 databases:
1. `migrate` applied all 23 migrations; `admin:create` with `APP_ENV=staging`; the staging seed created 6 fictional companies and 14 users, with no `@admin.test` development admin.
2. `export` wrote a 316 KiB dump and its check values.
3. `restore` into the second, empty database: every check matched (PASS).
4. `restore` into the now non-empty database was refused.
5. Both drill databases and the dump were deleted afterwards.

The drill has not been run against Render, because nothing may be provisioned before written approval. Repeat it on the real database as part of setup step 9.

## 6. After the database host change

Run these on the Render database after the first seed, and again after each restore:
- `check` (financial invariants: ledger, payouts, refunds, stock, self-dealing).
- The tenant-isolation browser checks in setup guide step 9 (each fictional company sees only its own orders, RFQs, files and exports; the other company's links answer 404).

The automated test suite already proves these rules against PostgreSQL 16 in CI; the host change does not alter the code, so the staging checks confirm configuration, not logic.
