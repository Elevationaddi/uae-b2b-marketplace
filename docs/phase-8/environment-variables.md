# Environment variable inventory (no secret values)

**Rewritten 2026-11-28 for the Vercel-first plan.** The earlier Azure version is replaced; Azure material is archived in [archive/azure](archive/azure/README.md).

**Source of truth:** `packages/config/src/env.ts` (`rawEnvSchema`, `stagingIssues()`, `productionIssues()`). The API, the worker and the cron entry validate the whole list at start-up and refuse to run if a rule fails. **No secret value appears here or anywhere in git.** Secrets are entered by the founder in the Vercel project settings (Environment Variables, marked Sensitive), never in a file.

Columns:
- **Secret:** yes means it goes into Vercel as a Sensitive variable and is never shared in chat or email.
- **Staging:** the value or rule for `APP_ENV=staging` (fictional data, free tiers, nothing sent, no real money).
- **Production:** the rule production enforces. Production is not authorised yet.

Nothing is deployed. Staging waits for the founder to confirm the Vercel plan, spending controls and deployment authorisation (see [founder-setup-guide.md](founder-setup-guide.md)).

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
| `API_PORT` / `WORKER_HEALTH_PORT` | no | not used on Vercel | not used on Vercel | Local and long-running worker only (defaults 4000 / 4100) |

## Data stores

| Variable | Secret | Staging | Production | Notes |
|---|---|---|---|---|
| `DATABASE_URL` | **yes** | Neon Free pooled connection string, `sslmode=require` | paid database (needs founder approval: 15-minute RPO / 4-hour RTO is not met by a free tier) | Migrations use the direct (non-pooled) string, run once by the operator |
| `REDIS_URL` | **yes** | optional: Upstash Free `rediss://` URL | optional | When unset, rate limits and TOTP replay markers use PostgreSQL (`rate_limit_buckets`). The worker never needs Redis |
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
| `STAGING_ACCESS_USER` | no | default `staging` | not used | HTTP Basic user in front of every web and admin page |
| `STAGING_ACCESS_PASSWORD` | **yes** | required, at least 16 characters | not used | Shared only with the founder's testers |
| `STAGING_ALLOWED_EMAIL_DOMAINS` | no | required, for example `example.test` | not used | Only fictional addresses can register. Public registration stays off |
| `RATE_LIMIT_SCALE` | no | unset | ignored | Development and test only |
| `ADMIN_INITIAL_PASSWORD` | **yes** | one-off, operator's own terminal | one-off | Read only by `pnpm --filter @app/api admin:create`; never stored in Vercel |

## Integrations

| Variable | Secret | Staging | Production | Notes |
|---|---|---|---|---|
| `PAYMENT_MODE` | no | `mock` (labelled sandbox) | `disabled` until live payments are approved | Staging refuses `live`; production refuses `mock` |
| `PSP_API_KEY` / `PSP_WEBHOOK_SECRET` | **yes** | not set | only after Stripe Connect (or Mamo) and live payments are approved | Required when `PAYMENT_MODE=live` |
| `EMAIL_PROVIDER` | no | `catcher` (stored 7 days, shown in the admin Staging mailbox, never sent) | `live` | Production requires `live` because email verification is mandatory |
| `EMAIL_API_KEY` | **yes** | not set | Resend sending key, after the founder approves sending and a domain exists | The Resend adapter is built and tested with a fake transport only |
| `EMAIL_FROM` | no | not set | `no-reply@<domain>` | Required with `live` |
| `SMTP_URL` | no | not used | not used | Local Mailpit only (`smtp-dev`) |
| `FILE_SCANNER` | no | `sandbox-eicar` (labelled; no real confidential uploads) | `live` | No live scanner exists yet (C-22, production blocker) |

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
| `RESERVATION_MINUTES` | no | 15 | 15 | 15 | Stock hold at checkout |
| `QUOTE_PAYMENT_WINDOW_HOURS` | no | 72 | 72 | 72 | Decision 5 |
| `TRADING_ENABLED` | no | false | false | false | Production requires live payments to enable it |
| `FEATURE_REAL_PAYMENTS` | no | false | false (refused if true) | false until approved | Explicit approval flag |
| `FEATURE_SUBSCRIPTIONS` / `FEATURE_MILESTONE_PAYMENTS` | no | false | false | false | Not in scope at launch |
| `RETENTION_DELETION_ENABLED` | no | false | false | false | Refused everywhere until legal approves retention periods |
| `RETENTION_REJECTED_DOCS_DAYS` / `RETENTION_ABANDONED_APPLICATION_DAYS` / `RETENTION_CLOSED_COMPANY_DAYS` | no | 90 / 90 / 180 | same | same until legal sets them | Report-only |

## CI

GitHub Actions uses only the throwaway PostgreSQL, Redis and SeaweedFS service containers defined in `.github/workflows/ci.yml`. No cloud secret is stored in GitHub. Deployment secrets live only in Vercel.
