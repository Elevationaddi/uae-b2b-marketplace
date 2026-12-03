/** Development-only credentials for seeded accounts. Never used outside development/test. */
export const DEV_PASSWORD = 'DevOnly-Passw0rd!';
/** Fixed base32 TOTP secrets for seeded admins. Development only. */
export const DEV_ADMIN_TOTP: Record<string, string> = {
  'compliance@admin.test': 'JBSWY3DPEHPK3PXPCOMPLIAN',
  'support@admin.test': 'JBSWY3DPEHPK3PXPSUPPORTA',
  'finance@admin.test': 'JBSWY3DPEHPK3PXPFINANCEA',
  'approver@admin.test': 'JBSWY3DPEHPK3PXPAPPROVER',
  'superadmin@admin.test': 'JBSWY3DPEHPK3PXPSUPERADM',
};

/**
 * Phase 9K: fixed base32 TOTP secrets for seeded company owners and finance users, for whom
 * two-step sign-in is mandatory. Development only: the staging seed does not enrol anyone, so
 * testers set up their own authenticator at first sign-in.
 */
export const DEV_COMPANY_TOTP: Record<string, string> = {
  'buyer.owner@falcon-trading.test': 'JBSWY3DPEHPK3PXPFALCONOW',
  'buyer.owner@sahara-hospitality.test': 'JBSWY3DPEHPK3PXPSAHARAOW',
  'seller.owner@desert-pack.test': 'JBSWY3DPEHPK3PXPDESERTOW',
  'seller.finance@desert-pack.test': 'JBSWY3DPEHPK3PXPDESERTFI',
  'dual.owner@oasis-textiles.test': 'JBSWY3DPEHPK3PXPOASISOWN',
  'draft.owner@palm-office.test': 'JBSWY3DPEHPK3PXPPALMOWNR',
  'seller.owner@gulf-weave.test': 'JBSWY3DPEHPK3PXPGULFOWNR',
  'seller.owner@emirates-pantry.test': 'JBSWY3DPEHPK3PXPPANTRYOW',
};
