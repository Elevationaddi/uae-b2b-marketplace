-- Phase 9G (P9-16): operational alerts raised by the health checks, acknowledged and resolved by
-- staff. Additive only.
CREATE TYPE "AlertSeverity" AS ENUM ('CRITICAL', 'HIGH', 'MEDIUM', 'LOW');
CREATE TYPE "AlertState" AS ENUM ('OPEN', 'ACKNOWLEDGED', 'RESOLVED');

CREATE TABLE "ops_alerts" (
  "id" UUID NOT NULL,
  "key" TEXT NOT NULL,
  "check" TEXT NOT NULL,
  "severity" "AlertSeverity" NOT NULL,
  "state" "AlertState" NOT NULL DEFAULT 'OPEN',
  "title" TEXT NOT NULL,
  "details" JSONB NOT NULL DEFAULT '{}',
  "occurrences" INTEGER NOT NULL DEFAULT 1,
  "first_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_seen_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "acknowledged_by_id" UUID,
  "acknowledged_at" TIMESTAMPTZ(3),
  "resolved_by_id" UUID,
  "resolved_at" TIMESTAMPTZ(3),
  "resolution_note" TEXT,
  "auto_resolved" BOOLEAN NOT NULL DEFAULT false,
  CONSTRAINT "ops_alerts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ops_alerts_ack_complete" CHECK (("acknowledged_at" IS NULL) = ("acknowledged_by_id" IS NULL)),
  CONSTRAINT "ops_alerts_resolved_complete" CHECK (("state" = 'RESOLVED') = ("resolved_at" IS NOT NULL)),
  CONSTRAINT "ops_alerts_manual_resolution" CHECK ("state" <> 'RESOLVED' OR "auto_resolved" OR ("resolved_by_id" IS NOT NULL AND "resolution_note" IS NOT NULL)),
  CONSTRAINT "ops_alerts_occurrences" CHECK ("occurrences" >= 1)
);

-- One live alert per condition; a resolved alert can recur as a new row.
CREATE UNIQUE INDEX "ops_alerts_key_live" ON "ops_alerts"("key") WHERE "state" <> 'RESOLVED';
CREATE INDEX "ops_alerts_state_severity_idx" ON "ops_alerts"("state", "severity");
CREATE INDEX "ops_alerts_last_seen_at_idx" ON "ops_alerts"("last_seen_at");

ALTER TABLE "ops_alerts" ADD CONSTRAINT "ops_alerts_acknowledged_by_id_fkey" FOREIGN KEY ("acknowledged_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ops_alerts" ADD CONSTRAINT "ops_alerts_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
