-- Phase 9A (SEC-08): tamper-evident audit log. Each audit row gets an insertion sequence number;
-- the scheduler records append-only checkpoints, each a SHA-256 over the previous checkpoint's
-- hash and the canonical text of every audit row in its range. Recomputing the chain detects any
-- row changed, removed or inserted after a checkpoint, even by someone who could bypass the
-- append-only triggers. Rows written before this migration form the first checkpoint's range.
-- Uses PostgreSQL's built-in sha256(); no extension. Additive only.
ALTER TABLE "audit_events" ADD COLUMN "seq" BIGSERIAL NOT NULL;
CREATE UNIQUE INDEX "audit_events_seq_key" ON "audit_events"("seq");

CREATE TABLE "audit_checkpoints" (
  "id" BIGSERIAL PRIMARY KEY,
  "from_seq" BIGINT NOT NULL,
  "to_seq" BIGINT NOT NULL,
  "row_count" INTEGER NOT NULL,
  "prev_hash" TEXT NOT NULL,
  "hash" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "audit_checkpoints_range" CHECK ("to_seq" >= "from_seq" AND "row_count" >= 0),
  CONSTRAINT "audit_checkpoints_hash_hex" CHECK ("hash" ~ '^[0-9a-f]{64}$')
);
CREATE UNIQUE INDEX "audit_checkpoints_to_seq_key" ON "audit_checkpoints"("to_seq");
CREATE TRIGGER "audit_checkpoints_append_only" BEFORE UPDATE OR DELETE ON "audit_checkpoints"
  FOR EACH ROW EXECUTE FUNCTION "reject_mutation"();
CREATE TRIGGER "audit_checkpoints_no_truncate" BEFORE TRUNCATE ON "audit_checkpoints"
  FOR EACH STATEMENT EXECUTE FUNCTION "reject_mutation"();

-- Canonical hash of a range of audit rows chained to the previous hash.
CREATE FUNCTION "audit_range_hash"(prev TEXT, lo BIGINT, hi BIGINT) RETURNS TEXT AS $$
  SELECT encode(sha256(convert_to(prev || E'\n' || coalesce(string_agg(concat_ws('|',
    a.seq, a.id, coalesce(a.actor_id::text, ''), a.actor_type, a.action, a.resource_type,
    coalesce(a.resource_id, ''), coalesce(a.company_id::text, ''), coalesce(a.reason, ''),
    coalesce(a.redacted_diff::text, ''), coalesce(a.request_id, ''), coalesce(a.ip, ''),
    to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  ), E'\n' ORDER BY a.seq), ''), 'UTF8')), 'hex')
  FROM audit_events a WHERE a.seq > lo AND a.seq <= hi;
$$ LANGUAGE sql STABLE;
