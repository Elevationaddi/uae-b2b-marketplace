/** Phase 9F (P0-07) legal policy routes for the generated OpenAPI document. */
import type { CatalogRoute } from './openapi-catalog';
import * as p from './policies';

const tag = 'Legal policies';
const admin = (
  method: CatalogRoute['method'],
  path: string,
  summary: string,
  capability: string,
  x: Partial<CatalogRoute> = {},
): CatalogRoute => ({
  method,
  path: `/admin/policies${path}`,
  summary,
  tag,
  security: 'admin',
  capability,
  errors: [403, 404, 409, 422],
  ...x,
});
const manage = 'admin.policies.manage';
const approve = 'admin.policies.approve';

export const POLICY_ROUTES: CatalogRoute[] = [
  {
    method: 'get',
    path: '/legal/policies',
    summary:
      'Policies shown publicly: the version in force, or a labelled draft outside production',
    tag,
    security: 'none',
    response: p.policySummary,
    list: true,
  },
  {
    method: 'get',
    path: '/legal/policies/{kind}',
    summary: 'A policy text (current, or ?version= for an earlier approved version)',
    tag,
    security: 'none',
    response: p.policyView,
    errors: [404, 422],
  },
  {
    method: 'get',
    path: '/me/policies',
    summary: 'Policies the signed-in user must re-accept, and their acceptance history',
    tag,
    security: 'company',
    capability: 'signed-in company user',
    response: p.myPolicies,
  },
  {
    method: 'post',
    path: '/me/policies/accept',
    summary: 'Accept pending policy versions (personal, or for a company the user owns)',
    tag,
    security: 'company',
    capability: 'signed-in company user (company policies: company owner)',
    body: p.policyAcceptRequest,
    response: p.myPolicies,
    errors: [409, 422],
  },
  admin('get', '', 'All policy versions with approval details and acceptance counts', manage, {
    response: p.adminPolicyItem,
    list: true,
  }),
  admin('post', '', 'Create a draft version (never binding until approved)', manage, {
    body: p.policyDraftCreateRequest,
    response: p.adminPolicyItem,
  }),
  admin('get', '/acceptances', 'Acceptance history for a user or a company', manage, {
    query: p.adminAcceptanceQuery,
    response: p.policyAcceptanceItem,
    list: true,
  }),
  admin('get', '/acceptances.csv', 'Acceptance history as CSV (audited)', manage, {
    query: p.adminAcceptanceQuery,
    binary: true,
  }),
  admin('patch', '/{id}', 'Edit a draft (approved text is frozen)', manage, {
    body: p.policyDraftUpdateRequest,
    response: p.adminPolicyItem,
  }),
  admin(
    'post',
    '/{id}/approve',
    "Approve a draft with the legal adviser's sign-off reference, an effective date and a fresh TOTP code",
    approve,
    { body: p.policyApproveRequest, response: p.adminPolicyItem },
  ),
  admin('post', '/{id}/retire', 'Retire an approved version (fresh TOTP code)', approve, {
    body: p.policyRetireRequest,
    response: p.adminPolicyItem,
  }),
];
