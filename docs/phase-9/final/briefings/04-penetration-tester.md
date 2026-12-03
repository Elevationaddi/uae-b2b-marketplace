# Briefing package: independent penetration-testing specialist

> Draft for the founder. **No tester has been appointed or contacted.** Read with [00-common-background.md](00-common-background.md). Testing needs a deployed private staging environment with fictional data only; staging is not deployed yet and needs the founder's written authorisation.

## 1. Purpose

An independent test of the web, API and admin origins before any real company uses the platform, with a written report and a retest of fixes.

## 2. Scope

| Target | Notes |
| --- | --- |
| Web origin (company users, EN/AR) | Registration, sign-in, password reset, company onboarding, catalogue, RFQs, quotes, checkout (sandbox), orders, disputes, messaging, data rights |
| API (`/api/v1`) | OpenAPI document at `docs/api`; session cookies with CSRF; signed webhook endpoint |
| Admin origin (separate) | Staff sign-in with mandatory TOTP and recovery codes; role-based capabilities (compliance, support, finance, finance approver, super-admin); emergency controls |
| File handling | Private storage, signed short-lived download links, malware scanning gateway (if hosted by then) |
| Out of scope | Provider infrastructure (Vercel, Render, GitHub), denial-of-service testing, social engineering, any real payment provider |

Test accounts: fictional companies from the seed (`docs/TEST_ACCOUNTS.md`) plus accounts the tester creates. Staging is protected by a shared password on every API route (staging profile).

## 3. Existing safeguards to verify

- Tenant isolation: every company resource answers 404 to other companies, including files, search, exports and notifications.
- Roles: server-side capability checks on every operation; negative authorisation tests exist in CI.
- Sessions: server-side in PostgreSQL, HttpOnly cookies; other sessions revoked on password reset; users can sign out other sessions.
- Passwords: Argon2id; offline weak-password check; sign-in limits per account and source IP; owner email after repeated failures.
- Admin: mandatory TOTP, single-use codes (replay blocked), recovery codes, dual-controlled authenticator reset, fresh TOTP for sensitive actions.
- Web: nonce-based CSP with `strict-dynamic`, HSTS in production, CSRF tokens with origin checks.
- Money: server-authoritative totals, integer fils, append-only ledger, dual approval for refunds and payouts.
- Webhooks: signature over raw body, quarantine, idempotency.
- Audit log: append-only with a hash chain and checkpoints; least-privilege runtime database role script prepared.
- Production refusal: the API and worker refuse to start in production without required integrations and safe settings.

## 4. Known gaps the tester should be told about

| ID | Gap | Status |
| --- | --- | --- |
| SEC-06 | No two-factor sign-in for company users | Founder decision pending (optional or mandatory for owners and finance) |
| SEC-09 | Database reachable from the internet (Vercel has no fixed outbound IP) | Mitigated by TLS, strong credentials and least-privilege role; architecture limit |
| SEC-05 | Client IP header for rate limits behind Vercel to be verified on staging | Code ready (`CLIENT_IP_HEADER`) |
| SEC-10 | No off-platform alerting | In-app alerts only |
| SEC-14 | Personal data deletion refused until a legal retention schedule exists | By design |

## 5. Questions for the tester

1. Proposed methodology (for example OWASP ASVS level 2 and OWASP API Top 10) and test duration.
2. Whether authenticated testing of each role is included.
3. Retest included, and within what period.
4. How findings are rated and reported; confidentiality of the report.
5. Data handling: confirm only fictional data is used and nothing is retained after the engagement.

## 6. Outstanding decisions (founder)

- Appoint a tester (scope, budget). Pending.
- Authorise private staging deployment (pending her account screenshots and written authorisation).
- Decide SEC-06 (company two-factor sign-in) before the test, so the tested build matches launch.

## 7. Required deliverables

1. Written report with findings rated by severity, reproduction steps and recommendations.
2. Retest letter confirming fixes.
3. Executive summary suitable for the payment provider's due diligence.

## 8. Acceptance requirements

All Critical and High findings fixed and retested, or accepted by the founder in writing with a reason; Medium findings fixed or scheduled with dates; the report and retest are stored outside git (they may describe vulnerabilities) and referenced in `docs/security-review.md`.
