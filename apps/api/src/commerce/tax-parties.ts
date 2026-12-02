import type { Prisma, PrismaClient } from '@app/db';

type Tx = Prisma.TransactionClient | PrismaClient;

/**
 * Phase 9F (historical tax records): the parties' legal names, TRNs and the supplier's VAT status
 * as they stood when the order was created, kept in the order snapshot so that invoice and
 * credit-note drafts for old orders never show details that changed later.
 */
export async function taxParties(tx: Tx, buyerCompanyId: string, sellerCompanyId: string) {
  const rows = await tx.company.findMany({
    where: { id: { in: [buyerCompanyId, sellerCompanyId] } },
    select: {
      id: true,
      legalName: true,
      trn: true,
      vatStatus: true,
      vatStatusConfirmedAt: true,
    },
  });
  const buyer = rows.find((c) => c.id === buyerCompanyId);
  const seller = rows.find((c) => c.id === sellerCompanyId);
  return {
    buyer_legal_name: buyer?.legalName ?? null,
    buyer_trn: buyer?.trn ?? null,
    supplier_legal_name: seller?.legalName ?? null,
    supplier_vat_confirmed: !!seller?.vatStatusConfirmedAt,
  };
}
export type TaxParties = Awaited<ReturnType<typeof taxParties>>;
