-- Phase 8 (founder review 2026-11-29): a free sample award (total 0, no order or payment) still
-- gets an auditable fulfilment record: dispatched or ready for collection, then received, or
-- cancelled by the supplier with a reason. Additive only.
CREATE TABLE "sample_fulfilments" (
  "id" UUID NOT NULL,
  "rfq_id" UUID NOT NULL,
  "quote_id" UUID NOT NULL,
  "seller_workspace_id" UUID NOT NULL,
  "buyer_workspace_id" UUID NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'AWAITING_DISPATCH',
  "method" TEXT,
  "carrier" TEXT,
  "tracking_code" TEXT,
  "collection_instructions" TEXT,
  "cancel_reason" TEXT,
  "dispatched_at" TIMESTAMPTZ(3),
  "received_at" TIMESTAMPTZ(3),
  "cancelled_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "sample_fulfilments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sample_fulfilments_state_check" CHECK ("state" IN ('AWAITING_DISPATCH', 'DISPATCHED', 'READY_FOR_COLLECTION', 'RECEIVED', 'CANCELLED')),
  CONSTRAINT "sample_fulfilments_method_check" CHECK ("method" IS NULL OR "method" IN ('DELIVERY', 'COLLECTION')),
  -- Dispatched samples carry a method and time; collection needs instructions; cancelling needs a reason.
  CONSTRAINT "sample_fulfilments_dispatch_check" CHECK ("state" IN ('AWAITING_DISPATCH', 'CANCELLED') OR ("method" IS NOT NULL AND "dispatched_at" IS NOT NULL)),
  CONSTRAINT "sample_fulfilments_collection_check" CHECK ("method" IS DISTINCT FROM 'COLLECTION' OR "collection_instructions" IS NOT NULL),
  CONSTRAINT "sample_fulfilments_received_check" CHECK (("state" = 'RECEIVED') = ("received_at" IS NOT NULL)),
  CONSTRAINT "sample_fulfilments_cancel_check" CHECK (("state" = 'CANCELLED') = ("cancelled_at" IS NOT NULL AND "cancel_reason" IS NOT NULL))
);
CREATE UNIQUE INDEX "sample_fulfilments_rfq_id_key" ON "sample_fulfilments"("rfq_id");
CREATE INDEX "sample_fulfilments_seller_workspace_id_state_idx" ON "sample_fulfilments"("seller_workspace_id", "state");
ALTER TABLE "sample_fulfilments" ADD CONSTRAINT "sample_fulfilments_rfq_id_fkey" FOREIGN KEY ("rfq_id") REFERENCES "rfqs"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "sample_fulfilments" ADD CONSTRAINT "sample_fulfilments_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
