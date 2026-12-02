-- Phase 9E (roadmap P2-10): return shipments inside a dispute. Support asks for the goods back,
-- the buyer records the carrier and tracking, the supplier confirms receipt and condition. No money
-- moves here: any refund still goes through the dispute proposal and finance approval. Additive.
CREATE TYPE "ReturnState" AS ENUM ('REQUESTED', 'SHIPPED', 'RECEIVED', 'CANCELLED');

CREATE TABLE "dispute_returns" (
    "id" UUID NOT NULL,
    "dispute_id" UUID NOT NULL,
    "state" "ReturnState" NOT NULL DEFAULT 'REQUESTED',
    "instructions" TEXT NOT NULL,
    "requested_by_id" UUID NOT NULL,
    "carrier" TEXT,
    "tracking_code" TEXT,
    "shipped_at" TIMESTAMPTZ(3),
    "shipped_by_id" UUID,
    "received_at" TIMESTAMPTZ(3),
    "received_by_id" UUID,
    "condition_note" TEXT,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancel_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "dispute_returns_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "dispute_returns_shipped" CHECK ("state" NOT IN ('SHIPPED', 'RECEIVED') OR ("carrier" IS NOT NULL AND "shipped_at" IS NOT NULL)),
    CONSTRAINT "dispute_returns_received" CHECK ("state" <> 'RECEIVED' OR ("received_at" IS NOT NULL AND "condition_note" IS NOT NULL)),
    CONSTRAINT "dispute_returns_cancelled" CHECK ("state" <> 'CANCELLED' OR ("cancelled_at" IS NOT NULL AND "cancel_reason" IS NOT NULL))
);
CREATE UNIQUE INDEX "dispute_returns_dispute_id_key" ON "dispute_returns"("dispute_id");
CREATE INDEX "dispute_returns_state_idx" ON "dispute_returns"("state");
ALTER TABLE "dispute_returns" ADD CONSTRAINT "dispute_returns_dispute_id_fkey" FOREIGN KEY ("dispute_id") REFERENCES "disputes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
