/**
 * Phase 6 routes (customer support, admin support queue, operations overview, scoped report
 * exports) for the generated OpenAPI document.
 */
import { caughtEmailItem, stagingMailboxQuery } from './auth';
import * as al from './alerts';
import * as dr from './data-rights';
import * as o from './operations';
import type { CatalogRoute } from './openapi-catalog';

const W = '/workspaces/{ws}/support';
const member = 'any workspace member (buyer or seller)';
const writer = 'any workspace member except VIEWER';

const customer = (
  method: CatalogRoute['method'],
  p: string,
  summary: string,
  x: Partial<CatalogRoute> = {},
): CatalogRoute => ({
  method,
  path: `${W}${p}`,
  summary,
  tag: 'Support',
  security: 'company',
  errors: [403, 404, 409, 422],
  ...x,
});
const admin = (
  method: CatalogRoute['method'],
  p: string,
  summary: string,
  capability: string,
  x: Partial<CatalogRoute> = {},
): CatalogRoute => ({
  method,
  path: `/admin${p}`,
  summary,
  tag: 'Admin support, overview and exports',
  security: 'admin',
  capability,
  errors: [403, 404, 409, 422],
  ...x,
});

export const OPERATIONS_ROUTES: CatalogRoute[] = [
  admin(
    'get',
    '/alerts',
    'Operational alerts (live by default; most severe first)',
    'admin.alerts.read',
    {
      query: al.alertListQuery,
      response: al.alertItem,
      list: true,
      errors: [403, 422],
    },
  ),
  admin(
    'get',
    '/alerts/summary',
    'Live alerts by severity and time of the last check',
    'admin.alerts.read',
    {
      response: al.alertSummary,
      errors: [403],
    },
  ),
  admin('post', '/alerts/run', 'Run the health checks now (audited)', 'admin.alerts.manage', {
    response: al.alertRunResult,
    errors: [403],
  }),
  admin('post', '/alerts/{id}/acknowledge', 'Acknowledge an open alert', 'admin.alerts.manage', {
    response: al.alertItem,
  }),
  admin('post', '/alerts/{id}/resolve', 'Resolve an alert with a note', 'admin.alerts.manage', {
    body: al.alertResolveRequest,
    response: al.alertItem,
  }),
  customer('get', '', 'Support tickets of this workspace', {
    query: o.supportListQuery,
    response: o.supportTicketSummary,
    list: true,
    capability: member,
    errors: [404, 422, 429],
  }),
  customer('post', '', 'Open a ticket (optionally linked to an own order or RFQ)', {
    body: o.supportCreateRequest,
    response: o.supportTicketDetail,
    capability: writer,
    errors: [403, 404, 409, 422, 429],
  }),
  customer('get', '/{id}', 'Ticket detail with messages', {
    response: o.supportTicketDetail,
    capability: member,
  }),
  customer('post', '/{id}/messages', 'Reply on a live ticket', {
    body: o.supportReplyRequest,
    response: o.supportTicketDetail,
    capability: writer,
    errors: [403, 404, 409, 422, 429],
  }),
  customer('post', '/{id}/close', 'Close the ticket', {
    response: o.supportTicketDetail,
    capability: writer,
  }),
  customer('post', '/{id}/reopen', 'Reopen a resolved ticket', {
    response: o.supportTicketDetail,
    capability: writer,
  }),

  admin(
    'get',
    '/operations/overview',
    'Operations overview (commerce figures need admin.finance.read)',
    'admin.companies.read',
    {
      query: o.overviewQuery,
      response: o.operationsOverview,
      errors: [403, 422],
    },
  ),
  admin(
    'get',
    '/staging/emails',
    'STAGING ONLY (EMAIL_PROVIDER=catcher): emails that would have been sent, kept 7 days; 404 otherwise',
    'admin.support.read',
    { query: stagingMailboxQuery, response: caughtEmailItem, list: true, errors: [403, 404] },
  ),
  admin('get', '/support', 'Support queue', 'admin.support.read', {
    query: o.adminSupportListQuery,
    response: o.supportTicketSummary,
    list: true,
    errors: [403, 422],
  }),
  admin(
    'get',
    '/support/{id}',
    'Ticket detail (limited order details only)',
    'admin.support.read',
    {
      response: o.supportTicketDetail,
    },
  ),
  admin('post', '/support/{id}/assign', 'Take (or take over) a ticket', 'admin.support.manage', {
    response: o.supportTicketDetail,
  }),
  admin('post', '/support/{id}/messages', 'Reply as the assigned agent', 'admin.support.manage', {
    body: o.supportReplyRequest,
    response: o.supportTicketDetail,
  }),
  admin(
    'get',
    '/companies/{id}/support-limit',
    'Open-ticket limit of a company (default 10) and its open tickets',
    'admin.support.read',
    { response: o.supportLimitResponse },
  ),
  admin(
    'post',
    '/companies/{id}/support-limit',
    'Set or clear a company exception to the open-ticket limit (reason, audited)',
    'admin.support.manage',
    { body: o.supportLimitRequest, response: o.supportLimitResponse },
  ),
  admin('post', '/support/{id}/resolve', 'Resolve with an optional note', 'admin.support.manage', {
    body: o.supportResolveRequest,
    response: o.supportTicketDetail,
  }),
  admin(
    'post',
    '/support/{id}/reopen',
    'Reopen a resolved ticket and take it',
    'admin.support.manage',
    {
      response: o.supportTicketDetail,
    },
  ),
  admin('get', '/exports', "The caller's own report exports", 'admin.reports.export', {
    query: o.exportListQuery,
    response: o.exportItem,
    list: true,
    errors: [403, 422],
  }),
  admin(
    'post',
    '/exports',
    'Create a scoped CSV export (reason and TOTP step-up; denied attempts are audited)',
    'admin.reports.export (finance types need admin.finance.read; support may export only assigned disputes and tickets; compliance exports verification cases and company compliance records)',
    { body: o.exportCreateRequest, response: o.exportItem, errors: [403, 422, 429] },
  ),
  admin(
    'get',
    '/exports/{id}/download',
    'Download an export (creator only, before expiry; audited)',
    'admin.reports.export',
    {
      binary: true,
    },
  ),

  // C-19 data rights
  {
    method: 'get',
    path: '/companies/{id}/data-rights',
    summary: 'Company data exports and closure state (owners act; legal holds never shown)',
    tag: 'Data rights',
    security: 'company',
    capability: 'company member',
    response: dr.companyDataRights,
    errors: [404],
  },
  {
    method: 'post',
    path: '/companies/{id}/data-rights/exports',
    summary: 'Prepare a JSON file of the company data (owner; 3 a day; 24 h)',
    tag: 'Data rights',
    security: 'company',
    capability: 'company owner',
    response: dr.companyDataRights,
    errors: [403, 404, 409, 429],
  },
  {
    method: 'get',
    path: '/companies/{id}/data-rights/exports/{exportId}/download',
    summary: 'Download a company data file (the owner who prepared it, within 24 hours; JSON)',
    tag: 'Data rights',
    security: 'company',
    capability: 'company owner who prepared it',
    binary: true,
    errors: [404, 409],
  },
  {
    method: 'post',
    path: '/companies/{id}/data-rights/closure',
    summary: 'Ask to close the company (owner)',
    tag: 'Data rights',
    security: 'company',
    capability: 'company owner',
    body: dr.closureCreateRequest,
    response: dr.companyDataRights,
    errors: [403, 404, 409, 422],
  },
  {
    method: 'post',
    path: '/companies/{id}/data-rights/closure/withdraw',
    summary: 'Withdraw the open closure request (owner)',
    tag: 'Data rights',
    security: 'company',
    capability: 'company owner',
    response: dr.companyDataRights,
    errors: [403, 404, 409],
  },
  admin('get', '/closure-requests', 'Open closure requests', 'admin.data_rights.manage', {
    response: dr.adminClosureQueueItem,
    list: true,
    tag: 'Data rights',
  }),
  admin(
    'get',
    '/companies/{id}/data-rights',
    'Legal holds, closure requests and blockers',
    'admin.data_rights.manage',
    {
      response: dr.adminDataRights,
      tag: 'Data rights',
    },
  ),
  admin(
    'post',
    '/companies/{id}/legal-holds',
    'Place a legal hold (audited)',
    'admin.data_rights.manage',
    {
      body: dr.legalHoldCreateRequest,
      response: dr.adminDataRights,
      tag: 'Data rights',
    },
  ),
  admin(
    'post',
    '/legal-holds/{id}/release',
    'Release a legal hold with a reason',
    'admin.data_rights.manage',
    {
      body: dr.legalHoldReleaseRequest,
      response: dr.adminDataRights,
      tag: 'Data rights',
    },
  ),
  admin(
    'post',
    '/closure-requests/{id}/decide',
    'Approve (if nothing blocks it) or reject a closure',
    'admin.data_rights.manage',
    {
      body: dr.closureDecisionRequest,
      response: dr.adminDataRights,
      tag: 'Data rights',
    },
  ),
];
