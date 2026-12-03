'use client';
import type { SalesAnalytics } from '@app/contracts';
import { useState } from 'react';
import { useApp, useT } from '@/components/app-context';
import { Money } from '@/components/catalog-ui';
import { Resource } from '@/components/resource';
import { sellerApi, SellerShell } from '@/components/seller-shell';
import type { Workspace } from '@/components/session';
import { Empty, Field, PageHeader } from '@/components/ui';
import { formatDate } from '@/i18n/messages';
import { useResource } from '@/lib/use-resource';

/** P1-08: sales analytics from the supplier's own orders and quotes. */
function Analytics({ ws }: { ws: Workspace }) {
  const t = useT();
  const { locale } = useApp();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const query = { ...(from ? { from } : {}), ...(to ? { to } : {}) };
  const { state, reload } = useResource<SalesAnalytics>(`${sellerApi(ws)}/analytics`, query);
  const csv = `/api/v1${sellerApi(ws)}/analytics.csv?${new URLSearchParams(query).toString()}`;
  return (
    <>
      <PageHeader title={t('analytics.title')}>
        <a className="btn btn-secondary" href={csv} download>
          {t('analytics.csv')}
        </a>
      </PageHeader>
      <p className="muted">{t('analytics.intro')}</p>
      <div className="filters">
        <Field
          label={t('analytics.from')}
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Field
          label={t('analytics.to')}
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
      </div>
      <Resource state={state} reload={reload}>
        {(a) => {
          const max = a.daily.reduce(
            (m, d) => (BigInt(d.merchandise_fils) > m ? BigInt(d.merchandise_fils) : m),
            0n,
          );
          return (
            <>
              <p className="muted small">
                {t('analytics.period', {
                  from: formatDate(a.from, locale),
                  to: formatDate(a.to, locale),
                })}
              </p>
              <ul className="kpis" data-testid="analytics-kpis">
                <li className="kpi">
                  <span className="kpi-value">{a.orders.paid}</span>
                  <span className="kpi-label">{t('analytics.paid_orders')}</span>
                </li>
                <li className="kpi">
                  <span className="kpi-value">
                    <Money fils={a.sales.merchandise_fils} />
                  </span>
                  <span className="kpi-label">{t('analytics.merchandise')}</span>
                </li>
                <li className="kpi">
                  <span className="kpi-value">
                    <Money fils={a.sales.average_order_fils} />
                  </span>
                  <span className="kpi-label">{t('analytics.average')}</span>
                </li>
                <li className="kpi">
                  <span className="kpi-value">{a.buyers.distinct}</span>
                  <span className="kpi-label">
                    {t('analytics.buyers', { repeat: a.buyers.repeat, new: a.buyers.new })}
                  </span>
                </li>
                <li className="kpi">
                  <span className="kpi-value">
                    {a.quotes.win_rate_bps === null
                      ? '—'
                      : `${(a.quotes.win_rate_bps / 100).toFixed(1)}%`}
                  </span>
                  <span className="kpi-label">
                    {t('analytics.win_rate', {
                      accepted: a.quotes.accepted,
                      submitted: a.quotes.submitted,
                    })}
                  </span>
                </li>
              </ul>
              <section className="card" aria-labelledby="an-money">
                <h2 id="an-money" className="h3">
                  {t('analytics.amounts')}
                </h2>
                <dl className="dl">
                  <dt>{t('analytics.delivery')}</dt>
                  <dd>
                    <Money fils={a.sales.delivery_fils} />
                  </dd>
                  <dt>{t('analytics.tax')}</dt>
                  <dd>
                    <Money fils={a.sales.tax_fils} />
                  </dd>
                  <dt>{t('analytics.total')}</dt>
                  <dd>
                    <Money fils={a.sales.total_fils} />
                  </dd>
                  <dt>{t('analytics.refunded')}</dt>
                  <dd>
                    <Money fils={a.sales.refunded_fils} />
                  </dd>
                  {a.sales.commission_fils !== null ? (
                    <>
                      <dt>{t('analytics.commission')}</dt>
                      <dd>
                        <Money fils={a.sales.commission_fils} />
                      </dd>
                    </>
                  ) : null}
                  {a.sales.payable_fils !== null ? (
                    <>
                      <dt>{t('analytics.payable')}</dt>
                      <dd>
                        <Money fils={a.sales.payable_fils} />
                      </dd>
                    </>
                  ) : null}
                  <dt>{t('analytics.states')}</dt>
                  <dd>
                    {t('analytics.states_value', {
                      progress: a.orders.in_progress,
                      completed: a.orders.completed,
                      cancelled: a.orders.cancelled,
                    })}
                  </dd>
                </dl>
                <p className="muted small">{t('analytics.basis')}</p>
              </section>
              <section className="card" aria-labelledby="an-top">
                <h2 id="an-top" className="h3">
                  {t('analytics.top')}
                </h2>
                {a.top_products.length === 0 ? (
                  <Empty>{t('analytics.none')}</Empty>
                ) : (
                  <div className="table-wrap">
                    <table className="table" data-testid="analytics-top">
                      <thead>
                        <tr>
                          <th scope="col">{t('analytics.col.product')}</th>
                          <th scope="col">{t('analytics.col.quantity')}</th>
                          <th scope="col">{t('analytics.col.orders')}</th>
                          <th scope="col">{t('analytics.merchandise')}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {a.top_products.map((p) => (
                          <tr key={`${p.product_id ?? ''}:${p.title}`}>
                            <td>
                              <bdi>{p.title}</bdi>
                            </td>
                            <td>{p.quantity}</td>
                            <td>{p.orders}</td>
                            <td>
                              <Money fils={p.merchandise_fils} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
              <section className="card" aria-labelledby="an-daily">
                <h2 id="an-daily" className="h3">
                  {t('analytics.daily')}
                </h2>
                <div className="table-wrap">
                  <table className="table" data-testid="analytics-daily">
                    <thead>
                      <tr>
                        <th scope="col">{t('analytics.col.date')}</th>
                        <th scope="col">{t('analytics.col.orders')}</th>
                        <th scope="col">{t('analytics.merchandise')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {a.daily
                        .filter((d) => d.orders > 0)
                        .map((d) => (
                          <tr key={d.date}>
                            <td>{formatDate(d.date, locale)}</td>
                            <td>{d.orders}</td>
                            <td>
                              <Money fils={d.merchandise_fils} />{' '}
                              <span
                                className="spend-bar"
                                aria-hidden="true"
                                style={{
                                  inlineSize: `${max > 0n ? Number((BigInt(d.merchandise_fils) * 100n) / max) : 0}%`,
                                }}
                              />
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                {a.daily.every((d) => d.orders === 0) ? <Empty>{t('analytics.none')}</Empty> : null}
              </section>
            </>
          );
        }}
      </Resource>
    </>
  );
}

export default function SellerAnalyticsPage() {
  return <SellerShell>{(ws) => <Analytics ws={ws} />}</SellerShell>;
}
