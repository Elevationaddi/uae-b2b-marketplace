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
});
