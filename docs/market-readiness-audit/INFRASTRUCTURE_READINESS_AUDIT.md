# Production infrastructure readiness audit

**Audit date:** 2026-11-30, `main` at `194410a`. Nothing was deployed or provisioned. Provider facts were re-read on 2026-11-30 from `render.com/pricing.md`, `render.com/docs/postgresql-backups`, `vercel.com/docs/plans/hobby` and `vercel.com/docs/limits/fair-use-guidelines`; prices are in USD as published and must be re-checked on the day of any decision.

## Verdict

Option A (Vercel for web, admin, API and scheduler; Render PostgreSQL; private Vercel Blob; GitHub CI) is a sound **staging** design and the code for it exists (`apps/api/api/index.js`, `apps/worker/api/cron.ts`, `STORAGE_DRIVER=vercel-blob`, `APP_ENV=staging`). It has **not been deployed or tested on Vercel or Render**, so every Vercel/Render-specific behaviour below is unverified.

For **commercial operation**, the five approved platforms can host almost everything, but three requirements cannot be met at AED 0: a database with point-in-time recovery (paid Render PostgreSQL), a malware scanner with enough memory (paid Render service), and production email delivery (no approved platform sends email). A Vercel plan that permits commercial use and minute-level scheduling is also likely to be required (see section 3).

## 1. Component review

| Component | Current design | Local dev | Private staging | Closed pilot (real businesses) | Full production | Within existing accounts at AED 0? |
|---|---|---|---|---|---|---|
| Frontend hosting | Next.js on Vercel (`apps/web`) | Works | Ready, untested on Vercel | OK | OK | Yes for staging; commercial use needs a plan that permits it |
| Backend hosting | NestJS as one Vercel Function (`apps/api/api/index.js`, `maxDuration: 60`) | Works | Ready, untested; cold starts unmeasured | OK at low volume | Watch function duration and connection counts | Same as above |
| Admin hosting | Same Next.js build on a separate host (A03) | Works (`admin.localhost`) | Ready | OK | OK; a custom admin domain needs a domain | Yes |
| PostgreSQL | Render PostgreSQL Free, Frankfurt | Docker Postgres 16.10 | Acceptable, fictional data only | **Not acceptable** | **Not acceptable** | **No**: Free has "no recovery capabilities" and no logical backups, expires after 30 days |
| Private file storage | Vercel Blob, private, store region fixed at creation (must be `fra1`) | SeaweedFS (S3 API) | Ready, untested | OK with a scanner | OK; Hobby includes 1 GB | Yes within plan limits |
| Background scheduling | Vercel Cron calls `/api/cron` with `CRON_SECRET` (`apps/worker/vercel.json` every minute) | Long-running worker | **Hobby: once a day only and the minute-level file fails to deploy** | Needs minute-level | Needs minute-level | Only on Vercel Pro or with a GitHub Actions schedule (5-minute minimum, delays, uses Actions minutes) |
| Connection management | Prisma pool per function; `connection_limit=3` recommended | Normal pool | OK for testers | Watch the 100-connection limit; no pooler on Render Free | Paid Render plans; consider PgBouncer on Render (paid service) if functions scale out | Partly |
| Rate limiting | PostgreSQL table `rate_limit_buckets` | Tested | Ready | Client IP behind Vercel rewrite **unverified** | Same; no WAF beyond Vercel's | Yes |
| Sessions | PostgreSQL sessions, HttpOnly, Secure in production, admin `SameSite=Strict` | Tested | Ready | OK | OK | Yes |
| Transactional email | Mail catcher (staging); Resend adapter exists but Resend is not approved | Mailpit | Works (admin Staging mailbox) | **Blocked** | **Blocked** | **No** (see section 4) |
| Malware scanning | Sandbox EICAR detector only | Works | Fictional files only | **Blocked** | **Blocked** | **No**: ClamAV needs about 1-1.5 GB RAM; Render Free has 512 MB and spins down |
| Monitoring | `/health`, `/health/ready`, task health on admin overview | Works | Manual checks | Needs alerting | Needs alerting and on-call | Partly (see section 5) |
| Error reporting | Structured pino logs to stdout | Works | Vercel runtime logs (Hobby: 1 hour; Pro: 1 day) | Insufficient | Insufficient | No external tracker allowed; build in-app error capture (P0-10) |
| Logging | pino JSON with request ids, redaction | Works | Vercel logs | Short retention | Need retention for investigations | Render keeps logs 7 days (Hobby workspace) for Render services only |
| Backups | `scripts/staging-db.mjs export` (`pg_dump`) by an operator | Drilled locally | Manual export before day 30 | PITR needed | PITR + off-site logical exports | No at AED 0 |
| Disaster recovery | `pnpm db:restore-check` script; restore drilled locally only | Drilled | Not drilled on Render | Must be drilled | Must be drilled and timed | Needs paid database |
| Scalability | Serverless API and web; single PostgreSQL | - | Fine | Fine at pilot volume | See [SCALABILITY_ASSESSMENT.md](SCALABILITY_ASSESSMENT.md) | - |
| Availability | Vercel multi-region edge; single Render database, no replica | - | Best effort | Single database is a single point of failure | Render high availability is a higher-priced option (confirm) | No |
| Data residency | Vercel `fra1` and Render Frankfurt; Blob `fra1`; **no UAE region** on Render or Vercel Blob | - | Fictional data, acceptable | Needs legal opinion | Needs legal opinion (UAE PDPL cross-border transfer rules; free-zone law if the company is in DIFC or ADGM) | Not a cost question |
| Network security | TLS everywhere; Render database open to all IPs because Vercel functions have no fixed IP | - | Strong password + TLS | Medium risk | Medium risk; Vercel static IPs are a paid feature | No |
| Deployment configuration | `apps/api/vercel.json`, `apps/worker/vercel.json`, environment list in `docs/phase-8/environment-variables.md` | - | Prepared, not applied | - | Needs production profile and separate projects | Yes |
| Environment isolation | `APP_ENV` staging vs production; production refuses sandbox adapters (verified 2026-11-30: production start refused with 13 issues) | - | Separate Vercel projects and database | Separate production projects, database and Blob store | Same | Yes |
| Rollback | Vercel instant rollback to a previous deployment; migrations are forward-only and never run by a deployment | - | Untested | Needs a runbook and a migration rollback policy | Same | Yes |

## 2. Local, staging, pilot, production

| Stage | Purpose | Data | Can it run on existing accounts at AED 0? | What is missing |
|---|---|---|---|---|
| 1. Local development | Build and test | Fictional | **Yes** (verified 2026-11-30) | - |
| 2. Private staging | You and testers try every flow | Fictional only | **Yes on Vercel Pro**; on Vercel Hobby only with a degraded scheduler | Your Vercel plan confirmation, spending controls, written deployment authorisation; first deployment and a restore drill |
| 3. Closed commercial pilot | A few real businesses | Real company documents and personal data; real money only if payments are live | **No** | Paid database with PITR, scanner, email route, legal documents, Vercel plan permitting commercial use, monitoring; plus payment provider if money moves |
| 4. Full production launch | Public | Real | **No** | All of stage 3 plus provider live approval, tax approval, penetration test, runbooks, staff |

## 3. Vercel plan

Your plan is still unknown (no screenshots received). Facts relevant to the decision:
- Cron Jobs: Hobby once a day, Pro and Enterprise once a minute (corrected in PR #29).
- Hobby includes 1,000,000 function invocations, 4 CPU-hours of active CPU, 100 GB fast data transfer, 1 hour of runtime logs and a 300-second function limit per month (from `vercel.com/docs/plans/hobby`, updated 2026-11-12).
- **Commercial use on Hobby:** the Hobby documentation page and the fair-use guidelines read on 2026-11-30 do not state the rule; they point to the Terms of Service, which this session did not read. Vercel has historically limited Hobby to personal, non-commercial use. **Unverified: read the Terms of Service (`vercel.com/legal/terms`, Hobby section) before using Hobby for anything that earns money.** If it is non-commercial only, Vercel Pro (USD 20 per user per month, includes USD 20 of usage credit) is required before the pilot.

## 4. Email within the platform restrictions

No approved platform provides outbound email: Vercel has no email product, Render blocks outbound SMTP ports 25, 465 and 587 on free services, GitHub and the AI tools do not send transactional email. Self-hosting a mail server on Render is technically possible on a paid service but deliverability from cloud IP ranges is poor and it needs a domain with SPF, DKIM and DMARC and constant reputation management; we do not recommend it.

Options for your decision (see [FOUNDER_DECISION_QUESTIONNAIRE.md](FOUNDER_DECISION_QUESTIONNAIRE.md) Q1):
- **A. Send through your company's existing business mailbox over authenticated SMTP** (for example the email service your company already uses for its domain). This is an existing resource, not a new subscription, but it is a sixth platform, so it needs your explicit exception. Code: generalise the existing SMTP adapter (1-2 days). Limits: mailbox sending caps (often a few thousand recipients a day), so suitable for a pilot.
- **B. Approve one transactional email provider as an exception** (Resend adapter already exists; free tiers exist but you have excluded them so far).
- **C. Self-host on a paid Render service** (not recommended).
Without one of these, registration cannot work in production because email verification is mandatory (A07).

## 5. Monitoring and alerting within the restrictions

Possible without new platforms: (a) an in-app error log table written by the API's exception filter and shown in the admin portal; (b) alert emails to on-call staff through whatever email route you choose; (c) a GitHub Actions scheduled uptime check against `/health/ready` that opens a GitHub issue on failure (costs Actions minutes); (d) Vercel's own usage and error dashboards; Vercel log drains require Pro. Estimate 3-4 days (P0-10).

## 6. Proving RPO 15 minutes and RTO 4 hours

Render paid PostgreSQL provides continuous point-in-time recovery: "Render continually backs up paid Render Postgres databases", with a recovery window of the past 3 days on a Hobby workspace and 7 days on a Pro workspace (USD 25 per month). Continuous WAL-based recovery normally gives an RPO of minutes, but Render does not publish an RPO figure, so it must be **measured**:
1. Create the production database on a paid plan (needs your spending approval).
2. Write a timestamped heartbeat row every minute (the `system.heartbeat` task already runs every minute when the scheduler does).
3. Restore to a new instance at a chosen time; check the latest heartbeat is within 15 minutes of the target; run `pnpm db:restore-check` for ledger balance and row counts.
4. Time the whole procedure from incident declaration to the application pointing at the restored database: it must be under 4 hours. Record evidence in the status file.
5. Keep weekly logical exports (Render keeps on-demand exports 7 days) stored in a second location you control, for example a private GitHub release artifact is **not** suitable for personal data; a second private Vercel Blob store is.
6. Repeat quarterly and after major migrations.
