// Schema and transaction-consistency checks shared by the restore drill and the staging database
// tool. Each query returns one number. MUST_BE_ZERO lists values that must be zero in a
// consistent database.
export const CHECKS = {
  migrations_applied: `SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`,
  // A failed attempt later marked rolled back (and re-applied) is normal history; a failed attempt
  // that was never resolved blocks deploys.
  migrations_unfinished: `SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NULL AND rolled_back_at IS NULL`,
  migrations_rolled_back_attempts: `SELECT count(*) FROM _prisma_migrations WHERE rolled_back_at IS NOT NULL`,
  tables: `SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'`,
  triggers: `SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal`,
  constraints: `SELECT count(*) FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace WHERE n.nspname = 'public'`,
  companies: `SELECT count(*) FROM companies`,
  users: `SELECT count(*) FROM users`,
  orders: `SELECT count(*) FROM orders`,
  payments: `SELECT count(*) FROM payments`,
  ledger_entries: `SELECT count(*) FROM ledger_entries`,
  audit_events: `SELECT count(*) FROM audit_events`,
  refunds: `SELECT count(*) FROM refunds`,
  payouts: `SELECT count(*) FROM payouts`,
  support_tickets: `SELECT count(*) FROM support_tickets`,
  ledger_total_debit: `SELECT coalesce(sum(debit_fils), 0) FROM ledger_entries`,
  ledger_total_credit: `SELECT coalesce(sum(credit_fils), 0) FROM ledger_entries`,
  unbalanced_journals: `SELECT count(*) FROM (SELECT journal_id FROM ledger_entries GROUP BY journal_id HAVING sum(debit_fils) <> sum(credit_fils)) j`,
  over_refunded_orders: `SELECT count(*) FROM orders WHERE refunded_fils > total_fils OR refunded_fils < 0`,
  order_total_mismatch: `SELECT count(*) FROM orders WHERE total_fils <> merchandise_fils + shipping_fils + tax_fils`,
  payout_allocation_mismatch: `SELECT count(*) FROM payouts p WHERE p.amount_fils <> (SELECT coalesce(sum(a.amount_fils), 0) FROM payout_allocations a WHERE a.payout_id = p.id)`,
  // Added 2026-11-29 for the move to Render PostgreSQL: tenant and stock invariants.
  self_dealing_orders: `SELECT count(*) FROM orders WHERE buyer_company_id = seller_company_id`,
  negative_inventory: `SELECT count(*) FROM inventory WHERE on_hand < 0 OR reserved < 0 OR unavailable < 0 OR on_hand - reserved - unavailable < 0`,
  refunds_over_payment: `SELECT count(*) FROM (SELECT o.id FROM orders o JOIN refunds r ON r.order_id = o.id AND r.state = 'SUCCEEDED' GROUP BY o.id, o.total_fils HAVING sum(r.amount_fils) > o.total_fils) x`,
};
// Values that must be zero in a consistent database (in the source and in the restore).
export const MUST_BE_ZERO = [
  'migrations_unfinished',
  'unbalanced_journals',
  'over_refunded_orders',
  'order_total_mismatch',
  'payout_allocation_mismatch',
  'self_dealing_orders',
  'negative_inventory',
  'refunds_over_payment',
];
