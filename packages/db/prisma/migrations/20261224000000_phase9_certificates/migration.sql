-- Phase 9D (P1-14): supplier certificates verified by the platform. Additive only.
ALTER TYPE "FilePurpose" ADD VALUE IF NOT EXISTS 'CERTIFICATE';
CREATE TYPE "CertificateState" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED', 'WITHDRAWN');

CREATE TABLE "supplier_certificates" (
    "id" UUID NOT NULL,
    "company_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "issuer" TEXT NOT NULL,
    "number" TEXT,
    "valid_until" DATE,
    "state" "CertificateState" NOT NULL DEFAULT 'PENDING',
    "submitted_by_id" UUID NOT NULL,
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3),
    "decision_reason" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "supplier_certificates_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "supplier_certificates_decided" CHECK (
        ("state" IN ('VERIFIED', 'REJECTED')) = ("decided_by_id" IS NOT NULL AND "decided_at" IS NOT NULL)
        OR ("state" = 'WITHDRAWN' AND "decided_at" IS NOT NULL)
    ),
    CONSTRAINT "supplier_certificates_rejected_reason" CHECK ("state" <> 'REJECTED' OR "decision_reason" IS NOT NULL)
);
CREATE UNIQUE INDEX "supplier_certificates_file_id_key" ON "supplier_certificates"("file_id");
CREATE INDEX "supplier_certificates_company_id_state_idx" ON "supplier_certificates"("company_id", "state");
CREATE INDEX "supplier_certificates_state_created_at_idx" ON "supplier_certificates"("state", "created_at");

ALTER TABLE "supplier_certificates" ADD CONSTRAINT "supplier_certificates_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier_certificates" ADD CONSTRAINT "supplier_certificates_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier_certificates" ADD CONSTRAINT "supplier_certificates_submitted_by_id_fkey" FOREIGN KEY ("submitted_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier_certificates" ADD CONSTRAINT "supplier_certificates_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
