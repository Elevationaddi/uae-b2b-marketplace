-- Phase 9C: failure and recovery handling. Additive only.
-- 1. Payment events that keep failing to process are counted and set aside after five attempts,
--    so one bad event can never stall the processing of all later events.
-- 2. A failed payout case is linked to the supplier workspace: its payouts stay held until finance
--    resolves the case (for example after the supplier corrects its payout details).
-- 3. Refunds and payouts with the provider for too long without an outcome open a case.
ALTER TYPE "ReconciliationKind" ADD VALUE 'EVENT_PROCESSING_FAILED';
ALTER TYPE "ReconciliationKind" ADD VALUE 'OPERATION_STUCK';

ALTER TABLE "payment_events" ADD COLUMN "attempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "payment_events" ADD COLUMN "last_attempt_at" TIMESTAMPTZ(3);

ALTER TABLE "reconciliation_cases" ADD COLUMN "seller_workspace_id" UUID;
ALTER TABLE "reconciliation_cases" ADD COLUMN "provider_ref" TEXT;
CREATE INDEX "reconciliation_cases_seller_workspace_id_state_idx" ON "reconciliation_cases"("seller_workspace_id", "state");
CREATE INDEX "reconciliation_cases_provider_ref_idx" ON "reconciliation_cases"("provider_ref");
