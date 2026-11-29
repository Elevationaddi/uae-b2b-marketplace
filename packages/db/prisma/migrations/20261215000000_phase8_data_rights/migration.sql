-- C-19 / P8-24: company data export, closure requests and legal holds (additive).
ALTER TYPE "SuspensionKind" ADD VALUE IF NOT EXISTS 'CLOSED';

ALTER TABLE "companies" ADD COLUMN "closed_at" TIMESTAMPTZ(3);

CREATE TABLE "company_legal_holds" (
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "placed_by_id" UUID NOT NULL,
  "placed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "released_by_id" UUID,
  "released_at" TIMESTAMPTZ(3),
  "release_reason" TEXT,
  CONSTRAINT "company_legal_holds_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "company_legal_holds_release_check"
    CHECK (("released_at" IS NULL) = ("release_reason" IS NULL) AND ("released_at" IS NULL) = ("released_by_id" IS NULL))
);
CREATE INDEX "company_legal_holds_company_id_idx" ON "company_legal_holds"("company_id");
ALTER TABLE "company_legal_holds" ADD CONSTRAINT "company_legal_holds_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "company_closure_requests" (
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "requested_by_id" UUID NOT NULL,
  "reason" TEXT NOT NULL,
  "state" TEXT NOT NULL DEFAULT 'REQUESTED',
  "decided_by_id" UUID,
  "decided_at" TIMESTAMPTZ(3),
  "decision_reason" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "company_closure_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "company_closure_requests_state_check"
    CHECK ("state" IN ('REQUESTED', 'APPROVED', 'REJECTED', 'WITHDRAWN')),
  CONSTRAINT "company_closure_requests_decision_check"
    CHECK (("state" = 'REQUESTED') = ("decided_at" IS NULL))
);
CREATE INDEX "company_closure_requests_company_id_idx" ON "company_closure_requests"("company_id");
-- At most one open request per company.
CREATE UNIQUE INDEX "company_closure_requests_one_open"
  ON "company_closure_requests"("company_id") WHERE "state" = 'REQUESTED';
ALTER TABLE "company_closure_requests" ADD CONSTRAINT "company_closure_requests_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "company_data_exports" (
  "id" UUID NOT NULL,
  "company_id" UUID NOT NULL,
  "requested_by_id" UUID NOT NULL,
  "content" BYTEA,
  "sha256" TEXT NOT NULL,
  "bytes" INTEGER NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "downloaded_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "company_data_exports_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "company_data_exports_company_id_created_at_idx" ON "company_data_exports"("company_id", "created_at");
ALTER TABLE "company_data_exports" ADD CONSTRAINT "company_data_exports_company_id_fkey"
  FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
