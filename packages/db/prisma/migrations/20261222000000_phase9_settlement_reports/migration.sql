-- Phase 9C (P0-05 part): provider settlement reports and daily reconciliation against the
-- platform's own records. Reports are immutable once imported. Additive only.
ALTER TYPE "ReconciliationKind" ADD VALUE 'REPORT_AMOUNT_DIFFERS';
ALTER TYPE "ReconciliationKind" ADD VALUE 'REPORT_UNKNOWN_REFERENCE';
ALTER TYPE "ReconciliationKind" ADD VALUE 'REPORT_NOT_CONFIRMED';
ALTER TYPE "ReconciliationKind" ADD VALUE 'REPORT_MISSING';

CREATE TYPE "SettlementReportSource" AS ENUM ('SANDBOX', 'UPLOAD');
CREATE TYPE "SettlementLineType" AS ENUM ('PAYMENT', 'REFUND', 'PAYOUT', 'CHARGEBACK', 'CHARGEBACK_REVERSAL', 'FEE');
CREATE TYPE "SettlementLineStatus" AS ENUM ('MATCHED', 'AMOUNT_DIFFERS', 'UNKNOWN_REFERENCE', 'NOT_CONFIRMED', 'MISSING_FROM_REPORT', 'REPORTED_LATER', 'FEE');

CREATE TABLE "settlement_reports" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "report_date" DATE NOT NULL,
    "source" "SettlementReportSource" NOT NULL,
    "file_name" TEXT,
    "imported_by_id" UUID,
    "line_count" INTEGER NOT NULL,
    "matched_count" INTEGER NOT NULL,
    "difference_count" INTEGER NOT NULL,
    "cases_opened" INTEGER NOT NULL,
    "gross_in_fils" BIGINT NOT NULL,
    "gross_out_fils" BIGINT NOT NULL,
    "fees_fils" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "settlement_reports_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "settlement_reports_counts" CHECK ("line_count" >= 0 AND "matched_count" >= 0 AND "difference_count" >= 0 AND "cases_opened" >= 0 AND "gross_in_fils" >= 0 AND "gross_out_fils" >= 0 AND "fees_fils" >= 0)
);
CREATE UNIQUE INDEX "settlement_reports_provider_report_date_key" ON "settlement_reports"("provider", "report_date");

CREATE TABLE "settlement_report_lines" (
    "id" UUID NOT NULL,
    "report_id" UUID NOT NULL,
    "line_no" INTEGER,
    "type" "SettlementLineType" NOT NULL,
    "provider_ref" TEXT NOT NULL,
    "amount_fils" BIGINT NOT NULL,
    "fee_fils" BIGINT NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'AED',
    "occurred_at" TIMESTAMPTZ(3),
    "status" "SettlementLineStatus" NOT NULL,
    "platform_fils" BIGINT,
    "resource_type" TEXT,
    "resource_id" UUID,
    "case_id" UUID,
    CONSTRAINT "settlement_report_lines_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "settlement_report_lines_amounts" CHECK ("amount_fils" >= 0 AND "fee_fils" >= 0 AND "currency" = 'AED')
);
CREATE INDEX "settlement_report_lines_report_id_idx" ON "settlement_report_lines"("report_id");
CREATE INDEX "settlement_report_lines_provider_ref_idx" ON "settlement_report_lines"("provider_ref");

ALTER TABLE "settlement_reports" ADD CONSTRAINT "settlement_reports_imported_by_id_fkey" FOREIGN KEY ("imported_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "settlement_report_lines" ADD CONSTRAINT "settlement_report_lines_report_id_fkey" FOREIGN KEY ("report_id") REFERENCES "settlement_reports"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "settlement_report_lines" ADD CONSTRAINT "settlement_report_lines_case_id_fkey" FOREIGN KEY ("case_id") REFERENCES "reconciliation_cases"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Imported reports are evidence: no updates or deletes of a report; a line's status may only move
-- from MISSING_FROM_REPORT to REPORTED_LATER (with its case link) when a later report includes it.
CREATE FUNCTION settlement_reports_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'settlement reports are immutable';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER settlement_reports_no_change BEFORE UPDATE OR DELETE ON "settlement_reports"
  FOR EACH ROW EXECUTE FUNCTION settlement_reports_immutable();

CREATE FUNCTION settlement_report_lines_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'settlement report lines are immutable';
  END IF;
  IF OLD.status = 'MISSING_FROM_REPORT' AND NEW.status IN ('REPORTED_LATER', 'MISSING_FROM_REPORT')
     AND NEW.report_id = OLD.report_id AND NEW.provider_ref = OLD.provider_ref
     AND NEW.amount_fils = OLD.amount_fils AND NEW.type = OLD.type THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'settlement report lines are immutable';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER settlement_report_lines_no_change BEFORE UPDATE OR DELETE ON "settlement_report_lines"
  FOR EACH ROW EXECUTE FUNCTION settlement_report_lines_guard();
