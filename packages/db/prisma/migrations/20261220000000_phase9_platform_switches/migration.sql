-- Phase 9B: emergency controls (kill switches). Additive only.
CREATE TABLE "platform_switches" (
    "key" TEXT NOT NULL,
    "paused" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT,
    "changed_by_id" UUID,
    "changed_at" TIMESTAMPTZ(3),
    CONSTRAINT "platform_switches_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "platform_switches_key_check" CHECK ("key" IN ('MAINTENANCE', 'REGISTRATION', 'ONBOARDING', 'PRODUCT_SUBMISSIONS', 'CHECKOUT', 'PAYMENT_INITIATION', 'PAYOUT_SUBMISSION', 'REFUND_SUBMISSION', 'UPLOADS')),
    CONSTRAINT "platform_switches_change_check" CHECK ("changed_at" IS NULL OR ("changed_by_id" IS NOT NULL AND "reason" IS NOT NULL))
);

ALTER TABLE "platform_switches" ADD CONSTRAINT "platform_switches_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
