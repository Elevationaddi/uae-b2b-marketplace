-- Phase 9B: operational settings within fixed bounds (also checked in the API).
CREATE TABLE "operational_settings" (
    "key" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "changed_by_id" UUID NOT NULL,
    "changed_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "operational_settings_pkey" PRIMARY KEY ("key"),
    CONSTRAINT "operational_settings_bounds_check" CHECK (
        ("key" = 'SUPPORT_OPEN_TICKETS_DEFAULT' AND "value" BETWEEN 1 AND 100) OR
        ("key" = 'SUPPORT_AUTO_CLOSE_DAYS' AND "value" BETWEEN 1 AND 60) OR
        ("key" = 'QUOTE_PAYMENT_WINDOW_HOURS' AND "value" BETWEEN 12 AND 336) OR
        ("key" = 'RESERVATION_MINUTES' AND "value" BETWEEN 5 AND 120)
    )
);

ALTER TABLE "operational_settings" ADD CONSTRAINT "operational_settings_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
