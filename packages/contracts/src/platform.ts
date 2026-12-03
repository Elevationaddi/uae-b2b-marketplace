import { z } from 'zod';
import { isoDateTime } from './common';

/**
 * Phase 9B emergency controls (kill switches). Each switch pauses one platform function; MAINTENANCE
 * pauses every change made by company users while reading, signing in and out, provider webhooks
 * and scheduled tasks continue. Pausing and resuming need a super-admin, a reason and a fresh TOTP
 * code, and are audited. In-flight handling is documented in docs/phase-9/README.md.
 */
export const PLATFORM_SWITCHES = [
  'MAINTENANCE',
  'REGISTRATION',
  'ONBOARDING',
  'PRODUCT_SUBMISSIONS',
  'CHECKOUT',
  'PAYMENT_INITIATION',
  'PAYOUT_SUBMISSION',
  'REFUND_SUBMISSION',
  'UPLOADS',
] as const;
export type PlatformSwitch = (typeof PLATFORM_SWITCHES)[number];

export const platformSwitchItem = z.object({
  key: z.enum(PLATFORM_SWITCHES),
  paused: z.boolean(),
  reason: z.string().nullable(),
  changed_by: z.string().nullable(),
  changed_at: isoDateTime.nullable(),
});

export const platformSwitchChangeRequest = z.object({
  paused: z.boolean(),
  reason: z.string().trim().min(5, 'min').max(2000),
  totp_code: z.string().regex(/^\d{6}$/, 'code'),
});

/** Public: which functions are paused right now, so screens can explain refusals in advance. */
export const platformStatusResponse = z.object({
  paused: z.array(z.enum(PLATFORM_SWITCHES)),
  /** Founder Phase 9 section 15: `sourcing_only` pilot (no orders or payments on the platform). */
  trading_mode: z.enum(['marketplace', 'sourcing_only']),
});

/**
 * Phase 9B operational settings: limits staff may tune without a deployment, each within fixed
 * bounds, with a reason, a fresh TOTP code and an audit record of the old and new value. A change
 * applies to new work only (new tickets, reservations and quote acceptances); existing deadlines
 * keep the value they were created with. Financial and legal policies (commission, dispute window,
 * VAT, retention) are deliberately not here.
 */
export const OPERATIONAL_SETTINGS = {
  SUPPORT_OPEN_TICKETS_DEFAULT: { min: 1, max: 100, unit: 'tickets' },
  SUPPORT_AUTO_CLOSE_DAYS: { min: 1, max: 60, unit: 'days' },
  QUOTE_PAYMENT_WINDOW_HOURS: { min: 12, max: 336, unit: 'hours' },
  RESERVATION_MINUTES: { min: 5, max: 120, unit: 'minutes' },
} as const;
export type OperationalSettingKey = keyof typeof OPERATIONAL_SETTINGS;
export const OPERATIONAL_SETTING_KEYS = Object.keys(
  OPERATIONAL_SETTINGS,
) as OperationalSettingKey[];

export const operationalSettingItem = z.object({
  key: z.enum(OPERATIONAL_SETTING_KEYS as [OperationalSettingKey, ...OperationalSettingKey[]]),
  value: z.number().int(),
  default_value: z.number().int(),
  min: z.number().int(),
  max: z.number().int(),
  unit: z.enum(['tickets', 'days', 'hours', 'minutes']),
  reason: z.string().nullable(),
  changed_by: z.string().nullable(),
  changed_at: isoDateTime.nullable(),
});

export const operationalSettingChangeRequest = z.object({
  value: z.number().int(),
  reason: z.string().trim().min(5, 'min').max(2000),
  totp_code: z.string().regex(/^\d{6}$/, 'code'),
});
