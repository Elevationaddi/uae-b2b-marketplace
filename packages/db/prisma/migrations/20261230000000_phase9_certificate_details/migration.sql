-- Founder Phase 9 section 7: certificate issue date, product links and expiry reminders (additive).
ALTER TABLE "supplier_certificates"
  ADD COLUMN "issued_on" DATE,
  ADD COLUMN "reminder_stage" SMALLINT NOT NULL DEFAULT 0,
  ADD CONSTRAINT "supplier_certificates_issued_before_expiry"
    CHECK ("issued_on" IS NULL OR "valid_until" IS NULL OR "issued_on" <= "valid_until"),
  ADD CONSTRAINT "supplier_certificates_reminder_stage_range"
    CHECK ("reminder_stage" BETWEEN 0 AND 2);

-- Products a certificate covers (none: the certificate covers the company).
CREATE TABLE "supplier_certificate_products" (
  "certificate_id" UUID NOT NULL,
  "product_id" UUID NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "supplier_certificate_products_pkey" PRIMARY KEY ("certificate_id", "product_id")
);
CREATE INDEX "supplier_certificate_products_product_id_idx" ON "supplier_certificate_products"("product_id");
ALTER TABLE "supplier_certificate_products"
  ADD CONSTRAINT "supplier_certificate_products_certificate_id_fkey"
    FOREIGN KEY ("certificate_id") REFERENCES "supplier_certificates"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "supplier_certificate_products_product_id_fkey"
    FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Expiry reminders scan verified certificates by date.
CREATE INDEX "supplier_certificates_state_valid_until_idx" ON "supplier_certificates"("state", "valid_until");
