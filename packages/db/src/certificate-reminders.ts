import type { PrismaClient } from '@prisma/client';
import { notifyWorkspace } from './commerce-shared';

const DAY = 86_400_000;
const DUBAI = 4 * 3_600_000;
/** Days before valid_until when the supplier is first reminded. */
export const CERTIFICATE_REMINDER_DAYS = 30;

/** Today's Dubai date as a UTC-midnight Date (the @db.Date convention). */
function dubaiDate(now: Date): Date {
  const local = new Date(now.getTime() + DUBAI);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
}

/**
 * Founder Phase 9 section 7: renewal reminders for platform-verified certificates.
 * - valid_until within 30 days: the supplier's owners get `certificate.expiring` once;
 * - valid_until passed: `certificate.expired` once (the badge is already hidden from that day).
 * Each stage is claimed with a conditional update, so overlapping runs never send twice.
 * In-app notifications only: no email is connected.
 */
export async function sendCertificateReminders(prisma: PrismaClient, now: Date = new Date()) {
  const today = dubaiDate(now);
  const soon = new Date(today.getTime() + CERTIFICATE_REMINDER_DAYS * DAY);
  const due = await prisma.supplierCertificate.findMany({
    where: {
      state: 'VERIFIED',
      validUntil: { not: null, lte: soon },
      reminderStage: { lt: 2 },
    },
    select: { id: true, companyId: true, name: true, validUntil: true, reminderStage: true },
    take: 500,
  });
  let expiring = 0;
  let expired = 0;
  for (const c of due) {
    const isExpired = c.validUntil! < today;
    const stage = isExpired ? 2 : 1;
    if (c.reminderStage >= stage) continue;
    await prisma.$transaction(async (tx) => {
      const claimed = await tx.supplierCertificate.updateMany({
        where: { id: c.id, reminderStage: c.reminderStage, state: 'VERIFIED' },
        data: { reminderStage: stage },
      });
      if (claimed.count === 0) return;
      const ws = await tx.workspace.findFirst({
        where: { companyId: c.companyId, kind: 'SELLER' },
      });
      if (!ws) return;
      await notifyWorkspace(
        tx,
        ws.id,
        ['OWNER'],
        isExpired ? 'certificate.expired' : 'certificate.expiring',
        {
          certificate_id: c.id,
          name: c.name,
          valid_until: c.validUntil!.toISOString().slice(0, 10),
          path: `/app/seller/${ws.id}/certificates`,
        },
      );
      if (isExpired) expired += 1;
      else expiring += 1;
    });
  }
  return { expiring, expired };
}
