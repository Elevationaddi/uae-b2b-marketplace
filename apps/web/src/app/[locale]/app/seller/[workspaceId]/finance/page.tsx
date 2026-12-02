'use client';
import type {
  SellerChargebacksResponse,
  SellerFinanceSummary,
  SupplierStatementResponse,
} from '@app/contracts';
import { useState, type ReactNode } from 'react';
import { useApp, useT } from '@/components/app-context';
import { Money } from '@/components/catalog-ui';
import { SandboxNotice } from '@/components/commerce-ui';
import { StateBadge } from '@/components/fulfilment-ui';
import { Resource } from '@/components/resource';
import { SellerShell } from '@/components/seller-shell';
import { Alert, DefinitionList, Empty, PageHeader, SelectField } from '@/components/ui';
import { formatDubaiTime } from '@/i18n/messages';
import { useResource } from '@/lib/use-resource';

/** Phase 9C: chargebacks on the supplier's orders (its share) and what it owes back. */
function Chargebacks({ wsId }: { wsId: string }) {
  const t = useT();
  const { locale } = useApp();
  const res = useResource<SellerChargebacksResponse>(
    `/seller/workspaces/${wsId}/finance/chargebacks`,
  );
  return (
    <section className="card" aria-labelledby="sfin-cb">
      <h2 id="sfin-cb" className="h3">
        {t('sfin.chargebacks')}
      </h2>
      <p className="muted small">{t('sfin.chargebacks_intro')}</p>
      <Resource state={res.state} reload={res.reload} lines={2}>
        {(d) =>
          d.chargebacks.length === 0 && d.recoveries.length === 0 ? (
            <Empty>
              <p>{t('sfin.no_chargebacks')}</p>
            </Empty>
          ) : (
            <>
              {d.chargebacks.length ? (
                <div className="table-wrap">
                  <table className="table" data-testid="seller-chargebacks">
                    <thead>
                      <tr>
                        <th scope="col">{t('cb.number')}</th>
                        <th scope="col">{t('hold.order')}</th>
                        <th scope="col">{t('common.status')}</th>
                        <th scope="col">{t('cb.supplier_share')}</th>
                        <th scope="col">{t('order.created')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.chargebacks.map((c) => (
                        <tr key={`${c.number}:${c.order_id}`}>
                          <td>
                            <bdi>{c.number}</bdi>
                            {d.sandbox ? (
                              <span className="pill pill-warn small">
                                {t('payment.sandbox_pill')}
                              </span>
                            ) : null}
                          </td>
                          <td>
                            <bdi>{c.order_number}</bdi>
                          </td>
                          <td>
                            <StateBadge ns="chargeback" value={c.state} />
                          </td>
                          <td>
                            <Money fils={c.seller_fils} />
                          </td>
                          <td>{formatDubaiTime(c.opened_at, locale)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
              {d.recoveries.length ? (
                <div className="table-wrap">
                  <table className="table" data-testid="seller-recoveries">
                    <thead>
                      <tr>
                        <th scope="col">{t('rec.number')}</th>
                        <th scope="col">{t('common.status')}</th>
                        <th scope="col">{t('rec.amount')}</th>
                        <th scope="col">{t('rec.recovered')}</th>
                        <th scope="col">{t('rec.outstanding')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.recoveries.map((r) => (
                        <tr key={r.id}>
                          <td>
                            <bdi>{r.number}</bdi>
                            <span className="muted small block">
                              <bdi>{r.order_number}</bdi> · <bdi>{r.chargeback_number}</bdi>
                            </span>
                          </td>
                          <td>
                            <StateBadge ns="recovery" value={r.state} />
                          </td>
                          <td>
                            <Money fils={r.amount_fils} />
                          </td>
                          <td>
                            <Money fils={r.recovered_fils} />
                          </td>
                          <td>
                            <Money fils={r.outstanding_fils} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </>
          )
        }
      </Resource>
    </section>
  );
}

const monthLabel = (month: string, locale: string) =>
  new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${month}-15T00:00:00Z`));

/** Phase 9C (P1-07): one month's statement, built from the ledger. */
function Statement({ wsId, month }: { wsId: string; month: string }) {
  const t = useT();
  const { locale } = useApp();
  const res = useResource<SupplierStatementResponse>(
    `/seller/workspaces/${wsId}/finance/statements/${month}`,
  );
  return (
    <Resource state={res.state} reload={res.reload} lines={4}>
      {(st) => (
        <div data-testid="seller-statement">
          {st.complete ? null : <p className="muted small">{t('st.in_progress')}</p>}
          {st.reconciles ? (
            <p className="small">
              <span className="pill small">{t('st.reconciles')}</span>
            </p>
          ) : (
            <Alert kind="error">{t('st.not_reconciled')}</Alert>
          )}
          <div className="two-col">
            <DefinitionList
              items={[
                [t('st.opening'), <Money key="o" fils={st.opening_payable_fils} />],
                [t('st.gross'), <Money key="g" fils={st.gross_sales_fils} />],
                [t('st.commission'), <Money key="c" fils={st.commission_fils} />],
                [
                  t('st.commission_reversed'),
                  <Money key="cr" fils={st.commission_reversed_fils} />,
                ],
                [t('st.commission_vat'), t('st.vat_pending')],
                [t('st.net'), <Money key="n" fils={st.net_sales_fils} />],
                [t('st.refunds'), <Money key="r" fils={st.refunds_fils} />],
                [t('st.chargebacks'), <Money key="cb" fils={st.chargebacks_fils} />],
                [t('st.payouts'), <Money key="p" fils={st.payouts_fils} />],
                ...(st.other_fils !== '0'
                  ? ([[t('st.other'), <Money key="x" fils={st.other_fils} />]] as [
                      string,
                      ReactNode,
                    ][])
                  : []),
                [t('st.closing'), <Money key="cl" fils={st.closing_payable_fils} />],
              ]}
            />
            <div>
              <h3 className="h4">{t('st.recovery_title')}</h3>
              <DefinitionList
                items={[
                  [t('st.recovery_opening'), <Money key="a" fils={st.opening_recovery_fils} />],
                  [t('st.recovery_raised'), <Money key="b" fils={st.recoveries_raised_fils} />],
                  [t('st.recovery_deducted'), <Money key="c" fils={st.recovery_deducted_fils} />],
                  [
                    t('st.recovery_outside'),
                    <Money key="d" fils={st.recoveries_settled_outside_fils} />,
                  ],
                  [
                    t('st.recovery_written_off'),
                    <Money key="e" fils={st.recoveries_written_off_fils} />,
                  ],
                  [t('st.recovery_closing'), <Money key="f" fils={st.closing_recovery_fils} />],
                ]}
              />
            </div>
          </div>
          <p>
            <a
              className="btn btn-secondary"
              href={`/api/v1/seller/workspaces/${wsId}/finance/statements/${month}/csv`}
              download
            >
              {t('st.download_csv')}
            </a>
          </p>
          {st.lines.length ? (
            <div className="table-wrap">
              <table className="table" data-testid="statement-lines">
                <caption className="sr-only">{t('st.lines')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('st.date')}</th>
                    <th scope="col">{t('st.type')}</th>
                    <th scope="col">{t('st.reference')}</th>
                    <th scope="col">{t('st.gross_col')}</th>
                    <th scope="col">{t('st.commission_col')}</th>
                    <th scope="col">{t('st.payable_col')}</th>
                    <th scope="col">{t('st.recovery_col')}</th>
                  </tr>
                </thead>
                <tbody>
                  {st.lines.map((l, i) => (
                    <tr key={`${l.at}:${l.reference}:${l.order_number ?? ''}:${i}`}>
                      <td>{formatDubaiTime(l.at, locale)}</td>
                      <td>{t(`st.cat.${l.category}`)}</td>
                      <td>
                        <bdi className="small">{l.reference}</bdi>
                        {l.order_number ? (
                          <span className="muted small block">
                            {t('st.order')} <bdi>{l.order_number}</bdi>
                          </span>
                        ) : null}
                      </td>
                      <td>{l.gross_fils === '0' ? '—' : <Money fils={l.gross_fils} />}</td>
                      <td>
                        {l.commission_fils === '0' ? '—' : <Money fils={l.commission_fils} />}
                      </td>
                      <td>{l.payable_fils === '0' ? '—' : <Money fils={l.payable_fils} />}</td>
                      <td>{l.recovery_fils === '0' ? '—' : <Money fils={l.recovery_fils} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      )}
    </Resource>
  );
}

function Statements({ wsId }: { wsId: string }) {
  const t = useT();
  const { locale } = useApp();
  const res = useResource<{ months: string[] }>(`/seller/workspaces/${wsId}/finance/statements`);
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <section className="card" aria-labelledby="sfin-st">
      <h2 id="sfin-st" className="h3">
        {t('st.title')}
      </h2>
      <p className="muted small">{t('st.intro')}</p>
      <Resource state={res.state} reload={res.reload} lines={2}>
        {({ months }) => {
          if (months.length === 0)
            return (
              <Empty>
                <p>{t('st.none')}</p>
              </Empty>
            );
          const month = picked && months.includes(picked) ? picked : months[0]!;
          return (
            <>
              <SelectField
                label={t('st.month')}
                value={month}
                onChange={(e) => setPicked(e.currentTarget.value)}
                options={months.map((m) => ({ value: m, label: monthLabel(m, locale) }))}
              />
              <Statement key={month} wsId={wsId} month={month} />
            </>
          );
        }}
      </Resource>
    </section>
  );
}

function Finance({ wsId }: { wsId: string }) {
  const t = useT();
  const { locale } = useApp();
  const res = useResource<SellerFinanceSummary>(`/seller/workspaces/${wsId}/finance`);
  return (
    <>
      <PageHeader title={t('sfin.title')} />
      <p className="muted">{t('sfin.intro')}</p>
      <Resource state={res.state} reload={res.reload}>
        {(s) => (
          <>
            {s.sandbox ? <SandboxNotice /> : null}
            <div className="two-col">
              <section className="card" aria-labelledby="sfin-totals" data-testid="seller-finance">
                <h2 id="sfin-totals" className="h3">
                  {t('sfin.net')}
                </h2>
                <DefinitionList
                  items={[
                    [t('sfin.gross'), <Money key="g" fils={s.gross_fils} />],
                    [t('sfin.commission'), <Money key="c" fils={s.commission_fils} />],
                    [t('sfin.refunded'), <Money key="r" fils={s.refunded_fils} />],
                    [t('sfin.net'), <Money key="n" fils={s.net_payable_fils} />],
                  ]}
                />
              </section>
              <section className="card" aria-labelledby="sfin-states">
                <h2 id="sfin-states" className="h3">
                  {t('ful.settlement')}
                </h2>
                <DefinitionList
                  items={[
                    [t('sfin.not_yet'), <Money key="a" fils={s.not_yet_eligible_fils} />],
                    [t('sfin.eligible'), <Money key="b" fils={s.eligible_fils} />],
                    [t('sfin.held'), <Money key="c" fils={s.held_fils} />],
                    [t('sfin.in_payout'), <Money key="d" fils={s.in_payout_fils} />],
                    [t('sfin.paid_out'), <Money key="e" fils={s.paid_out_fils} />],
                    [t('sfin.cb_held'), <Money key="f" fils={s.chargeback_held_fils} />],
                    [t('sfin.cb_lost'), <Money key="g" fils={s.chargeback_lost_fils} />],
                    [
                      t('sfin.recovery_outstanding'),
                      <Money key="h" fils={s.recovery_outstanding_fils} />,
                    ],
                  ]}
                />
                <p className="muted small">{t('ful.payout_note')}</p>
              </section>
            </div>
            <section className="card" aria-labelledby="sfin-payouts">
              <h2 id="sfin-payouts" className="h3">
                {t('sfin.payouts')}
              </h2>
              {s.payouts.length === 0 ? (
                <Empty>
                  <p>{t('sfin.no_payouts')}</p>
                </Empty>
              ) : (
                <div className="table-wrap">
                  <table className="table" data-testid="seller-payouts">
                    <thead>
                      <tr>
                        <th scope="col">{t('payout.list')}</th>
                        <th scope="col">{t('common.status')}</th>
                        <th scope="col">{t('sandbox.amount')}</th>
                        <th scope="col">{t('payout.orders')}</th>
                        <th scope="col">{t('order.created')}</th>
                        <th scope="col">{t('payout.paid_at')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {s.payouts.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <bdi>{p.number}</bdi>
                            {p.sandbox ? (
                              <span className="pill pill-warn small">
                                {t('payment.sandbox_pill')}
                              </span>
                            ) : null}
                          </td>
                          <td>
                            <StateBadge ns="payout" value={p.state} />
                          </td>
                          <td>
                            <Money fils={p.amount_fils} />
                            {p.recovered_fils !== '0' ? (
                              <span className="muted small block">
                                {t('payout.recovered')} <Money fils={p.recovered_fils} />
                              </span>
                            ) : null}
                          </td>
                          <td>{p.order_count}</td>
                          <td>{formatDubaiTime(p.created_at, locale)}</td>
                          <td>{p.paid_at ? formatDubaiTime(p.paid_at, locale) : '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <Statements wsId={wsId} />
            <Chargebacks wsId={wsId} />
          </>
        )}
      </Resource>
    </>
  );
}

export default function SellerFinancePage() {
  return <SellerShell>{(ws) => <Finance wsId={ws.id} />}</SellerShell>;
}
