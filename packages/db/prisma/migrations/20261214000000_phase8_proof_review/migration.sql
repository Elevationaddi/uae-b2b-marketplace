-- FD-03 / P8-22: review of contested or suspicious proof of delivery (additive).
ALTER TYPE "OrderHoldKind" ADD VALUE IF NOT EXISTS 'PROOF_REVIEW';

ALTER TABLE "disputes" ADD COLUMN "contests_proof" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "disputes" ADD COLUMN "proof_decision" TEXT;
ALTER TABLE "disputes" ADD COLUMN "proof_decision_reason" TEXT;
ALTER TABLE "disputes" ADD COLUMN "proof_decided_at" TIMESTAMPTZ(3);
ALTER TABLE "disputes" ADD COLUMN "proof_decided_by_id" UUID;
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_proof_decision_check"
  CHECK ("proof_decision" IS NULL OR ("contests_proof" AND "proof_decision" IN ('UPHELD', 'REJECTED')
    AND "proof_decided_at" IS NOT NULL AND "proof_decision_reason" IS NOT NULL));

ALTER TABLE "shipments" ADD COLUMN "proof_rejected_at" TIMESTAMPTZ(3);
