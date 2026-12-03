-- Phase 9K: company-user two-step sign-in (founder decision Q8). Additive only.
ALTER TABLE "sessions" ADD COLUMN "mfa_reauth_at" TIMESTAMPTZ(3);

ALTER TABLE "admin_mfa_resets" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'STAFF';
ALTER TABLE "admin_mfa_resets" ADD COLUMN "verification_note" TEXT;
ALTER TABLE "admin_mfa_resets"
  ADD CONSTRAINT "admin_mfa_resets_kind_check" CHECK ("kind" IN ('STAFF', 'COMPANY'));
