import type { PrismaClient } from '@prisma/client';
import { writeAudit } from './audit';

/**
 * SEC-08 (Phase 9A): tamper-evident audit log without slowing down writes. Audit rows are written
 * as before (append-only triggers). The scheduler task `audit.checkpoint` periodically records an
 * append-only checkpoint: SHA-256 over the previous checkpoint's hash and the canonical text of
 * every audit row since (computed in PostgreSQL by `audit_range_hash`). `verifyAuditChain`
 * recomputes every checkpoint, so a row changed, removed or inserted after its checkpoint is
 * detected, even by someone holding the database owner credential. Exporting the latest hash
 * off the database (for example in the weekly staging export) makes the chain independently
 * checkable; a full off-site copy is a production item.
 *
 * Only rows older than SETTLE_MS are checkpointed: sequence numbers are taken at insert time, so a
 * transaction could commit a lower number later; transactions are capped well below SETTLE_MS.
 */
const SETTLE_MS = 5 * 60_000;
export const AUDIT_CHAIN_GENESIS = '0'.repeat(64);

export async function checkpointAuditLog(
  prisma: PrismaClient,
  now: Date = new Date(),
): Promise<{ checkpoint: boolean; rows: number; to_seq: string | null }> {
  return prisma.$transaction(async (tx) => {
    // One checkpoint writer at a time.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('audit-checkpoint'))`;
    const last = await tx.auditCheckpoint.findFirst({ orderBy: { toSeq: 'desc' } });
    const lo = last?.toSeq ?? 0n;
    const cutoff = new Date(now.getTime() - SETTLE_MS);
    // The range ends just before the first row written at or after the cutoff. A row's created_at
    // is its transaction's start, so an uncommitted row with a lower sequence number would need a
    // transaction older than SETTLE_MS, which the API and scheduler never allow.
    const firstRecent = await tx.auditEvent.findFirst({
      where: { seq: { gt: lo }, createdAt: { gte: cutoff } },
      orderBy: { seq: 'asc' },
      select: { seq: true },
    });
    const hi = firstRecent
      ? firstRecent.seq - 1n
      : ((await tx.auditEvent.aggregate({ where: { seq: { gt: lo } }, _max: { seq: true } }))._max
          .seq ?? lo);
    if (hi <= lo) return { checkpoint: false, rows: 0, to_seq: null };
    const prev = last?.hash ?? AUDIT_CHAIN_GENESIS;
    const rows = await tx.auditEvent.count({ where: { seq: { gt: lo, lte: hi } } });
    const hash = (
      await tx.$queryRaw<{ hash: string }[]>`
        SELECT audit_range_hash(${prev}, ${lo}::bigint, ${hi}::bigint) AS hash`
    )[0]!.hash;
    await tx.auditCheckpoint.create({
      data: { fromSeq: lo + 1n, toSeq: hi, rowCount: rows, prevHash: prev, hash },
    });
    return { checkpoint: true, rows, to_seq: hi.toString() };
  });
}

export type AuditChainResult = {
  ok: boolean;
  checkpoints: number;
  rows: number;
  latest_hash: string | null;
  /** First checkpoint that no longer matches (null when the chain is intact). */
  broken_at: { checkpoint_id: string; from_seq: string; to_seq: string; reason: string } | null;
};

/** Recompute every checkpoint in order; stops at the first mismatch. */
export async function verifyAuditChain(prisma: PrismaClient): Promise<AuditChainResult> {
  const cps = await prisma.auditCheckpoint.findMany({ orderBy: { toSeq: 'asc' } });
  let prev = AUDIT_CHAIN_GENESIS;
  let lo = 0n;
  let rows = 0;
  for (const cp of cps) {
    const fail = (reason: string): AuditChainResult => ({
      ok: false,
      checkpoints: cps.length,
      rows,
      latest_hash: cps.at(-1)?.hash ?? null,
      broken_at: {
        checkpoint_id: cp.id.toString(),
        from_seq: cp.fromSeq.toString(),
        to_seq: cp.toSeq.toString(),
        reason,
      },
    });
    if (cp.prevHash !== prev || cp.fromSeq !== lo + 1n) return fail('chain_link');
    const hash = (
      await prisma.$queryRaw<{ hash: string }[]>`
        SELECT audit_range_hash(${prev}, ${lo}::bigint, ${cp.toSeq}::bigint) AS hash`
    )[0]!.hash;
    const count = await prisma.auditEvent.count({ where: { seq: { gt: lo, lte: cp.toSeq } } });
    if (count !== cp.rowCount) return fail('row_count');
    if (hash !== cp.hash) return fail('hash');
    rows += count;
    prev = cp.hash;
    lo = cp.toSeq;
  }
  return {
    ok: true,
    checkpoints: cps.length,
    rows,
    latest_hash: cps.at(-1)?.hash ?? null,
    broken_at: null,
  };
}

/** Scheduler entry: checkpoint, then record a failed verification as a system audit event. */
export async function runAuditCheckpoint(prisma: PrismaClient, now: Date = new Date()) {
  const cp = await checkpointAuditLog(prisma, now);
  const v = await verifyAuditChain(prisma);
  if (!v.ok)
    await writeAudit(prisma, {
      actorType: 'system',
      action: 'audit.chain_broken',
      resourceType: 'audit_checkpoint',
      resourceId: v.broken_at?.checkpoint_id ?? null,
      details: { ...v.broken_at },
    });
  return { ...cp, verified: v.ok, checkpoints: v.checkpoints };
}
