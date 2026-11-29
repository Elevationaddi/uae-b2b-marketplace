# Staging architecture on Vercel, GitHub and Render only

**Date:** 2026-11-29 (UTC). **Status:** proposal for founder review. **Nothing has been deployed, provisioned, subscribed or connected.**

**Governing decision:** the founder's message of 2026-11-29 05:39 UTC. It replaces the free-tier approvals of 2026-11-28 16:33 UTC.
- The only platforms are **Claude, ChatGPT, Vercel, GitHub and Render**. No account on any other platform is needed, even a free one.
- Neon, Upstash, Resend, Supabase, Azure and AWS are removed from the architecture and the setup guide. The Resend and S3 adapters stay in the code, inactive and not required.
- AED 0. No subscription, upgrade, billable Render service, paid trial, payment card, automatic upgrade, domain or deployment without the founder's written approval.

This document replaces [vercel-architecture.md](vercel-architecture.md) (kept for history). The setup steps are in [founder-setup-guide.md](founder-setup-guide.md), the variables in [environment-variables.md](environment-variables.md) and the database plan in [staging-database.md](staging-database.md).

**How facts were checked (2026-11-29):**
- Render: `render.com/docs/free`, `render.com/pricing`, `render.com/docs/regions`, `render.com/docs/postgresql-creating-connecting` and `render.com/docs/build-pipeline`.
- Vercel: Vercel's documentation search for spend management, budgets (`vercel billing budgets`), project pause, cron jobs, function regions and private Blob.
- Anything marked **confirm** was not stated on those pages, or depends on the founder's own plan. It must be read in the founder's dashboard before the step that relies on it. Free tiers change.

## 1. Architecture (recommended: Option A)

```mermaid
flowchart LR
  T[Testers' browsers<br/>staging password] -->|HTTPS| WEB
  subgraph VERCEL[Vercel: founder's existing plan, Frankfurt region fra1]
    WEB[Web project: Next.js<br/>public, buyer and supplier areas]
    ADM[Admin project: same Next.js app<br/>separate vercel.app host]
    API[API project: NestJS as a Vercel Function<br/>staging password on every route]
    CRON[Scheduler project<br/>Vercel Cron to /api/cron<br/>CRON_SECRET bearer token]
    BLOB[(Vercel Blob<br/>private store<br/>read only through the API)]
  end
  subgraph RENDER[Render: Hobby workspace, no payment method]
    PG[(Render PostgreSQL Free<br/>Frankfurt, 1 GB, TLS only<br/>fictional data, expires after 30 days)]
  end
  subgraph GITHUB[GitHub]
    CI[Actions CI<br/>throwaway Postgres, Redis, SeaweedFS]
  end
  WEB -->|/api/v1 rewrite + staging header| API
  ADM -->|/api/v1 rewrite + staging header| API
  API -->|Prisma, sslmode=require| PG
  CRON -->|Prisma, sslmode=require| PG
  API --> BLOB
  API -.->|mail catcher: stored in Postgres,<br/>shown in admin Staging mailbox, never sent| PG
  API -.->|labelled sandbox payment adapter, no provider calls| API
  CI -.->|deploys only after written approval| VERCEL
```

No other platform appears. Email, rate limits, scheduling, analytics, malware scanning (sandbox) and payments (sandbox) all run inside the application and its PostgreSQL database.

## 2. Option A compared with Option B

| | **Option A: Vercel frontend, API and scheduler; Render PostgreSQL** | **Option B: Vercel frontend; Render backend and PostgreSQL** |
|---|---|---|
| Code changes | **None.** The Vercel API entry (`apps/api/api/index.js`, `apps/api/vercel.json`), the cron entry (`apps/worker/api/cron.ts`) and the Blob driver already exist (PR #21). | A Render build or start command (a `render.yaml` blueprint) for the API, and the web rewrite pointed at the Render URL. Small, but new and untested. |
| Scheduler | Vercel Cron (already built). | Still Vercel Cron: Render cron jobs and background workers are not free. |
| Cold starts | Normal Vercel Function cold start (seconds). | A free Render web service **spins down after 15 minutes idle** and takes **about 1 minute** to start again. |
| Monthly limits | Vercel included usage of the founder's plan. | Render: **750 free instance hours per workspace**, then free services are suspended until the next month. |
| Database exposure | The database must accept external connections because Vercel Functions have no fixed IP address. Protected by TLS (`sslmode=require`, plain connections refused), a long random password and the staging guard in front of the API. The IP allowlist cannot be narrowed without a paid Vercel static IP feature (not authorised). | The API could use Render's internal URL, but the Vercel scheduler still connects from outside, so external access stays on. No real gain. |
| Connections | Each function instance opens its own pool. No pooling on Render Free and a **100-connection** limit: set `connection_limit=3` in `DATABASE_URL`. | One long-running process, so a normal pool. |
| Bandwidth | Database traffic from Vercel leaves Render and counts toward Render's **5 GB** included bandwidth (**confirm** in Render's usage page). | API responses also count toward Render bandwidth. |
| Memory | Vercel Function memory per the plan. | **512 MB** for the API process. |
| Where the staging password is checked | Web middleware and API guard (both on Vercel). | Web middleware on Vercel; API guard on Render. Same code. |

**Recommendation: Option A.** It needs no code change, has no 1-minute spin-down, and the scheduler is on Vercel in both options anyway. Put the Vercel Functions in **Frankfurt (fra1)** next to the Render database in **Frankfurt**, the closest Render region to the UAE. Render has no UAE region; Vercel's Dubai region (dxb1) would put the API far from the database.

## 3. Exact resources (Option A)

Nothing below exists yet. Each is created by the founder only after the written staging authorisation (setup guide step 8).

| Platform | Resource | Plan or setting | Purpose |
|---|---|---|---|
| Vercel | Project `marketplace-web` (root `apps/web`) | Founder's existing plan, function region fra1 | Public site, buyer and supplier areas |
| Vercel | Project `marketplace-admin` (root `apps/web`, same build) | Same | Separate admin host (decision 3); no admin registration |
| Vercel | Project `marketplace-api` (root `apps/api`) | Same, fra1 | NestJS API as one function |
| Vercel | Project `marketplace-scheduler` (root `apps/worker`) | Same, fra1 | Vercel Cron calls `/api/cron`; no other route |
| Vercel | One Blob store, **private** | Within plan (**confirm** Blob is included) | Documents and product images; connected to `marketplace-api` only |
| Vercel | Spend management budget, with pause | See section 6 | Cost control |
| Render | Hobby workspace, **no payment method** | USD 0 per month plus compute (none used) | Holds the database |
| Render | One PostgreSQL **Free** instance, region **Frankfurt** | Free (1 GB storage, 256 MB RAM, 100 connections) | Staging database, fictional data only |
| Render | Build pipeline spend limit | USD 0 | Belt and braces; Option A runs no builds on Render |
| GitHub | Existing repository and Actions | Spending limit USD 0 | CI only. No cloud secret is stored in GitHub |

Not created: no Render web service, background worker, cron job or disk; no Vercel domain, Edge Config, KV, Postgres or Marketplace integration.

## 4. Free-tier restrictions that affect staging

**Render PostgreSQL Free** (from `render.com/docs/free`):

| Item | Limit | Effect on staging |
|---|---|---|
| Expiry | **30 days after creation**, then a **14-day grace period**, then the database and its data are **deleted**. Upgrading is manual; there is no automatic upgrade. | Plan in [staging-database.md](staging-database.md): export before day 30, recreate and restore or re-seed. |
| Storage | 1 GB | The full fictional seed is about 0.3 MB as a dump; ample. |
| Memory and compute | 256 MB RAM, shared CPU (**confirm** CPU share) | Slower queries under load; fine for testers. |
| Connections | 100; no connection pooling | `connection_limit=3` per function instance. |
| Backups | **None** ("don't support any form of backups") | Our own `pg_dump` export is the only copy. |
| Instances | One free database per workspace | Replacing it means deleting the old one (founder approval). |
| Regions | Oregon, Ohio, Virginia, Frankfurt, Singapore. **No UAE region.** | Frankfurt. Never say staging data is stored in the UAE. |
| Network | External access open to any IP by default, with valid credentials; TLS required for external connections | Keep the open allowlist (Vercel has no fixed IP); rely on TLS and a strong password. |
| Commercial use | Render's page says free instances are for testing and hobby projects: "Do not use them for production applications" | Staging with fictional data only. Never a production or permanent financial database. |

**Render Hobby workspace without a payment method:** if the workspace exceeds its included **5 GB** bandwidth, Render **suspends all free services until the next month** (no charge). If it exceeds **500 build minutes**, builds are disabled.

**Vercel** (depends on the founder's plan, **confirm** in Settings, Billing):
- **Hobby** is for non-commercial use, and cron jobs there run **at most once every 15 minutes**. `apps/worker/vercel.json` runs the scheduler every minute, which needs Pro. On Hobby, change the schedule to `*/15 * * * *` before deploying (one-line change, needs founder approval). Effect: stock reservations, quote expiries and notifications run up to 15 minutes late. Financial correctness is unchanged because every task is idempotent and leased.
- **Pro:** included usage, then on-demand charges unless a budget pauses the projects (section 6).
- **Private Blob:** **confirm** it is included in the plan and the included storage and transfer.

**GitHub Actions:** private repositories get a monthly allowance of free minutes (**confirm** the figure on the account's billing page). With a USD 0 spending limit, CI stops when the minutes run out; nothing is charged.

## 5. Staging cost estimate

| Item | Expected monthly cost | What could cause a charge | Control |
|---|---|---|---|
| Vercel projects, functions, cron, Blob | **AED 0 beyond the existing subscription**, if usage stays inside the plan's included usage (light testing by a few testers) | Usage above the included amount on a paid plan | Project budget with pause (hard stop of production deployments after detection; see below) |
| Render PostgreSQL Free | AED 0 | None while no payment method is on file | No card on file means Render can only suspend, never bill |
| Render bandwidth and build minutes | AED 0 | Over 5 GB or 500 minutes | Suspension (no card), build spend limit USD 0 |
| GitHub Actions | AED 0 | Minutes above the free allowance | Spending limit USD 0 (CI stops) |
| Email, payments, scanning, analytics, rate limits | AED 0 | None: all run inside the app (mail catcher, sandbox adapters, PostgreSQL) | No external account exists |
| Domain | AED 0 | None: `*.vercel.app` addresses | No purchase authorised |

**Can AED 0 be guaranteed?** On Render and GitHub, yes in practice: with no payment method on Render and a USD 0 limit on GitHub, both stop the service instead of billing. **On a paid Vercel plan it cannot be strictly guaranteed.** Vercel budgets are checked after usage is measured, so a small amount can accrue between crossing the budget and the pause taking effect. Setting the budget to the smallest allowed amount keeps that exposure small but not zero. This is the one limitation the founder asked to have explained before proceeding.

## 6. Spending controls: hard limit, pause or alert

| Control | Where | Type | What happens |
|---|---|---|---|
| Vercel **project budget** with pause (`vercel billing budgets set --project <name> --amount <USD> --pause`) | Vercel team, Settings, Billing, Spend Management, or the CLI; needs the Owner or Billing role | **Pause** | Pauses **that project's production deployments** when the budget is reached. Other projects keep running. |
| Vercel **team budget** with pause | Same | **Pause** | Pauses production deployments of **all** projects in the team. |
| Vercel **product or organisation budget** | Same | **Alert only** | Notifies; cannot pause. |
| Vercel budget notifications | Same | **Alert** | Email and dashboard at 50%, 75% and 100% of the budget. Amounts are whole US dollars per billing cycle. |
| Vercel project pause (`POST /v1/projects/{id}/pause`) | API or dashboard | **Manual hard stop** | Takes the project offline immediately. |
| Render: **no payment method on the workspace** | Render workspace billing | **Hard limit** | Over-use suspends services; nothing can be billed. |
| Render **build pipeline spend limit** USD 0 | Workspace Settings, Build Pipeline | **Hard limit (builds only)** | Builds stop at the included minutes. |
| GitHub Actions spending limit USD 0 | Settings, Billing and plans | **Hard limit** | Workflows stop at the free allowance. |

**Recommended Vercel set-up:** one project budget with pause on each of the four projects (the smallest amount the screen allows), plus a team budget with pause as a backstop. Read the exact amounts available in the founder's dashboard; this session could not see the founder's Vercel team.

## 7. Access control on every staging surface

The founder asked that the staging password protect web, admin, API, storage and scheduler, and that no staging API be exposed without access control.

| Surface | Protection | Code |
|---|---|---|
| Web and admin pages | HTTP Basic staging password on every page (only `/robots.txt` is exempt), then normal sessions | `apps/web/src/middleware.ts`, `apps/web/src/lib/staging-auth.ts` |
| API, **every route** including health, public config, login, sandbox webhooks and file downloads | HTTP Basic staging password checked before anything else (constant-time); the web server adds it to its own API calls | `apps/api/src/common/staging-guard.ts`, `apps/api/src/bootstrap.ts`; test in `apps/api/test/staging-profile.int.test.ts` |
| Storage | Private Blob store: no public URL exists. Files are read only by the API after the staging password, a session and a permission check | `apps/api/src/files/` |
| Scheduler | Vercel Cron cannot send a password, so `/api/cron` requires `Authorization: Bearer <CRON_SECRET>` (at least 32 characters, constant-time) and refuses everything else; the project has no other route | `apps/worker/src/cron.ts` |
| Database | TLS required, long random password, credentials only in the Vercel and Render dashboards | `scripts/staging-db.mjs` refuses non-TLS remote URLs |
| Vercel preview deployments | Turn on Vercel Authentication (Deployment Protection) for previews in each project | Setup guide step 7 |

## 8. Redis-free operation

`REDIS_URL` stays unset. Rate limits and TOTP replay markers use the PostgreSQL table `rate_limit_buckets`; background work uses the PostgreSQL scheduler (`background_tasks` with leases). The full regression run with Redis stopped and `REDIS_URL` removed is recorded in [IMPLEMENTATION_STATUS.md](../IMPLEMENTATION_STATUS.md) under "Founder review 2026-11-29". It covers auth rate limiting, TOTP replay, background tasks, sandbox payment events, reservation, quote and licence expiry, notifications, order completion, refunds and payouts.

## 9. Email

No email provider. `EMAIL_PROVIDER=catcher` stores each rendered email (English and Arabic) for 7 days and shows it in the admin **Staging mailbox**. Email verification, password reset and security notifications work exactly as in production and are tested through the catcher. Nothing is sent from Vercel or Render (Render blocks outbound ports 25, 465 and 587 on free services anyway). **Production email remains a launch blocker.**

## 10. Malware scanning: ClamAV evaluation for production

Staging keeps the labelled sandbox scanner, so only fictional documents may be uploaded. Real confidential documents stay disabled (C-22).

| Question | Finding |
|---|---|
| Memory | ClamAV's daemon loads its full signature database into memory: about **1 to 1.5 GB**, and up to twice that while reloading new signatures unless concurrent reload is turned off (**confirm** against the current ClamAV release). |
| Compute | Scanning a 10 MB upload is quick, but the daemon must be running all the time; a spun-down service cannot answer an upload. |
| Signature updates | `freshclam` downloads updates several times a day from ClamAV's mirror; it needs outbound HTTPS and a place to keep the database. |
| Storage | About 300 to 500 MB of signatures; without a persistent disk they are downloaded again on every restart. |
| Networking | A Render **private service** is reachable only from other Render services, so in Option A (API on Vercel) the scanner would have to be a public web service with its own authentication, or the API would move to Render (Option B). |
| Render Free? | **No.** 512 MB of memory is below what the signatures need, the service spins down after 15 minutes, there is no persistent disk, and private services and disks are paid. |
| What it would need | A paid Render instance with at least 2 GB of memory and a small persistent disk (**confirm** current Render prices), or another approved host. **Needs the founder's approval of the cost before any work.** |

**Recommendation:** decide the production scanner together with the production database host, since both need paid compute. Until then, uploads of real documents stay disabled in every environment.

## 11. Payments

Sandbox only: `PAYMENT_MODE=mock`, labelled in the UI. No Stripe or Mamo account is needed for staging. The sandbox covers the full journey: purchase, refund, dispute and payout. C-23 (corporate bank transfer) and C-24 (multi-seller single payment) stay open as provider questions.

## 12. Deployment configuration (prepared, not applied)

| Project | Root | Install and build | Output and routing | Region | Cron |
|---|---|---|---|---|---|
| `marketplace-web` and `marketplace-admin` | `apps/web` | Next.js defaults (pnpm workspace) | Next.js; `/api/v1/*` rewritten to `API_INTERNAL_ORIGIN` | fra1 | none |
| `marketplace-api` | `apps/api` | `apps/api/vercel.json`: `pnpm install --frozen-lockfile`, build contracts, config, db, then the API | All paths rewritten to the function `apps/api/api/index.js` | fra1 | none |
| `marketplace-scheduler` | `apps/worker` | Worker build | `apps/worker/api/cron.ts`, 60 s maximum duration | fra1 | `apps/worker/vercel.json`: every minute (Pro). Hobby: `*/15 * * * *` |

Migrations are never run by a deployment. The operator runs `node scripts/staging-db.mjs migrate` from a terminal (see [staging-database.md](staging-database.md)).

## 13. Data location wording

Approved wording for staging: "Staging runs on Vercel and Render infrastructure in Frankfurt, Germany, with fictional data only." Never claim that data is stored in the UAE.

## 14. Questions for the founder

1. Which Vercel plan does the team use (Hobby, Pro or Enterprise), and is private Blob included? (Setup guide step 1.)
2. Is the residual Vercel risk in section 5 acceptable, given budgets pause after detection?
3. Approve Option A with Frankfurt as the staging region?
