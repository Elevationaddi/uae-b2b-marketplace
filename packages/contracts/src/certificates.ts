import { z } from 'zod';
import { isoDateTime, uuid } from './common';

/** Phase 9D (P1-14): supplier certificates verified by the platform. */
export const CERTIFICATE_STATES = ['PENDING', 'VERIFIED', 'REJECTED', 'WITHDRAWN'] as const;
export const MAX_CERTIFICATES = 20;
export const MAX_CERTIFICATE_PRODUCTS = 50;
/** Renewal reminder lead time (days before valid_until). */
export const CERTIFICATE_REMINDER_DAYS = 30;

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'format');

export const certificateUploadFields = z.object({
  name: z.string().trim().min(2, 'min').max(120, 'max'),
  issuer: z.string().trim().min(2, 'min').max(120, 'max'),
  number: z
    .string()
    .trim()
    .max(80, 'max')
    .optional()
    .transform((v) => v || null),
  valid_until: isoDay.optional().or(z.literal('').transform(() => undefined)),
  /** Founder Phase 9 section 7: issue date and the products the certificate covers. */
  issued_on: isoDay.optional().or(z.literal('').transform(() => undefined)),
  /** Comma-separated product ids (multipart field); empty: the certificate covers the company. */
  product_ids: z
    .string()
    .max(2000, 'max')
    .optional()
    .transform((v) => [
      ...new Set(
        (v ?? '')
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    ])
    .pipe(z.array(uuid).max(MAX_CERTIFICATE_PRODUCTS, 'max')),
});

export const certificateItem = z.object({
  id: uuid,
  name: z.string(),
  issuer: z.string(),
  number: z.string().nullable(),
  valid_until: z.string().nullable(),
  issued_on: z.string().nullable(),
  /** VERIFIED but past valid_until: the badge is no longer shown. */
  expired: z.boolean(),
  /** valid_until within CERTIFICATE_REMINDER_DAYS (not yet passed). */
  expiring_soon: z.boolean(),
  products: z.array(z.object({ id: uuid, title: z.string() })),
  state: z.enum(CERTIFICATE_STATES),
  decision_reason: z.string().nullable(),
  decided_at: isoDateTime.nullable(),
  file_name: z.string(),
  file_scan: z.string(),
  created_at: isoDateTime,
});

export const adminCertificateItem = certificateItem.extend({
  company_id: uuid,
  company_name: z.string(),
  file_id: uuid,
});

export const adminCertificateListQuery = z.object({
  state: z.enum(CERTIFICATE_STATES).default('PENDING'),
  cursor: z.string().max(200).optional(),
});

export const certificateDecisionRequest = z
  .object({
    decision: z.enum(['VERIFIED', 'REJECTED']),
    reason: z.string().trim().max(500, 'max').optional(),
  })
  .refine((v) => v.decision !== 'REJECTED' || (v.reason && v.reason.length >= 5), {
    message: 'required',
    path: ['reason'],
  });

/** Shown on the public supplier page: verified by the platform, not expired. */
export const verifiedCertificate = z.object({
  name: z.string(),
  issuer: z.string(),
  number: z.string().nullable(),
  valid_until: z.string().nullable(),
  issued_on: z.string().nullable(),
});

export type CertificateItem = z.infer<typeof certificateItem>;
export type AdminCertificateItem = z.infer<typeof adminCertificateItem>;
export type VerifiedCertificate = z.infer<typeof verifiedCertificate>;
