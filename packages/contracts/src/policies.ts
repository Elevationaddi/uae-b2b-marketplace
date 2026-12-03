/**
 * Phase 9F (roadmap P0-07): versioned legal policies and acceptance records. Policy texts are
 * drafts pending professional UAE legal review until a super-admin approves a version with the
 * adviser's sign-off reference. Drafts are never presented as binding terms, and production refuses
 * registration, company submission and checkout until the required policies are approved.
 */
import { z } from 'zod';
import { isoDateTime, uuid } from './common';

export const POLICY_KINDS = [
  'PLATFORM_TERMS',
  'PRIVACY',
  'BUYER_AGREEMENT',
  'SUPPLIER_AGREEMENT',
  'COMMISSION_FEES',
  'PAYMENT_SETTLEMENT',
  'DELIVERY_FULFILMENT',
  'CANCELLATION_RETURNS',
  'DISPUTE_RESOLUTION',
  'PROHIBITED_PRODUCTS',
  'DATA_RETENTION',
  'COOKIES',
] as const;
export type PolicyKind = (typeof POLICY_KINDS)[number];
export const POLICY_STATES = ['DRAFT', 'APPROVED', 'RETIRED'] as const;
export const POLICY_CONTEXTS = [
  'REGISTRATION',
  'COMPANY_SUBMISSION',
  'CHECKOUT',
  'REACCEPTANCE',
] as const;
export type PolicyContext = (typeof POLICY_CONTEXTS)[number];

/**
 * Which policies a person accepts at each step (provisional mapping, decision P9-15). The data
 * retention policy is published for information and is not accepted separately.
 */
export const REQUIRED_POLICIES = {
  REGISTRATION: ['PLATFORM_TERMS', 'PRIVACY', 'COOKIES'],
  COMPANY_BUYER: ['BUYER_AGREEMENT', 'DISPUTE_RESOLUTION'],
  COMPANY_SELLER: [
    'SUPPLIER_AGREEMENT',
    'COMMISSION_FEES',
    'PAYMENT_SETTLEMENT',
    'DELIVERY_FULFILMENT',
    'PROHIBITED_PRODUCTS',
    'DISPUTE_RESOLUTION',
  ],
  CHECKOUT: [
    'PAYMENT_SETTLEMENT',
    'DELIVERY_FULFILMENT',
    'CANCELLATION_RETURNS',
    'DISPUTE_RESOLUTION',
  ],
} as const satisfies Record<string, readonly PolicyKind[]>;

/** Policies a user accepts personally; the rest are accepted for a company. */
export const USER_POLICY_KINDS: readonly PolicyKind[] = REQUIRED_POLICIES.REGISTRATION;

const policyText = (max: number) => z.string().trim().min(1, 'required').max(max, 'max');

export const policySummary = z.object({
  id: uuid,
  kind: z.enum(POLICY_KINDS),
  version: z.string(),
  state: z.enum(POLICY_STATES),
  title_en: z.string(),
  title_ar: z.string(),
  effective_at: isoDateTime.nullable(),
  /** True only for an approved version in force; a draft is never binding. */
  binding: z.boolean(),
});
export const policyView = policySummary.extend({
  body_en: z.string(),
  body_ar: z.string(),
  change_summary: z.string().nullable(),
  material: z.boolean(),
});
export const policyKindParam = z.enum(POLICY_KINDS);

export const adminPolicyItem = policyView.extend({
  approval_reference: z.string().nullable(),
  approved_at: isoDateTime.nullable(),
  approved_by: z.string().nullable(),
  retired_at: isoDateTime.nullable(),
  created_at: isoDateTime,
  updated_at: isoDateTime,
  acceptances: z.number().int(),
  /** This version is the one in force (approved) or shown (latest draft outside production). */
  current: z.boolean(),
});
export const policyDraftCreateRequest = z.object({
  kind: z.enum(POLICY_KINDS),
  version: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/, 'invalid'),
  title_en: policyText(200),
  title_ar: policyText(200),
  body_en: policyText(200_000),
  body_ar: policyText(200_000),
  change_summary: z.string().trim().max(2000, 'max').optional(),
  material: z.boolean().default(true),
});
export const policyDraftUpdateRequest = policyDraftCreateRequest
  .omit({ kind: true, version: true })
  .partial();
/** Super-admin approval with the legal adviser's sign-off reference and a fresh TOTP code. */
export const policyApproveRequest = z.object({
  effective_at: isoDateTime,
  approval_reference: policyText(200),
  totp_code: z.string().regex(/^\d{6}$/, 'invalid'),
});
export const policyRetireRequest = z.object({
  reason: policyText(1000),
  totp_code: z.string().regex(/^\d{6}$/, 'invalid'),
});

export const policyAcceptanceItem = z.object({
  id: uuid,
  kind: z.enum(POLICY_KINDS),
  version: z.string(),
  version_state: z.enum(POLICY_STATES),
  context: z.enum(POLICY_CONTEXTS),
  company_id: uuid.nullable(),
  company_name: z.string().nullable(),
  user_email: z.string().nullable(),
  accepted_at: isoDateTime,
});
export const adminAcceptanceQuery = z
  .object({
    user_id: uuid.optional(),
    company_id: uuid.optional(),
    cursor: z.string().max(200).optional(),
  })
  .refine((v) => !!v.user_id || !!v.company_id, { path: ['user_id'], message: 'required' });

/** The signed-in user's view: policies to (re)accept and their acceptance history. */
export const myPolicies = z.object({
  pending: z.array(
    policySummary.extend({ company_id: uuid.nullable(), company_name: z.string().nullable() }),
  ),
  history: z.array(policyAcceptanceItem),
});
export const policyAcceptRequest = z.object({
  /** Current version ids being accepted (for company policies, the company is implied). */
  items: z
    .array(z.object({ policy_version_id: uuid, company_id: uuid.optional() }))
    .min(1, 'required')
    .max(30, 'max'),
});

export type PolicySummary = z.infer<typeof policySummary>;
export type PolicyView = z.infer<typeof policyView>;
export type AdminPolicyItem = z.infer<typeof adminPolicyItem>;
export type PolicyAcceptanceItem = z.infer<typeof policyAcceptanceItem>;
export type MyPolicies = z.infer<typeof myPolicies>;
