# Environment variable inventory (no secret values)

**Revised 2026-11-29 for Vercel, GitHub and Render only** (founder message of 2026-11-29 05:39 UTC). Neon, Upstash and Resend are removed: the database is Render PostgreSQL Free, `REDIS_URL` stays unset, and email uses the mail catcher. Azure material is archived in [archive/azure](archive/azure/README.md).

**Source of truth:** `packages/config/src/env.ts` (`rawEnvSchema`, `stagingIssues()`, `productionIssues()`). The API, the worker and the cron entry validate the whole list at start-up and refuse to run if a rule fails. **No secret value appears here or anywhere in git.** Secrets are pasted by the founder from one provider dashboard into another (Render to Vercel or GitHub; Vercel Environment Variables marked Sensitive), never in chat, email or a file.

Columns:
- **Secret:** yes means it goes into Vercel as a Sensitive variable and is never shared in chat or email.
- **Staging:** the value or rule for `APP_ENV=staging` (fictional data, free tiers, nothing sent, no real money).
- **Production:** the rule production enforces. Production is not authorised yet.

Nothing is deployed. Staging waits for the founder's written authorisation (see [founder-setup-guide.md](founder-setup-guide.md), step 8).

## Which project needs what (Option A)

| Vercel project | Needs |
|---|---|
| `marketplace-web`, `marketplace-admin` | Profile and origins, `API_INTERNAL_ORIGIN`, `STAGING_ACCESS_USER`, `STAGING_ACCESS_PASSWORD`, `UPLOAD_MAX_BYTES` |
| `marketplace-api` | Everything below except `CRON_SECRET`; `BLOB_READ_WRITE_TOKEN` is added by Vercel when the private Blob store is connected |
| `marketplace-scheduler` | Profile and origins, `DATABASE_URL`, security, integrations and policy settings (it validates the same environment), `CRON_SECRET`, `BLOB_READ_WRITE_TOKEN` (connect the Blob store to this project too if tasks touch files) |
| GitHub environment `staging` | `STAGING_DATABASE_URL` only (manual "Staging database" workflow) |

## Profile and origins

| Variable | Secret | Staging | Production | Notes |
|---|---|---|---|---|
| `NODE_ENV` | no | `production` | `production` | Vercel sets this for builds |
| `APP_ENV` | no | `staging` | `production` | Staging profile rules (C-20); unset means production when `NODE_ENV=production` |
| `APP_NAME` | no | `Manufacturers Marketplace (staging)` | approved brand | Working title until branding is approved |
| `APP_LOCALE` | no | `en` | `en` | Default UI language; users switch to Arabic |
| `LOG_LEVEL` | no | `info` | `info` | |
| `WEB_ORIGIN` | no | `https://<web-project>.vercel.app` | `https://www.<domain>` | Must be https. No domain purchase is authorised, so staging uses the free `vercel.app` address |
| `ADMIN_ORIGIN` | no | `https://<admin-project>.vercel.app` | `https://admin.<domain>` | Must be a different host from `WEB_ORIGIN` (decision 3) |
| `API_ORIGIN` | no | same as `WEB_ORIGIN` | same as `WEB_ORIGIN` | Browsers reach the API through the web origin's `/api/v1` rewrite |
| `API_INTERNAL_ORIGIN` | no | the API project's `vercel.app` address | API address | Read by the Next.js rewrite **at build time** |
| `TRUST_PROXY` | no | `1` | `1` | One proxy hop (Vercel's edge) |
| `CLIENT_IP_HEADER` | no | unset | unset until confirmed | Phase 9A (SEC-05): `x-real-ip`, `x-vercel-forwarded-for` or `x-forwarded-for`. Set only after the first staging deployment shows which header carries the real client IP through the web-to-API rewrite |
| `API_PORT` / `WORKER_HEALTH_PORT` | no | not used on Vercel | not used on Vercel | Local and long-running worker only (defaults 4000 / 4100) |

## Data stores

| Variable | Secret | Staging | Production | Notes |
|---|---|---|---|---|
| `DATABASE_URL` | **yes** | Render PostgreSQL Free **External Database URL** + `?sslmode=require&connection_limit=3` (Render has no pooling and allows 100 connections) | an approved paid database (15-minute RPO / 4-hour RTO is not met by a free tier) | Migrations are never run by a deployment: the operator runs `scripts/staging-db.mjs migrate` |
| `STAGING_DATABASE_URL` | **yes** | the same External URL + `?sslmode=require`; GitHub environment `staging` secret, or set in the operator's terminal for one command | not used | Read only by `scripts/staging-db.mjs`; never printed |
| `REDIS_URL` | **yes** | **unset** | unset | Rate limits and TOTP replay markers use PostgreSQL (`rate_limit_buckets`); the worker uses the PostgreSQL scheduler. The Redis adapter remains in the code, inactive. CI runs without it |
| `STORAGE_DRIVER` | no | `vercel-blob` | `vercel-blob` or `s3` | C-21 |
| `BLOB_READ_WRITE_TOKEN` | **yes** | added by Vercel when a **private** Blob store is connected to the project | same | Or use `BLOB_STORE_ID` with the project's OIDC token |
| `BLOB_STORE_ID` | no | optional | optional | |
| `STORAGE_ENDPOINT` / `STORAGE_BUCKET` / `STORAGE_MEDIA_BUCKET` / `STORAGE_REGION` | no | not used with Blob | S3 only | Local development uses SeaweedFS |
| `STORAGE_ACCESS_KEY` / `STORAGE_SECRET_KEY` | **yes** | not used with Blob | S3 only | |
| `UPLOAD_MAX_BYTES` | no | default 10 MB | 10 MB | Also read by the web upload form |

## Security

| Variable | Secret | Staging | Production | Notes |
|---|---|---|---|---|
| `SESSION_SECRET` | **yes** | random, at least 32 characters | same rule | Placeholders refused |
| `MFA_ENCRYPTION_KEY` | **yes** | 32 random bytes, base64 | same rule | Encrypts admin TOTP secrets. Rotating it needs re-encryption; keep it unchanged once set |
| `CRON_SECRET` | **yes** | required, at least 32 characters | at least 32 characters | Vercel Cron sends it as a bearer token to `apps/worker/api/cron.ts`; unset means the endpoint refuses every call |
| `STAGING_ACCESS_USER` | no | default `staging` | not used | HTTP Basic user in front of every web, admin and API route |
| `STAGING_ACCESS_PASSWORD` | **yes** | required, at least 16 characters; the **same value** on the web, admin and API projects | not used | The web server sends it on its own API calls. Shared only with the founder's testers |
| `STAGING_SEED_PASSWORD` | **yes** | operator's terminal only, at least 16 characters, for `pnpm db:seed` in staging | not used | Password of the fictional seeded users; never stored in Vercel |
| `STAGING_ALLOWED_EMAIL_DOMAINS` | no | required, for example `example.test` | not used | Only fictional addresses can register. Public registration stays off |
| `RATE_LIMIT_SCALE` | no | unset | ignored | Development and test only |
| `ADMIN_INITIAL_PASSWORD` | **yes** | one-off, operator's own terminal | one-off | Read only by `pnpm --filter @app/api admin:create`; never stored in Vercel |

## Integrations

| Variable | Secret | Staging | Production | Notes |
|---|---|---|---|---|
| `TRADING_MODE` | no | `marketplace` | `marketplace`, or `sourcing_only` for a sourcing pilot (founder decision) | `sourcing_only`: RFQs, quotes and messages only; quote selection creates no order or payment; production requires `PAYMENT_MODE=disabled` |
| `PAYMENT_MODE` | no | `mock` (labelled sandbox) | `disabled` until live payments are approved | Staging refuses `live`; production refuses `mock` |
| `PSP_API_KEY` / `PSP_WEBHOOK_SECRET` | **yes** | not set | only after Stripe Connect (or Mamo) and live payments are approved | Required when `PAYMENT_MODE=live` |
| `EMAIL_PROVIDER` | no | `catcher` (stored 7 days, shown in the admin Staging mailbox, never sent) | `mailbox` (existing business mailbox, P9-21) or `live` | Production requires `mailbox` or `live` because email verification is mandatory. Staging refuses both |
| `EMAIL_API_KEY` | **yes** | not set | provider key, once the founder approves a production email route and a domain exists | No email platform is approved. The Resend adapter stays in the code, inactive and not required. Production email is a launch blocker |
| `EMAIL_FROM` | no | not set | `no-reply@<domain>` | Required with `live` and `mailbox`; with `mailbox` it must be the mailbox address or an alias it may send as |
| `MAILBOX_SMTP_URL` | **yes** | not set | `smtps://user:app-password@host:465` or `smtp://…:587` | Only with `mailbox`. Credentials must be in the URL; plain `smtp://` always upgrades with STARTTLS. See [email-mailbox.md](../phase-9/email-mailbox.md) |
| `FEATURE_REAL_EMAIL` | no | `false` (refused if true) | `true` only after the founder approves the mailbox | Required with `mailbox`; refused with any other provider |
| `SMTP_URL` | no | not used | not used | Local Mailpit only (`smtp-dev`) |
| `FILE_SCANNER` | no | `sandbox-eicar` (labelled; no real confidential uploads) | `live` | The ClamAV adapter and scanning gateway exist (P9-22) but nothing is hosted; hosting the scanner is paid and needs founder approval (C-22 stays a production blocker until then) |
| `CLAMAV_URL` | no | not set | `https://<scanner gateway>` | Required with `live`. `tls://` or private `tcp://` clamd also accepted |
| `CLAMAV_TOKEN` | **yes** | not set | 32+ random characters, same value as the gateway's `SCANNER_TOKEN` | Required with an `https://` gateway |
| `CLAMAV_PRIVATE_NETWORK` | no | `false` | `false` | Set `true` only when clamd is reachable on a private network and `CLAMAV_URL` is `tcp://` |

## Commercial and policy settings

| Variable | Secret | Default | Staging | Production | Notes |
|---|---|---|---|---|---|
| `COMMISSION_BPS` | no | 1000 outside production | `1000` | must be set (`1000`) | Fallback until finance records the first commission policy version (C-05, P8-7) |
| `COMMISSION_NOTICE_DAYS` | no | 30 | 30 | 30 | Supplier notice before a commission change (FD-05) |
| `TAX_STANDARD_BPS` | no | 500 fixture outside production | `500` | must be set | Rate for the STANDARD code; needs the tax adviser |
| `TAX_TREATMENT` | no | `provisional_standard` | `provisional_standard` | must be `supplier_status` | C-08 |
| `TAX_APPROVAL_REFERENCE` | no | unset | unset | required | Reference to the tax adviser's written approval |
| `DISPUTE_WINDOW_DAYS` | no | 14 | 14 | 14 | Founder decision |
| `PAYOUT_WEEKDAY` / `PAYOUT_TIME` | no | 1 / `10:00` | same | same | Monday 10:00 Dubai time; holidays move to the next working day |
| `DATABASE_CAPACITY_MB` | no | 1024 | same | set to the plan's limit | Phase 9G: alert at 80% (high) and 95% (critical) of the database size limit; 0 turns the check off |
| `AUTH_FAILURE_ALERT_PER_HOUR` | no | 50 | same | same | Phase 9G: failed sign-ins per hour that raise an alert (four times this is high severity) |
| `RESERVATION_MINUTES` | no | 15 | 15 | 15 | Stock hold at checkout |
| `QUOTE_PAYMENT_WINDOW_HOURS` | no | 72 | 72 | 72 | Decision 5 |
| `TRADING_ENABLED` | no | false | false | false | Production requires live payments to enable it |
| `FEATURE_REAL_PAYMENTS` | no | false | false (refused if true) | false until approved | Explicit approval flag |
| `FEATURE_SUBSCRIPTIONS` / `FEATURE_MILESTONE_PAYMENTS` | no | false | false | false | Not in scope at launch |
| `RETENTION_DELETION_ENABLED` | no | false | false | false | Refused everywhere until legal approves retention periods |
| `RETENTION_REJECTED_DOCS_DAYS` / `RETENTION_ABANDONED_APPLICATION_DAYS` / `RETENTION_CLOSED_COMPANY_DAYS` | no | 90 / 90 / 180 | same | same until legal sets them | Report-only |

## CI

GitHub Actions CI uses only throwaway PostgreSQL, SeaweedFS and Mailpit containers defined in `.github/workflows/ci.yml`, **without Redis** (the staging configuration). The only secret in GitHub is `STAGING_DATABASE_URL` in the `staging` environment, protected by a required reviewer, for the manual workflow `.github/workflows/staging-db.yml`. Deployment secrets live only in Vercel.
