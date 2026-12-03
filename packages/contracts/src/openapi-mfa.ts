/** Phase 9K: company-user two-step sign-in routes for the generated OpenAPI document. */
import * as admin from './admin';
import * as m from './company-mfa';
import type { CatalogRoute } from './openapi-catalog';

const tag = 'Two-step sign-in';
const recoveryCodes = admin.recoveryCodesResponse;

export const MFA_ROUTES: CatalogRoute[] = [
  {
    method: 'get',
    path: '/me/mfa',
    summary:
      'Two-step sign-in state: enabled, required by role (owner or finance), verified for this session, step-up window',
    tag,
    security: 'company',
    response: m.companyMfaStatus,
  },
  {
    method: 'post',
    path: '/me/mfa/enrolment',
    summary: 'Start enrolment: new TOTP secret (stored encrypted), otpauth URL and QR SVG',
    tag,
    security: 'company',
    response: admin.mfaEnrollStartResponse,
    errors: [409],
  },
  {
    method: 'post',
    path: '/me/mfa/enrolment/confirm',
    summary:
      'Confirm with a first code: turns it on, returns 10 single-use recovery codes once, signs out other sessions, rotates the session token',
    tag,
    security: 'company',
    body: m.companyMfaCodeRequest,
    response: recoveryCodes,
    errors: [409, 422, 429],
  },
  {
    method: 'post',
    path: '/auth/mfa/verify',
    summary:
      'Second sign-in step with a TOTP code or one recovery code (codes are refused twice); rotates the session token',
    tag,
    security: 'company',
    body: admin.mfaVerifyRequest,
    errors: [409, 422, 429],
  },
  {
    method: 'post',
    path: '/me/mfa/reauth',
    summary: 'Step-up: a fresh code allows sensitive actions for 10 minutes',
    tag,
    security: 'company',
    body: m.companyMfaCodeRequest,
    errors: [422, 429],
  },
  {
    method: 'post',
    path: '/me/mfa/recovery-codes',
    summary: 'Replace recovery codes after confirming a current code',
    tag,
    security: 'company',
    body: m.companyMfaCodeRequest,
    response: recoveryCodes,
    errors: [409, 422, 429],
  },
  {
    method: 'post',
    path: '/me/mfa/disable',
    summary:
      'Turn off (refused while an owner or finance role requires it); signs out other sessions',
    tag,
    security: 'company',
    body: m.companyMfaDisableRequest,
    errors: [409, 422, 429],
  },
  {
    method: 'post',
    path: '/memberships/{id}/mfa-reset',
    summary:
      'Owner resets the lost authenticator of a non-owner member of the same workspace (step-up required); member is signed out',
    tag,
    security: 'company',
    body: m.memberMfaResetRequest,
    errors: [404, 409, 422],
  },
  {
    method: 'get',
    path: '/admin/user-mfa-resets',
    summary: 'Company-user authenticator reset requests',
    tag,
    security: 'admin',
    capability: 'admin.users.read',
    response: m.companyMfaResetItem,
    list: true,
  },
  {
    method: 'post',
    path: '/admin/users/{id}/mfa-reset',
    summary:
      'Request a reset of a company user’s lost authenticator after an identity check (a different staff member must approve)',
    tag,
    security: 'admin',
    capability: 'admin.users.mfa_reset_request',
    body: m.companyMfaResetCreateRequest,
    response: m.companyMfaResetItem,
    errors: [404, 409, 422],
  },
  {
    method: 'post',
    path: '/admin/user-mfa-resets/{id}/decide',
    summary:
      'Approve (different staff member, fresh TOTP) or reject; approval clears the authenticator and signs the user out',
    tag,
    security: 'admin',
    capability: 'admin.users.mfa_reset_approve',
    body: m.companyMfaResetDecisionRequest,
    response: m.companyMfaResetItem,
    errors: [404, 409, 422, 429],
  },
];
