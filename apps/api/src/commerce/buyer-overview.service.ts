import { Inject, Injectable } from '@nestjs/common';
import type { BuyerOverview } from '@app/contracts';
import type { PrismaClient, User } from '@app/db';
import { PRISMA } from '../infra/tokens';
import { loadWorkspaceContext, requireCap } from '../rfq/access';
import { OrderService } from './order.service';

const OPEN_TICKET = ['OPEN', 'ASSIGNED', 'WAITING_CUSTOMER'] as const;

/**
 * Buyer dashboard (founder Phase 9 section 5): counts of what needs the buyer's attention, order
 * totals by stage, open requests and spend, all scoped to one buyer workspace the user belongs to.
 */
@Injectable()
export class BuyerOverviewService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly orders: OrderService,
  ) {}

  async overview(user: User, ws: string): Promise<BuyerOverview> {
    const ctx = await loadWorkspaceContext(this.prisma, user.id, ws, 'BUYER');
    requireCap(ctx, 'buyer.orders.read');
    const id = ctx.workspace.id;
    const db = this.prisma;
    const [checkouts, quotes, disputes, tickets, openRfqs, byState, recent, spend] =
      await Promise.all([
        db.checkout.count({ where: { buyerWorkspaceId: id, state: 'PENDING_PAYMENT' } }),
        db.quote.count({
          where: { state: 'SUBMITTED', rfq: { buyerWorkspaceId: id, state: 'OPEN' } },
        }),
        db.dispute.count({ where: { state: { not: 'CLOSED' }, order: { buyerWorkspaceId: id } } }),
        db.supportTicket.count({ where: { workspaceId: id, state: { in: [...OPEN_TICKET] } } }),
        db.rfq.count({ where: { buyerWorkspaceId: id, state: 'OPEN' } }),
        db.order.groupBy({ by: ['state'], where: { buyerWorkspaceId: id }, _count: true }),
        db.order.findMany({
          where: { buyerWorkspaceId: id },
          orderBy: { createdAt: 'desc' },
          take: 5,
          include: { checkout: { select: { poReference: true } } },
        }),
        this.orders.buyerSpend(user, ws),
      ]);
    const count = (...states: string[]) =>
      byState.filter((r) => states.includes(r.state)).reduce((n, r) => n + r._count, 0);
    const suppliers = new Map(
      (
        await db.company.findMany({
          where: { id: { in: [...new Set(recent.map((o) => o.sellerCompanyId))] } },
          select: { id: true, displayName: true },
        })
      ).map((c) => [c.id, c.displayName]),
    );
    const thisMonth = spend.months[spend.months.length - 1];
    return {
      attention: {
        checkouts_awaiting_payment: checkouts,
        quotes_to_review: quotes,
        deliveries_to_confirm: count('DELIVERED'),
        open_disputes: disputes,
        open_support_tickets: tickets,
      },
      orders: {
        in_progress: count('CONFIRMED', 'PROCESSING', 'DISPATCHED'),
        delivered: count('DELIVERED'),
        completed: count('COMPLETED'),
        cancelled: count('CANCELLED'),
      },
      open_rfqs: openRfqs,
      spend: {
        currency: 'AED',
        this_month_net_fils: thisMonth?.net_fils ?? '0',
        last_12_months_net_fils: spend.total_net_fils,
      },
      recent_orders: recent.map((o) => ({
        id: o.id,
        number: o.number,
        state: o.state,
        total_fils: o.totalFils.toString(),
        supplier: suppliers.get(o.sellerCompanyId) ?? '',
        po_reference: o.checkout.poReference,
        created_at: o.createdAt.toISOString(),
      })),
    };
  }
}
