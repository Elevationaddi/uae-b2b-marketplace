-- Phase 9F (roadmap P0-07): versioned legal policies and acceptance records. Drafts can be edited;
-- an approved version is frozen (only retiring it is allowed). Acceptances are append-only and
-- record the state of the version accepted, so acceptance of an unapproved draft (development and
-- staging only) can never be mistaken for acceptance of binding terms. Additive only.
CREATE TYPE "PolicyKind" AS ENUM (
  'PLATFORM_TERMS', 'PRIVACY', 'BUYER_AGREEMENT', 'SUPPLIER_AGREEMENT', 'COMMISSION_FEES',
  'PAYMENT_SETTLEMENT', 'DELIVERY_FULFILMENT', 'CANCELLATION_RETURNS', 'DISPUTE_RESOLUTION',
  'PROHIBITED_PRODUCTS', 'DATA_RETENTION', 'COOKIES'
);
CREATE TYPE "PolicyState" AS ENUM ('DRAFT', 'APPROVED', 'RETIRED');

CREATE TABLE "policy_versions" (
    "id" UUID NOT NULL,
    "kind" "PolicyKind" NOT NULL,
    "version" TEXT NOT NULL,
    "state" "PolicyState" NOT NULL DEFAULT 'DRAFT',
    "title_en" TEXT NOT NULL,
    "title_ar" TEXT NOT NULL,
    "body_en" TEXT NOT NULL,
    "body_ar" TEXT NOT NULL,
    "change_summary" TEXT,
    "material" BOOLEAN NOT NULL DEFAULT true,
    "effective_at" TIMESTAMPTZ(3),
    "approval_reference" TEXT,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(3),
    "retired_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "policy_versions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "policy_versions_approved" CHECK (
        "state" = 'DRAFT' OR ("approved_by_id" IS NOT NULL AND "approved_at" IS NOT NULL
          AND "approval_reference" IS NOT NULL AND "effective_at" IS NOT NULL)
    ),
    CONSTRAINT "policy_versions_retired" CHECK ("state" <> 'RETIRED' OR "retired_at" IS NOT NULL),
    CONSTRAINT "policy_versions_body_length" CHECK (char_length("body_en") <= 200000 AND char_length("body_ar") <= 200000)
);
CREATE UNIQUE INDEX "policy_versions_kind_version_key" ON "policy_versions"("kind", "version");
CREATE INDEX "policy_versions_kind_state_effective_at_idx" ON "policy_versions"("kind", "state", "effective_at");
ALTER TABLE "policy_versions" ADD CONSTRAINT "policy_versions_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "policy_versions" ADD CONSTRAINT "policy_versions_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Approved text never changes: only APPROVED -> RETIRED (and its timestamp) is allowed.
CREATE FUNCTION "policy_versions_freeze"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."state" <> 'DRAFT' THEN RAISE EXCEPTION 'approved policy versions cannot be deleted'; END IF;
    RETURN OLD;
  END IF;
  IF OLD."state" = 'RETIRED' THEN RAISE EXCEPTION 'retired policy versions are frozen'; END IF;
  IF OLD."state" = 'APPROVED' AND (
       NEW."state" <> 'RETIRED' OR NEW."body_en" <> OLD."body_en" OR NEW."body_ar" <> OLD."body_ar"
       OR NEW."title_en" <> OLD."title_en" OR NEW."title_ar" <> OLD."title_ar"
       OR NEW."version" <> OLD."version" OR NEW."kind" <> OLD."kind"
       OR NEW."effective_at" IS DISTINCT FROM OLD."effective_at"
       OR NEW."approval_reference" IS DISTINCT FROM OLD."approval_reference"
       OR NEW."material" <> OLD."material") THEN
    RAISE EXCEPTION 'approved policy versions are frozen';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER "policy_versions_freeze" BEFORE UPDATE OR DELETE ON "policy_versions"
  FOR EACH ROW EXECUTE FUNCTION "policy_versions_freeze"();

CREATE TABLE "policy_acceptances" (
    "id" UUID NOT NULL,
    "policy_version_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "company_id" UUID,
    "context" TEXT NOT NULL,
    "version_state" "PolicyState" NOT NULL,
    "accepted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ip" TEXT,
    CONSTRAINT "policy_acceptances_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "policy_acceptances_context" CHECK ("context" IN ('REGISTRATION', 'COMPANY_SUBMISSION', 'CHECKOUT', 'REACCEPTANCE'))
);
CREATE INDEX "policy_acceptances_user_id_accepted_at_idx" ON "policy_acceptances"("user_id", "accepted_at");
CREATE INDEX "policy_acceptances_company_id_accepted_at_idx" ON "policy_acceptances"("company_id", "accepted_at");
CREATE INDEX "policy_acceptances_policy_version_id_idx" ON "policy_acceptances"("policy_version_id");
ALTER TABLE "policy_acceptances" ADD CONSTRAINT "policy_acceptances_policy_version_id_fkey" FOREIGN KEY ("policy_version_id") REFERENCES "policy_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "policy_acceptances" ADD CONSTRAINT "policy_acceptances_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "policy_acceptances" ADD CONSTRAINT "policy_acceptances_company_id_fkey" FOREIGN KEY ("company_id") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TRIGGER "policy_acceptances_append_only" BEFORE UPDATE OR DELETE ON "policy_acceptances"
  FOR EACH ROW EXECUTE FUNCTION "reject_mutation"();
