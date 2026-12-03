# Company-user two-step sign-in: implementation report (deliverables 1 and 2)

**Date:** 2026-12-03. **Authorised by:** founder message of 2026-12-03 08:28 UTC, section 2 (Q8). **Decision:** P9-23. **Full technical description:** `docs/security/company-mfa.md`. Built on the TOTP stack staff have used since Phase 1. No new platform, paid service or library.

## 1. Your requirements and how each is met

| Requirement | Implementation | Test evidence |
| --- | --- | --- |
| Mandatory for company owners (buyer and supplier) | Any active OWNER membership makes it required | Integration: owner held at enrolment on every endpoint. Browser: new owner must enrol |
| Mandatory for company finance roles | Any active FINANCE membership makes it required (buyers have no finance role today; the list is one constant if one is added) | Integration: a role change to FINANCE applies on the next request |
| Optional for other members | Members can turn it on in Settings; once on, required at every sign-in | Integration and browser: optional member turns it on |
| Mandatory for staff, unchanged | Existing staff TOTP | Existing staff tests |
| Secure enrolment and verification | Secret shown once during enrolment, confirmed with a code before it is switched on; RFC 6238, 6 digits, 30 seconds, one step of drift | Integration and browser |
| Recovery codes | 10 codes, shown once, stored as SHA-256 hashes, each usable once, regenerated with a current code | Integration: a code works once; browser: recovery-code sign-in |
| Encrypted secrets | AES-256-GCM with `MFA_ENCRYPTION_KEY`; never returned after enrolment | Existing crypto tests plus enrolment tests |
| Replay prevention | Each code accepted once per user (120-second record) | Integration: replayed code refused on another session |
| Secure account recovery | Recovery ladder: recovery code; owner resets a non-owner member of the same workspace; platform support with two different staff members, an independent identity check recorded in a note, and the approver's own code; requests expire after 72 hours | Integration: owner reset rules, platform reset with two staff, requester cannot approve |
| Reset procedures | Owner reset (Team page) and platform reset (Admin > Users) | Browser: owner resets a member who lost their phone |
| Session revocation | Turning on or off ends other sessions; any reset ends all sessions; the token is rotated when the second step passes | Integration and browser: member signed out after reset |
| Notifications of changes | Bilingual email for on, off, new recovery codes, recovery code used, owner reset, platform reset; every change audited | Integration: emails and audit events checked |
| Reauthentication for sensitive actions | A code from the last 10 minutes for team invitations and role changes, member resets, data exports, closure requests, supplier cancellation of a paid order; turning off and new recovery codes need a code in the request | Integration: step-up expires after 10 minutes; browser: step-up before team and data actions |
| Enforced on the server | `CompanyAuthGuard` checks on every company request; the web screens only reflect what the server refuses | Integration: every endpoint refused before the second step |
| No bypass by switching workspace | The rule is per person across all memberships | Integration: no endpoint or workspace avoids it |
| No bypass through another endpoint | Only enrolment, status, `/me` and sign-out are open before the second step; `/me` shows no workspaces until it passes | Integration |
| No bypass by changing role | The role is read on every request; owners cannot turn it off | Integration |
| Recovery process documented | `docs/security/company-mfa.md` section 5 | – |

## 2. Limits

- TOTP only; passkeys could be added later without a new platform (`remaining-code-work.md`).
- Change notices are emails, and production email is not connected (Q2); until then the audit log and the in-app status are the record.
- The platform reset relies on staff carrying out the identity check properly; the system enforces two different people and a recorded note, not the quality of the check. It belongs in staff training.
- Supplier payout-account changes will need step-up when the provider adapter adds them (bank details are held by the provider, not the platform).

## 3. Also in the same pull request

- Outside uptime monitor on GitHub (P9-24, off until you set `MONITOR_URL`), with a token-protected `/api/v1/health/monitor` endpoint. See `docs/operations/monitoring.md`.

## 4. Pull request and CI evidence

| PR | Content | CI | Merged |
| --- | --- | --- | --- |
| [#45](https://github.com/Elevationaddi/uae-b2b-marketplace/pull/45) | Company two-step sign-in, outside monitor, tests, documents | Check "verify", run [47071421021](https://github.com/Elevationaddi/uae-b2b-marketplace/actions/runs/47071421021), passed on c964725 (08:58 to 09:13 UTC) | 2026-12-03, squash commit 6e9e1d2 |
| #46 | Phase 9 verification, final documents, scanner reload setting, one added test | See `docs/testing/test-results.md` | – |

CI of #45: 467 unit and integration tests passed (2 skipped: ClamAV tests that need a real daemon), 0 failed; browser 215 executions passed, 46 skipped by design, 0 failed. New tests: 11 integration tests in `apps/api/test/company-mfa.int.test.ts`, 3 monitor tests in `apps/api/test/health.int.test.ts`, 2 browser scenarios in `e2e/tests/company-mfa.spec.ts`. Every other integration and browser test now runs with two-step sign-in enforced for owners and finance users.
