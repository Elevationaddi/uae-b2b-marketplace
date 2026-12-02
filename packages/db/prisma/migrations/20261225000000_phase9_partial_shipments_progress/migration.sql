-- Phase 9E (P1-04, P1-05): several shipments per order and production progress updates for
-- made-to-order goods. Additive: the one-shipment-per-order unique index is replaced by a unique
-- (order, position) index; existing shipments become position 1. No rows are changed or removed.
ALTER TYPE "FilePurpose" ADD VALUE IF NOT EXISTS 'PRODUCTION_PHOTO';

ALTER TABLE "shipments" ADD COLUMN "position" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "shipments" ADD CONSTRAINT "shipments_position_positive" CHECK ("position" >= 1);
CREATE UNIQUE INDEX "shipments_order_id_position_key" ON "shipments"("order_id", "position");
DROP INDEX "shipments_order_id_key";

-- A dispute may concern one shipment of a partly shipped order.
ALTER TABLE "disputes" ADD COLUMN "shipment_id" UUID;
ALTER TABLE "disputes" ADD CONSTRAINT "disputes_shipment_id_fkey" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TYPE "ProductionStage" AS ENUM ('MATERIALS', 'IN_PRODUCTION', 'QUALITY_CHECK', 'PACKING', 'READY_TO_SHIP', 'DELAYED');

-- Append-only: updates are never edited or deleted.
CREATE TABLE "order_progress_updates" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "stage" "ProductionStage" NOT NULL,
    "note" TEXT,
    "expected_ready_date" DATE,
    "photo_file_id" UUID,
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "order_progress_updates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_progress_updates_note_length" CHECK ("note" IS NULL OR char_length("note") <= 1000)
);
CREATE INDEX "order_progress_updates_order_id_created_at_idx" ON "order_progress_updates"("order_id", "created_at");
CREATE UNIQUE INDEX "order_progress_updates_photo_file_id_key" ON "order_progress_updates"("photo_file_id");
ALTER TABLE "order_progress_updates" ADD CONSTRAINT "order_progress_updates_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_progress_updates" ADD CONSTRAINT "order_progress_updates_photo_file_id_fkey" FOREIGN KEY ("photo_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "order_progress_updates" ADD CONSTRAINT "order_progress_updates_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
