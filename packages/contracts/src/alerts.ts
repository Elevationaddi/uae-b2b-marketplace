/** Phase 9G (P9-16): operational alerts raised by the health checks. */
import { z } from 'zod';
import { isoDateTime, uuid } from './common';

export const ALERT_SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const;
export const ALERT_STATES = ['OPEN', 'ACKNOWLEDGED', 'RESOLVED'] as const;

export const alertItem = z.object({
  id: uuid,
  key: z.string(),
  check: z.string(),
  severity: z.enum(ALERT_SEVERITIES),
  state: z.enum(ALERT_STATES),
  title: z.string(),
  details: z.record(z.string(), z.unknown()),
  occurrences: z.number().int(),
  first_seen_at: isoDateTime,
  last_seen_at: isoDateTime,
  acknowledged_by: z.string().nullable(),
  acknowledged_at: isoDateTime.nullable(),
  resolved_by: z.string().nullable(),
  resolved_at: isoDateTime.nullable(),
  resolution_note: z.string().nullable(),
  auto_resolved: z.boolean(),
  /** Link to the incident procedure for this check (docs/operations/incident-response.md). */
  runbook: z.string(),
});
export const alertListQuery = z.object({
  /** LIVE = open or acknowledged (default). */
  state: z.enum(['LIVE', ...ALERT_STATES]).default('LIVE'),
  cursor: z.string().max(200).optional(),
});
export const alertResolveRequest = z.object({
  note: z.string().trim().min(5, 'min').max(2000, 'max'),
});
export const alertSummary = z.object({
  critical: z.number().int(),
  high: z.number().int(),
  medium: z.number().int(),
  low: z.number().int(),
  last_check_at: isoDateTime.nullable(),
});
export const alertRunResult = z.object({
  findings: z.number().int(),
  opened: z.number().int(),
  refreshed: z.number().int(),
  resolved: z.number().int(),
});

export type AlertItem = z.infer<typeof alertItem>;
export type AlertSummary = z.infer<typeof alertSummary>;
