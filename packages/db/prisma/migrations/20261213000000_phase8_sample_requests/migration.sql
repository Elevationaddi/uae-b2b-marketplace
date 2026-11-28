-- Phase 8 (founder FD-13 B): sample requests as an RFQ type; suppliers answer free, paid or
-- unavailable. Additive only.
ALTER TABLE "rfqs" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'STANDARD';
ALTER TABLE "rfqs" ADD CONSTRAINT "rfqs_kind_check" CHECK ("kind" IN ('STANDARD', 'SAMPLE'));

ALTER TABLE "quote_versions" ADD COLUMN "sample_terms" TEXT;
ALTER TABLE "quote_versions" ADD CONSTRAINT "quote_versions_sample_terms_check"
  CHECK ("sample_terms" IS NULL OR "sample_terms" IN ('FREE', 'PAID', 'UNAVAILABLE'));
-- Free and unavailable samples carry no merchandise price; paid samples always do.
ALTER TABLE "quote_versions" ADD CONSTRAINT "quote_versions_sample_price_check"
  CHECK (
    "sample_terms" IS NULL
    OR ("sample_terms" = 'PAID' AND "unit_price_fils" > 0)
    OR ("sample_terms" = 'FREE' AND "unit_price_fils" = 0)
    OR ("sample_terms" = 'UNAVAILABLE' AND "total_fils" = 0)
  );

-- Keep submitted versions immutable including the new sample terms (T23).
CREATE OR REPLACE FUNCTION "quote_versions_immutable"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."state" = 'DRAFT' THEN
    RETURN NEW;
  END IF;
  IF OLD."state" = 'ACCEPTED' THEN
    RAISE EXCEPTION 'quote version % is accepted and immutable', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW."quote_id", NEW."version", NEW."quantity", NEW."unit", NEW."unit_price_fils", NEW."subtotal_fils",
      NEW."shipping_fils", NEW."tax_code", NEW."tax_bps", NEW."tax_fils", NEW."total_fils", NEW."specs",
      NEW."deviations", NEW."lead_days", NEW."delivery_date", NEW."valid_until", NEW."terms", NEW."submitted_at",
      NEW."sample_terms")
     IS DISTINCT FROM
     (OLD."quote_id", OLD."version", OLD."quantity", OLD."unit", OLD."unit_price_fils", OLD."subtotal_fils",
      OLD."shipping_fils", OLD."tax_code", OLD."tax_bps", OLD."tax_fils", OLD."total_fils", OLD."specs",
      OLD."deviations", OLD."lead_days", OLD."delivery_date", OLD."valid_until", OLD."terms", OLD."submitted_at",
      OLD."sample_terms") THEN
    RAISE EXCEPTION 'quote version % is submitted and immutable', OLD."id" USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
