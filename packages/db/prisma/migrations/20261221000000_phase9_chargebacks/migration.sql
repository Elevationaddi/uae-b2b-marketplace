-- Phase 9C (P0-06): chargebacks from the payment provider (sandbox events only) and recovery of
-- amounts already paid out to a supplier. Additive only.
CREATE TYPE "ChargebackState" AS ENUM ('OPEN', 'WON', 'LOST');
CREATE TYPE "SupplierRecoveryState" AS ENUM ('OPEN', 'RECOVERED', 'RECOVERED_EXTERNALLY', 'WRITTEN_OFF');

CREATE SEQUENCE "chargeback_number_seq";
CREATE SEQUENCE "supplier_recovery_number_seq";

CREATE TABLE "chargebacks" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "payment_id" UUID NOT NULL,
    "checkout_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_ref" TEXT NOT NULL,
    "amount_fils" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'AED',
    "reason_code" TEXT NOT NULL,
    "state" "ChargebackState" NOT NULL DEFAULT 'OPEN',
    "opened_at" TIMESTAMPTZ(3) NOT NULL,
    "decided_at" TIMESTAMPTZ(3),
    "evidence_note" TEXT,
    "evidence_by_id" UUID,
    "evidence_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "chargebacks_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chargebacks_amount_positive" CHECK ("amount_fils" > 0 AND "currency" = 'AED'),
    CONSTRAINT "chargebacks_decided" CHECK (("state" = 'OPEN') = ("decided_at" IS NULL))
);
CREATE UNIQUE INDEX "chargebacks_number_key" ON "chargebacks"("number");
CREATE UNIQUE INDEX "chargebacks_provider_provider_ref_key" ON "chargebacks"("provider", "provider_ref");
CREATE INDEX "chargebacks_payment_id_idx" ON "chargebacks"("payment_id");
CREATE INDEX "chargebacks_state_opened_at_idx" ON "chargebacks"("state", "opened_at");

CREATE TABLE "chargeback_allocations" (
    "id" UUID NOT NULL,
    "chargeback_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "seller_workspace_id" UUID NOT NULL,
    "amount_fils" BIGINT NOT NULL,
    "seller_fils" BIGINT NOT NULL,
    "commission_fils" BIGINT NOT NULL,
    CONSTRAINT "chargeback_allocations_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "chargeback_allocations_split" CHECK ("amount_fils" > 0 AND "seller_fils" >= 0 AND "commission_fils" >= 0 AND "seller_fils" + "commission_fils" = "amount_fils")
);
CREATE UNIQUE INDEX "chargeback_allocations_chargeback_id_order_id_key" ON "chargeback_allocations"("chargeback_id", "order_id");
CREATE INDEX "chargeback_allocations_order_id_idx" ON "chargeback_allocations"("order_id");

CREATE TABLE "supplier_recoveries" (
    "id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "seller_workspace_id" UUID NOT NULL,
    "seller_company_id" UUID NOT NULL,
    "chargeback_id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "amount_fils" BIGINT NOT NULL,
    "state" "SupplierRecoveryState" NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "resolved_by_id" UUID,
    "resolved_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "supplier_recoveries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "supplier_recoveries_amount_positive" CHECK ("amount_fils" > 0)
);
CREATE UNIQUE INDEX "supplier_recoveries_number_key" ON "supplier_recoveries"("number");
CREATE UNIQUE INDEX "supplier_recoveries_chargeback_id_order_id_key" ON "supplier_recoveries"("chargeback_id", "order_id");
CREATE INDEX "supplier_recoveries_seller_workspace_id_state_idx" ON "supplier_recoveries"("seller_workspace_id", "state");

-- An amount recovered by deduction from a later payout. Counts while the payout is live or paid;
-- a rejected or failed payout releases it automatically.
CREATE TABLE "payout_recoveries" (
    "id" UUID NOT NULL,
    "payout_id" UUID NOT NULL,
    "recovery_id" UUID NOT NULL,
    "amount_fils" BIGINT NOT NULL,
    CONSTRAINT "payout_recoveries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "payout_recoveries_amount_positive" CHECK ("amount_fils" > 0)
);
CREATE UNIQUE INDEX "payout_recoveries_payout_id_recovery_id_key" ON "payout_recoveries"("payout_id", "recovery_id");
CREATE INDEX "payout_recoveries_recovery_id_idx" ON "payout_recoveries"("recovery_id");

ALTER TABLE "chargebacks" ADD CONSTRAINT "chargebacks_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "chargebacks" ADD CONSTRAINT "chargebacks_checkout_id_fkey" FOREIGN KEY ("checkout_id") REFERENCES "checkouts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "chargebacks" ADD CONSTRAINT "chargebacks_evidence_by_id_fkey" FOREIGN KEY ("evidence_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "chargeback_allocations" ADD CONSTRAINT "chargeback_allocations_chargeback_id_fkey" FOREIGN KEY ("chargeback_id") REFERENCES "chargebacks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "chargeback_allocations" ADD CONSTRAINT "chargeback_allocations_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier_recoveries" ADD CONSTRAINT "supplier_recoveries_chargeback_id_fkey" FOREIGN KEY ("chargeback_id") REFERENCES "chargebacks"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier_recoveries" ADD CONSTRAINT "supplier_recoveries_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "supplier_recoveries" ADD CONSTRAINT "supplier_recoveries_resolved_by_id_fkey" FOREIGN KEY ("resolved_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payout_recoveries" ADD CONSTRAINT "payout_recoveries_payout_id_fkey" FOREIGN KEY ("payout_id") REFERENCES "payouts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "payout_recoveries" ADD CONSTRAINT "payout_recoveries_recovery_id_fkey" FOREIGN KEY ("recovery_id") REFERENCES "supplier_recoveries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
