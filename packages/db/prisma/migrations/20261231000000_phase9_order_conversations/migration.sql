-- Roadmap P1-16: a conversation can be about one order (additive; no data changes).
ALTER TABLE "conversations"
  ADD COLUMN "order_id" UUID,
  ADD CONSTRAINT "conversations_one_subject" CHECK ("rfq_id" IS NULL OR "order_id" IS NULL),
  ADD CONSTRAINT "conversations_order_id_fkey"
    FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- One conversation per order.
CREATE UNIQUE INDEX "conversations_order_key" ON "conversations" ("order_id") WHERE "order_id" IS NOT NULL;

-- The general (no subject) conversation per buyer/seller pair now also excludes order threads.
-- The replacement index is created before the old one is dropped, so uniqueness never lapses.
CREATE UNIQUE INDEX "conversations_pair_general_subjectless_key" ON "conversations" ("buyer_workspace_id", "seller_workspace_id")
  WHERE "rfq_id" IS NULL AND "order_id" IS NULL;
DROP INDEX "conversations_pair_general_key";
