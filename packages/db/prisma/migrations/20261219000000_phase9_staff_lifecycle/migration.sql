-- Phase 9B: staff lifecycle in the admin portal (audit SEC-11 / roadmap P1-10). Staff are invited
-- by a super-admin (one-time invitation token, password set by the invitee, TOTP enrolment forced
-- at first sign-in). A lost authenticator is recovered by a reset that one super-admin requests and
-- a different super-admin approves with a fresh TOTP code (never the target, never the requester);
-- the target must enrol again after signing in with their password. Additive only.
ALTER TYPE "TokenPurpose" ADD VALUE 'ADMIN_INVITE';

CREATE TABLE "admin_mfa_resets" (
  "id" UUID NOT NULL,
  "target_user_id" UUID NOT NULL,
  "requested_by_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'PENDING',
  "decided_by_id" UUID,
  "decided_at" TIMESTAMPTZ(3),
  "decision_reason" TEXT,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_mfa_resets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "admin_mfa_resets_state" CHECK ("state" IN ('PENDING', 'APPROVED', 'REJECTED')),
  CONSTRAINT "admin_mfa_resets_not_self" CHECK ("requested_by_id" <> "target_user_id"),
  CONSTRAINT "admin_mfa_resets_dual" CHECK (
    "decided_by_id" IS NULL OR ("decided_by_id" <> "requested_by_id" AND "decided_by_id" <> "target_user_id")
  )
);
CREATE INDEX "admin_mfa_resets_target_user_id_state_idx" ON "admin_mfa_resets"("target_user_id", "state");
-- At most one pending reset per staff member.
CREATE UNIQUE INDEX "admin_mfa_resets_one_pending" ON "admin_mfa_resets"("target_user_id")
  WHERE "state" = 'PENDING';
ALTER TABLE "admin_mfa_resets" ADD CONSTRAINT "admin_mfa_resets_target_user_id_fkey"
  FOREIGN KEY ("target_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "admin_mfa_resets" ADD CONSTRAINT "admin_mfa_resets_requested_by_id_fkey"
  FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "admin_mfa_resets" ADD CONSTRAINT "admin_mfa_resets_decided_by_id_fkey"
  FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
