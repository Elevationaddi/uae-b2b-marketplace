-- Phase 9A (P0-01): a suspended or restricted supplier receives no payout. Suspension places an
-- automatic SUPPLIER_SUSPENDED settlement hold on each unsettled order (placed by the system when
-- there is no acting admin, for example on licence expiry), and a payout already submitted to the
-- provider when the supplier is suspended opens a reconciliation case instead of being treated as
-- cancelled. Additive only.
ALTER TYPE "OrderHoldKind" ADD VALUE 'SUPPLIER_SUSPENDED';
ALTER TYPE "ReconciliationKind" ADD VALUE 'PAYOUT_SUPPLIER_RESTRICTED';
ALTER TABLE "order_holds" ALTER COLUMN "placed_by_id" DROP NOT NULL;
