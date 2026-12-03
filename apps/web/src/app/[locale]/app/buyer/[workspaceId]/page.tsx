'use client';
import type { BuyerOverview } from '@app/contracts';
import Link from 'next/link';
import { useApp, useT } from '@/components/app-context';
import { buyerApi, BuyerShell } from '@/components/buyer-shell';
import { Money } from '@/components/catalog-ui';
import { OrderState } from '@/components/commerce-ui';
import { Resource } from '@/components/resource';
import type { Workspace } from '@/components/session';
import { Empty, PageHeader } from '@/components/ui';
import { formatDubaiTime, type MessageKey } from '@/i18n/messages';
import { useResource } from '@/lib/use-resource';

/** Buyer dashboard (founder Phase 9 section 5). Every figure comes from the server. */
function Dashboard({ ws, base }: { ws: Workspace; base: string }) {
  const t = useT();
  const { locale } = useApp();
  const { state, reload } = useResource<BuyerOverview>(`${buyerApi(ws)}/overview`);
  const purchase = ws.capabilities.includes('buyer.purchase');
  return (
    <>
      <PageHeader title={t('bdash.title')}>
        {purchase ? (
          <Link className="btn btn-primary" href={`${base}/rfqs/new`}>
            {t('buyer.nav.new_rfq')}
          </Link>
        ) : null}
      </PageHeader>
      <Resource state={state} reload={reload} lines={8}>
        {(o) => {
          const attention = (
            [
              ['bdash.att.payment', o.attention.checkouts_awaiting_payment, `${base}/orders`],
              ['bdash.att.quotes', o.attention.quotes_to_review, `${base}/rfqs`],
              ['bdash.att.receipt', o.attention.deliveries_to_confirm, `${base}/orders`],
              ['bdash.att.disputes', o.attention.open_disputes, `${base}/disputes`],
              ['bdash.att.support', o.attention.open_support_tickets, `${base}/support`],
            ] as [MessageKey, number, string][]
          ).filter(([, n]) => n > 0);
          return (
            <>
              <section className="card" aria-labelledby="bdash-att">
                <h2 id="bdash-att" className="h3">
                  {t('bdash.attention')}
                </h2>
                {attention.length === 0 ? (
                  <p className="muted">{t('bdash.nothing')}</p>
                ) : (
                  <ul className="plain-list" data-testid="buyer-attention">
                    {attention.map(([k, n, href]) => (
                      <li key={k}>
                        <Link href={href}>{t(k, { count: n })}</Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <ul className="kpis" data-testid="buyer-kpis">
                {(
                  [
                    ['bdash.kpi.open_rfqs', o.open_rfqs, `${base}/rfqs`],
                    ['bdash.kpi.in_progress', o.orders.in_progress, `${base}/orders`],
                    ['bdash.kpi.delivered', o.orders.delivered, `${base}/orders`],
                    ['bdash.kpi.completed', o.orders.completed, `${base}/orders`],
                  ] as [MessageKey, number, string][]
                ).map(([k, n, href]) => (
                  <li key={k} className="kpi">
                    <Link href={href}>
                      <span className="kpi-value">{n}</span>
                      <span className="kpi-label">{t(k)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <section className="card" aria-labelledby="bdash-spend">
                <h2 id="bdash-spend" className="h3">
                  {t('bdash.spend')}
                </h2>
                <p>
                  {t('bdash.spend_month')} <Money fils={o.spend.this_month_net_fils} />
                </p>
                <p>
                  {t('spend.total_12')} <Money fils={o.spend.last_12_months_net_fils} />
                </p>
                <Link href={`${base}/spend`}>{t('bdash.spend_link')}</Link>
              </section>
              <section className="card" aria-labelledby="bdash-recent">
                <h2 id="bdash-recent" className="h3">
                  {t('bdash.recent')}
                </h2>
                {o.recent_orders.length === 0 ? (
                  <Empty>
                    <p>{t('bdash.no_orders')}</p>
                    <Link href={`/${locale}`}>{t('mkt.title_short')}</Link>
                  </Empty>
                ) : (
                  <ul className="plain-list" data-testid="buyer-recent-orders">
                    {o.recent_orders.map((r) => (
                      <li key={r.id}>
                        <Link href={`${base}/orders/${r.id}`}>
                          <bdi>{r.number}</bdi>
                        </Link>{' '}
                        <OrderState value={r.state} /> <bdi>{r.supplier}</bdi>{' '}
                        <Money fils={r.total_fils} />
                        {r.po_reference ? (
                          <span className="muted small">
                            {' '}
                            {t('bdash.po')} <bdi>{r.po_reference}</bdi>
                          </span>
                        ) : null}{' '}
                        <span className="muted small">{formatDubaiTime(r.created_at, locale)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          );
        }}
      </Resource>
    </>
  );
}

export default function BuyerDashboardPage() {
  return <BuyerShell>{(ws, base) => <Dashboard ws={ws} base={base} />}</BuyerShell>;
}
