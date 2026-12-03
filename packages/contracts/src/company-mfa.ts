import { z } from 'zod';
import { uuid } from './common';
import type { MembershipRole } from './permissions';

/**
 * Phase 9K (founder decision Q8, 2026-12-03): company-user two-step sign-in.
 * Mandatory for anyone holding one of these roles in any active membership (buyer or seller
 * workspace); optional for every other company member. Platform staff always need it (A02).
 */
export const MFA_REQUIRED_ROLES = ['OWNER', 'FINANCE'] as const satisfies readonly MembershipRole[];

export function roleRequiresMfa(role: MembershipRole): boolean {
  return (MFA_REQUIRED_ROLES as readonly string[]).includes(role);
}

/** A sensitive action needs a TOTP confirmation no older than this (step-up reauthentication). */
export const COMPANY_REAUTH_WINDOW_MS = 10 * 60_000;

const code = z.string().regex(/^\d{6}$/, 'code');

export const companyMfaStatus = z.object({
  enabled: z.boolean(),
  /** True when a role the user holds makes two-step sign-in mandatory. */
  required: z.boolean(),
  /** This session passed the second step (always false when not enabled). */
  verified: z.boolean(),
  /** Until when sensitive actions are allowed without another code; null when not confirmed. */
  reauth_until: z.string().nullable(),
  recovery_codes_remaining: z.number().int(),
});
export type CompanyMfaStatus = z.infer<typeof companyMfaStatus>;

export const companyMfaCodeRequest = z.object({ code });
export const companyMfaDisableRequest = z.object({ code });

/** Owner resets the authenticator of a non-owner member of their own company. */
export const memberMfaResetRequest = z.object({
  reason: z.string().trim().min(5, 'reason').max(500, 'reason'),
});

/** Platform staff, first person: request a reset after checking the user's identity. */
export const companyMfaResetCreateRequest = z.object({
  reason: z.string().trim().min(5, 'reason').max(500, 'reason'),
  verification_note: z.string().trim().min(10, 'verification_note').max(1000, 'verification_note'),
});
/** Platform staff, second person: decide with a fresh TOTP code of their own. */
export const companyMfaResetDecisionRequest = z
  .object({
    approve: z.boolean(),
    reason: z.string().trim().min(5, 'reason').max(500, 'reason'),
    totp_code: code.optional(),
  })
  .refine((v) => !v.approve || v.totp_code !== undefined, {
    message: 'code',
    path: ['totp_code'],
  });

export const COMPANY_MFA_RESET_STATES = ['PENDING', 'APPROVED', 'REJECTED', 'EXPIRED'] as const;
export const companyMfaResetItem = z.object({
  id: uuid,
  target_user_id: uuid,
  target_email: z.string(),
  requested_by: z.string(),
  requested_by_me: z.boolean(),
  reason: z.string(),
  verification_note: z.string(),
  state: z.enum(COMPANY_MFA_RESET_STATES),
  decided_by: z.string().nullable(),
  decided_at: z.string().nullable(),
  decision_reason: z.string().nullable(),
  expires_at: z.string(),
  created_at: z.string(),
});
export type CompanyMfaResetItem = z.infer<typeof companyMfaResetItem>;
