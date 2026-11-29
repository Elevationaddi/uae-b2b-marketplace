/**
 * C-19 / P8-24: company data access (export), closure requests and legal holds. Closure keeps
 * every record (financial and audit retention); deleting personal data after the retention period
 * waits for legal advice and is not automated here.
 */
import { z } from 'zod';
import { isoDateTime, uuid } from './common';

const text = (max: number) => z.string().trim().min(1, 'required').max(max, 'max');

export const CLOSURE_STATES = ['REQUESTED', 'APPROVED', 'REJECTED', 'WITHDRAWN'] as const;
export type ClosureState = (typeof CLOSURE_STATES)[number];
/** Reasons a closure cannot be approved yet, checked by the server when compliance decides. */
export const CLOSURE_BLOCKERS = [
  'legal_hold',
  'orders_in_progress',
  'open_disputes',
  'unsettled_funds',
  'open_rfqs',
  'pending_financial',
] as const;
export type ClosureBlocker = (typeof CLOSURE_BLOCKERS)[number];

export const DATA_RIGHTS_LIMITS = {
  /** Hours a company data export can be downloaded. */
  exportTtlHours: 24,
  /** Exports per company per 24 hours. */
  exportsPerDay: 3,
} as const;

export const closureCreateRequest = z.object({ reason: text(1000) });
export const closureDecisionRequest = z.object({
  approve: z.boolean(),
  reason: text(1000),
});
export const legalHoldCreateRequest = z.object({ reason: text(1000) });
export const legalHoldReleaseRequest = z.object({ reason: text(1000) });

export const closureRequestView = z.object({
  id: uuid,
  state: z.enum(CLOSURE_STATES),
  reason: z.string(),
  created_at: isoDateTime,
  decided_at: isoDateTime.nullable(),
  decision_reason: z.string().nullable(),
});
export const dataExportItem = z.object({
  id: uuid,
  bytes: z.number().int(),
  sha256: z.string(),
  expires_at: isoDateTime,
  downloaded_at: isoDateTime.nullable(),
  created_at: isoDateTime,
  available: z.boolean(),
  mine: z.boolean(),
});
/** What a company owner sees. Legal holds are never disclosed to the company. */
export const companyDataRights = z.object({
  closed_at: isoDateTime.nullable(),
  can_manage: z.boolean(),
  closure: closureRequestView.nullable(),
  exports: z.array(dataExportItem),
});
export const legalHoldView = z.object({
  id: uuid,
  reason: z.string(),
  placed_at: isoDateTime,
  released_at: isoDateTime.nullable(),
  release_reason: z.string().nullable(),
});
export const adminDataRights = z.object({
  company_id: uuid,
  company_name: z.string(),
  closed_at: isoDateTime.nullable(),
  legal_holds: z.array(legalHoldView),
  closure_requests: z.array(closureRequestView),
  /** Blockers that would stop an approval right now. */
  blockers: z.array(z.enum(CLOSURE_BLOCKERS)),
});
export const adminClosureQueueItem = z.object({
  id: uuid,
  company_id: uuid,
  company_name: z.string(),
  reason: z.string(),
  created_at: isoDateTime,
  legal_hold: z.boolean(),
});

export type CompanyDataRights = z.infer<typeof companyDataRights>;
export type AdminDataRights = z.infer<typeof adminDataRights>;
export type AdminClosureQueueItem = z.infer<typeof adminClosureQueueItem>;
export type DataExportItem = z.infer<typeof dataExportItem>;
