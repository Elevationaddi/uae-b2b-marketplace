-- Phase 9E: the full made-to-order stage list asked for by the founder (scheduled, started and
-- completed join the existing stages), and the lines and quantities a dispute return covers.
-- Additive only.
ALTER TYPE "ProductionStage" ADD VALUE IF NOT EXISTS 'PRODUCTION_SCHEDULED' BEFORE 'MATERIALS';
ALTER TYPE "ProductionStage" ADD VALUE IF NOT EXISTS 'PRODUCTION_STARTED' AFTER 'MATERIALS';
ALTER TYPE "ProductionStage" ADD VALUE IF NOT EXISTS 'PRODUCTION_COMPLETED' AFTER 'QUALITY_CHECK';

-- [{ "order_line_id": uuid, "quantity": int }], checked by the API against delivered quantities.
ALTER TABLE "dispute_returns" ADD COLUMN "items" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "dispute_returns" ADD COLUMN "reason" TEXT;
