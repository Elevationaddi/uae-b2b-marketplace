# Company-user two-step sign-in (Phase 9K, decision P9-23)

**Authorised by:** founder message of 2026-12-03 08:28 UTC, section 2 (Q8). Built on the existing TOTP stack used by platform staff since Phase 1 (A02). No new platform, library or paid service.

## 1. Who must use it

| Person | Two-step sign-in |
| --- | --- |
| Company owner (buyer or supplier workspace) | **Mandatory** |
| Supplier finance role (`FINANCE`) | **Mandatory** |
| Other company members (procurement, sales, warehouse, viewer) | Optional; they can turn it on in Settings |
| Platform staff (all admin roles) | Mandatory, unchanged (A02) |

Buyer workspaces have no separate finance role today (roles: owner, procurement, viewer), so for buyers the rule applies to owners. If a buyer finance role is added later, it must be added to `MFA_REQUIRED_ROLES` in `packages/contracts/src/company-mfa.ts`.

The rule is **per person, not per workspace**: anyone holding an owner or finance role in any active membership must use it everywhere, so switching to another workspace or company does not avoid it. Someone who turned it on voluntarily must also pass it at every sign-in.

## 2. How it is enforced (server side)

`CompanyAuthGuard` (`apps/api/src/auth/guards.ts`) runs on every company endpoint and, on every request:

1. Resolves the session (scope, expiry, idle limit, user status).
2. Works out whether two-step sign-in applies: the user has it enabled, **or** holds an owner or finance role in any active membership (`SessionService.mfaRequiredByRole`, one indexed count query). Because this is read on every request, a role change takes effect on the person's very next request.
3. If it applies and the user has not enrolled: every endpoint except the enrolment, status, `/me` and sign-out endpoints answers **403 `auth.mfa_enrolment_required`**.
4. If it applies and this session has not passed the second step: the same endpoints answer **403 `auth.mfa_required`**.
5. For **sensitive actions** (marked `@SensitiveAction()`): two-step sign-in must be on and the session must have a TOTP confirmation from the last **10 minutes** (sign-in or `POST /me/mfa/reauth`), otherwise **403 `auth.reauth_required`** (or `auth.mfa_enrolment_required` for a member who has not turned it on).

Until the second step is passed, `GET /me` and the sign-in response return **no workspaces** and `can_create_company: false`, so a password alone reveals nothing about the person's companies.

The web app shows the enrolment or code screen in place of any company page (`MfaGate` in `apps/web/src/components/session.tsx`), but this is only the user interface for what the server already refuses.

### Sensitive actions (step-up within 10 minutes)

| Action | Endpoint |
| --- | --- |
| Invite a team member | `POST /workspaces/{id}/invitations` |
| Withdraw an invitation | `DELETE /workspaces/{id}/invitations/{invitationId}` |
| Change a member's role or remove / restore access (includes ownership changes) | `PATCH /memberships/{id}` |
| Reset a member's two-step sign-in | `POST /memberships/{id}/mfa-reset` |
| Request a company data file | `POST /companies/{id}/data-rights/exports` |
| Ask to close the company, or withdraw that request | `POST /companies/{id}/data-rights/closure`, `.../closure/withdraw` |
| Supplier cancels a paid order (full refund to the buyer) | `POST /seller/workspaces/{ws}/orders/{id}/cancel` |
| Turn off two-step sign-in, create new recovery codes | Need a current code in the request itself |
| Change password | Needs the current password (unchanged) |

Payout destination and bank details are held by the licensed payment provider, not by the platform, so there is no platform endpoint to protect for them yet. When the live provider adapter adds supplier payout onboarding, its endpoints must be marked `@SensitiveAction()` (listed in `docs/phase-9/final/remaining-code-work.md`).

## 3. Cryptography and storage

| Control | Implementation |
| --- | --- |
| Algorithm | RFC 6238 TOTP via `otplib` 12: SHA-1, 6 digits, 30-second step, plus or minus one step for clock drift (same as staff) |
| Secret | 160-bit random secret, stored AES-256-GCM encrypted with `MFA_ENCRYPTION_KEY` (`users.mfa_secret_enc`); never returned after enrolment |
| Replay prevention | A code is accepted once per user: the code value is recorded for 120 seconds (`KvStore.setOnce`, Redis or PostgreSQL) and a second use is refused (`auth.mfa_code_invalid`) |
| Recovery codes | 10 codes, 50 bits each, shown once, stored only as SHA-256 hashes, each usable once (atomic update), replaced as a set on regeneration |
| Brute force | `mfa_user` rate limit: 5 attempts per 5 minutes per user (scaled down only in tests), failed attempts audited |
| Session fixation | The session token is rotated when the second step passes and when enrolment completes |
| Session revocation | Enrolment and turning it off sign out every other session; any reset signs out every session of the person; password reset and password change behave as before (all or other sessions revoked) |

## 4. Notifications

Every change sends the bilingual `mfa_changed` email (no codes, secrets or links with tokens) and writes an audit event:

| Change | Email `change` | Audit action |
| --- | --- | --- |
| Turned on | `enabled` | `auth.mfa_enabled` |
| Turned off | `disabled` | `auth.mfa_disabled` |
| New recovery codes | `recovery_codes` | `auth.mfa_recovery_codes_regenerated` |
| Recovery code used to sign in | `recovery_code_used` | `auth.mfa_recovery_code_used` |
| Reset by the company owner | `reset_by_owner` | `auth.mfa_reset_by_owner` |
| Reset by platform staff | `reset_by_platform` | `user.mfa_reset_requested`, `user.mfa_reset_approved` / `rejected` |
| Successful and failed codes, step-up | none | `auth.mfa_verified`, `auth.mfa_failed`, `auth.mfa_reauthenticated` |

Email delivery itself is not live (production email is not connected, Q2); in development and staging these messages go to the local catcher or the staging mailbox.

## 5. Account recovery: so a legitimate business never loses access

The recovery ladder, from fastest to most controlled:

1. **Recovery code.** At the code screen, "Use a recovery code instead". Each of the 10 codes works once; using one sends a notice. The person should then create new codes in Settings.
2. **New phone, old phone still available.** Sign in, Settings > Two-step sign-in: optional members turn it off and on again; owners and finance users create new recovery codes, and ask for a reset (step 3 or 4) to move to a new authenticator. (A direct "move to new authenticator" flow is listed as remaining code work.)
3. **Member lost their phone and codes.** A company **owner** of the same workspace resets it from the Team page ("Reset two-step sign-in", with a reason, after a fresh code of their own). The member is signed out at once and sets up a new authenticator at the next sign-in. An owner can never reset another owner, and cannot reset themselves.
4. **Owner (or a member whose owner is unavailable) lost their phone and codes.** Platform support, with **two different staff members**:
   - The person contacts support from the company's registered contact details.
   - Staff member A (support or compliance) confirms identity and authority by an **independent channel**: a call back to the company phone number on file (not a number given in the request), the trade licence matching the company record, and for owners a check that the requester is the named owner. A records *how* this was confirmed in the request (`verification_note`, required, 10 to 1000 characters) and the reason (Admin > Users > "Company users: lost authenticator").
   - Staff member B (compliance or super-admin, **not** A) reviews the note and approves with **their own fresh TOTP code**, or rejects with a reason. The request expires after 72 hours.
   - On approval the person's authenticator and recovery codes are deleted, every session is ended, an email notice is sent, and the person enrols again at the next sign-in. The password is unchanged and still required.
5. **Password also lost.** The normal password reset email comes first; it never skips the second step.

Every step is audited. Staff can never see or set a person's secret or codes, and no step lets one person alone take over a company account.

## 6. Tests

- Integration (PostgreSQL): `apps/api/test/company-mfa.int.test.ts`, 11 tests: owner held at enrolment on every endpoint; password-only session sees nothing and replayed or wrong codes are refused; recovery codes work once and send a notice; owners cannot turn it off; password reset does not skip it; a role change to FINANCE applies at once and no endpoint or workspace avoids it; optional members pass it at every sign-in once on; step-up after 10 minutes; owner reset (signed out, no cross-company, no self, owners excluded); platform reset with two different staff and the approver's code; requester cannot approve, staff accounts not reachable this way.
- Every other integration test now runs with two-step sign-in on for company owners (the test helper enrols it), so the existing suite exercises the enforced path.
- Browser: `e2e/tests/company-mfa.spec.ts` (new owner enrolment, code and recovery-code sign-in, on all four profiles; optional member turns it on and the owner resets it, desktop Chromium). The seeded owners and finance users sign in with password and code once per run (`e2e/tests/auth.setup.ts`) and sensitive steps in other browser tests take a fresh code (`stepUp`).

## 7. Known limits

- TOTP only: no WebAuthn / passkeys yet (possible later without a new platform; listed as remaining code work).
- Notices are email only and email is not live until Q2 is approved; the audit log and the in-app status are the record meanwhile.
- The platform reset depends on staff following the identity-check procedure; the system enforces two different people and a recorded note, not the quality of the check. The procedure belongs in staff training and the incident runbook.
