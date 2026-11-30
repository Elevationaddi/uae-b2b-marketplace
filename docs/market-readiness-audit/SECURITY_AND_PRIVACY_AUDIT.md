# Security and privacy audit

**Audit date:** 2026-11-30, `main` at `194410a`. **Type:** internal code review plus automated checks run on 2026-11-30. **This is not a penetration test.** An independent penetration test on staging is still required (founder decision F12) before real businesses use the platform.

## Automated evidence (2026-11-30)

| Check | Command | Result |
|---|---|---|
| Lint (includes security-relevant rules) | `pnpm lint` | Pass, 0 warnings |
| Type safety (strict) | `pnpm typecheck` | Pass |
| Unit and integration tests incl. negative authorisation | `pnpm test` | 317 passed, 0 failed, 0 skipped |
| Browser tests incl. tenant isolation and role checks | `pnpm test:e2e --project=chromium --project=mobile-360` | 76 passed, 8 skipped by design, 0 failed |
| Production refusal with sandbox adapters | `pnpm check:production-refusal` | 8 of 8 cases refused (API and worker) |
| Production dependency audit | `pnpm audit --prod --audit-level high` | No known vulnerabilities |
| Not run (not configured) | SAST, secret scanning in CI, container scanning, Dependabot, DAST | Missing (`.github` has only `workflows/`) |

## What is implemented well (verified in code)

- **Passwords:** Argon2id, 64 MiB, 3 iterations (`apps/api/src/auth/password.service.ts:8`), rehash on login, timing equaliser for unknown accounts, minimum 12 characters (`packages/contracts/src/common.ts:16`).
- **Sessions:** opaque random tokens, only hashes stored; company sessions 24 h idle / 7 days absolute; admin 30 min idle / 8 h absolute (`session.service.ts:9-12`); HttpOnly; Secure in production builds; admin cookie `SameSite=Strict` on a separate origin.
- **Admin MFA:** mandatory TOTP with AES-256-GCM encrypted secrets and single-use recovery codes; replay markers.
- **Authorisation:** every company endpoint loads the caller's active membership for the workspace and returns 404 for other tenants; capability matrix in `packages/contracts/src/permissions.ts`; database triggers stop cross-tenant product, SKU and storefront rows and stop admins holding company memberships.
- **SQL injection:** Prisma throughout; raw SQL uses tagged templates only (114 uses); no `$queryRawUnsafe` or `$executeRawUnsafe` anywhere.
- **XSS:** React escaping, no `dangerouslySetInnerHTML` in `apps/web/src`; per-request nonce CSP (`apps/web/src/lib/csp.ts`); API responses carry `default-src 'none'`.
- **CSRF:** Origin check per origin plus double-submit token on every unsafe method (`apps/api/src/common/csrf.middleware.ts`).
- **Uploads:** magic-byte type detection (PDF, PNG, JPEG only), size limit, filename sanitisation, images re-encoded with `sharp` with a pixel limit, files private and served only after permission checks, `Cache-Control: private, no-store`.
- **Financial integrity:** balanced ledger enforced by a deferred trigger; append-only ledger, order history and audit log (update, delete and truncate refused by triggers).
- **Secrets:** none in git (only `.env.example`; seeded development credentials in `apps/api/src/cli/seed-secrets.ts` are refused in production, and staging seeding requires a fresh password). Production refuses placeholder or weak secrets.
- **Staging:** HTTP Basic password on every page and API route, scheduler behind `CRON_SECRET`.

## Findings

| ID | Severity | Finding | Location | Evidence | Risk | Remediation | Blocks launch |
|---|---|---|---|---|---|---|---|
| SEC-01 | **High** | No production malware scanner; production refuses to start without one, so all uploads (licences, proofs, attachments, images) are impossible in production | `apps/api/src/files/scanner.service.ts:20` | Throws for `FILE_SCANNER=live` | Without it: either no uploads (no verification) or unscanned malicious files reaching admins and buyers | ClamAV on a paid Render service (about 2 GB RAM) behind an authenticated endpoint, or another approved option; quarantine kept (P0-03) | **Yes** |
| SEC-02 | **High** | Suspended or compliance-restricted suppliers remain payout-eligible | `packages/db/src/financial-policy.ts:217`; `apps/api/src/admin/admin.service.ts:417` | Eligibility never reads company status | Money paid to a supplier under fraud or compliance investigation | Add a company-status blocker (HELD) and re-check at proposal, approval and submission; tests (P0-01) | **Yes** for real money |
| SEC-03 | **High** | No backups or point-in-time recovery for the planned database (Render Free) | Architecture | Render: "does not provide recovery capabilities for databases on the Free compute plan" | Permanent loss of all records | Paid Render PostgreSQL with PITR; drills (P0-04) | **Yes** for real data |
| SEC-04 | Medium | Card chargebacks not modelled | Schema `PaymentState` | No chargeback code | Financial loss, no hold on supplier payout | P0-06 | Yes for card payments |
| SEC-05 | Medium | Client IP used for rate limits is unverified behind Vercel's web-to-API rewrite (`TRUST_PROXY=1`) | `apps/api/src/bootstrap.ts:33`; `apps/web/next.config.mjs:43` | Not tested on Vercel | Either all users share one IP bucket (lockouts) or a spoofed `X-Forwarded-For` bypasses IP limits | Verify on staging which header carries the client IP; set trust hops accordingly; add an integration test (P1-18) | Before pilot |
| SEC-06 | Medium | No optional two-factor sign-in for company users (owners, finance) | `apps/api/src/auth` | Only admins have TOTP | Account takeover of a buyer or supplier owner: orders, refund requests, data export | Optional TOTP for company users, encouraged for owner and finance roles (P1-19) | No, strongly recommended before public launch |
| SEC-07 | Medium | Account-level login limit (10 per 15 min) lets anyone lock out a known email; no alert to the user on repeated failures | `apps/api/src/common/rate-limit.service.ts:9` | Policy `login_account` | Targeted denial of access | Progressive delay instead of hard lock for the account key, notify the user (P2-06) | No |
| SEC-08 | Medium | Audit log is append-only by trigger, but the application connects with the same database owner role that runs migrations, which can disable triggers; no tamper-evident chain or off-site copy | Migrations `20261127200000_phase1_identity_verification:441-450`; `docs/phase-8/production-readiness-checklist.md` ("least-privilege database role" unticked) | One credential for everything | An attacker with the app's database credential could alter history | Separate migration role and least-privilege runtime role; hash-chain audit rows; periodic export (P1-18, P2-07) | Before pilot (role); chain later |
| SEC-09 | Medium | Database reachable from the internet (Render external access open to all IPs because Vercel has no fixed outbound IP) | Architecture (`docs/phase-8/staging-architecture.md` section 2) | By design | Brute force or credential leak exposure | Long random password, TLS required, least-privilege role, credential rotation runbook; Vercel static IPs are a paid feature | No (accepted risk, document) |
| SEC-10 | Medium | No alerting or error tracking; Vercel logs kept 1 hour (Hobby) or 1 day (Pro) | Infrastructure | No alert code | Attacks and failures go unnoticed; evidence lost | In-app error log, alert emails, uptime check (P0-10) | **Yes** before pilot |
| SEC-11 | Medium | Admin MFA cannot be reset without a developer; staff creation needs production database access from a terminal | `apps/api/src/cli/create-admin.ts` | No portal path | Developers holding production credentials is itself a risk; lockouts | Portal staff lifecycle with dual control (P1-10) | Before pilot |
| SEC-12 | Low | Invalid webhook signatures each create a quarantined event and a reconciliation case | `apps/api/src/commerce/payment-webhook.service.ts:60` | Rate-limited at 600/min per IP | Database growth and noise in finance queue | Aggregate invalid attempts per IP per hour | No |
| SEC-13 | Low | No breached or common password check | `packages/contracts/src/common.ts:16` | Length only | Weak but long passwords | Offline common-password list check (no external service) | No |
| SEC-14 | Low | Personal-data deletion is not implemented (deliberately refused until legal approval) | `packages/config/src/env.ts` (`RETENTION_DELETION_ENABLED` refused) | Report-only retention task | PDPL erasure requests cannot be fulfilled | After legal retention schedule (P2-03) | Legal decides |
| SEC-15 | Low | No CI security scanning beyond `pnpm audit` | `.github/workflows/ci.yml` | No Dependabot, no secret scanning config | Late detection of vulnerable dependencies or leaked secrets | Enable GitHub Dependabot alerts and secret scanning (free on GitHub), add CodeQL if available on your plan (P1-20) | No |
| SEC-16 | Info | Backup encryption at rest on Render and Vercel Blob is provider-managed and not verified here | - | Not checked | - | Confirm in provider documentation before pilot | No |
| SEC-17 | Info | No independent penetration test | - | - | Unknown vulnerabilities | External test on staging (one-time cost) | **Yes** before public launch |

No **Critical** finding was identified in the code reviewed. That does not mean none exists: this was a targeted internal review, not exhaustive line-by-line coverage of about 100 API endpoints.

## Privacy

| Topic | Status |
|---|---|
| Data minimisation and access | Private contact details and documents never exposed publicly (A12); admins see reviewer identity only for moderation |
| Company data export | Implemented (C-19) |
| Account closure | Company closure with blockers (open orders, disputes, pending money) |
| Individual data-subject requests | Not implemented as a queue for a single person's data; handled only through company export and support |
| Retention and deletion | Report-only; deletion refused until the legal adviser approves (A13) |
| Cookies | Essential cookies only (session, CSRF, locale); no cookie notice page exists |
| Privacy notice | Missing |
| Cross-border storage | Frankfurt (Vercel and Render); legal opinion needed |
| Backups | Encryption provider-managed; unverified |

## Security work before each stage

- **Private staging:** none blocking (fictional data). Verify SEC-05 on the first deployment.
- **Closed pilot:** SEC-01, SEC-02, SEC-03, SEC-05, SEC-08 (role), SEC-10, SEC-11, plus legal privacy notice.
- **Public launch:** all of the above, SEC-04 if cards are live, SEC-06, SEC-15, SEC-17 independent penetration test with findings fixed or accepted by you.
