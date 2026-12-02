import type { Prisma, PrismaClient } from '@prisma/client';

/**
 * Phase 9B emergency controls. Keys mirror PLATFORM_SWITCHES in @app/contracts (the database
 * checks them). A missing row means the function is running.
 */
export type PlatformSwitchKey =
  | 'MAINTENANCE'
  | 'REGISTRATION'
  | 'ONBOARDING'
  | 'PRODUCT_SUBMISSIONS'
  | 'CHECKOUT'
  | 'PAYMENT_INITIATION'
  | 'PAYOUT_SUBMISSION'
  | 'REFUND_SUBMISSION'
  | 'UPLOADS';

type Db = PrismaClient | Prisma.TransactionClient;

/** Keys of the functions paused right now (read from the database, never cached here). */
export async function pausedSwitches(db: Db): Promise<Set<PlatformSwitchKey>> {
  const rows = await db.platformSwitch.findMany({ where: { paused: true }, select: { key: true } });
  return new Set(rows.map((r) => r.key as PlatformSwitchKey));
}

export async function isSwitchPaused(db: Db, key: PlatformSwitchKey): Promise<boolean> {
  return (await db.platformSwitch.count({ where: { key, paused: true } })) > 0;
}

/** Phase 9B operational settings: the stored value, or `fallback` when none is set. */
export async function operationalSetting(db: Db, key: string, fallback: number): Promise<number> {
  const row = await db.operationalSetting.findUnique({ where: { key }, select: { value: true } });
  return row?.value ?? fallback;
}
