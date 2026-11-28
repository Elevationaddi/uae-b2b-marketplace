'use client';
import type { BuyerSpend } from '@app/contracts';
import Link from 'next/link';
import { useApp, useT } from '@/components/app-context';
import { buyerApi, BuyerShell } from '@/components/buyer-shell';
import { Money } from '@/components/catalog-ui';
import { Resource } from '@/components/resource';
import type { Workspace } from '@/components/session';
import { Empty, PageHeader } from '@/components/ui';
import { useResource } from '@/lib/use-resource';

/** "2026-11" → "Nov 2026" / "نوفمبر 2026" (calendar month, no time zone shift). */
function monthLabel(month: string, locale: string) {
  const [y, m] = month.split('-').map(Number);
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y!, m! - 1, 1)));
}

/**
 * FD-21 B: monthly spend in AED for the last 12 months (Dubai time), computed by the server from
 * paid orders. Bars are relative to the largest month; the table carries the exact figures.
 */
function Spend({ ws, base }: { ws: Workspace; base: string }) {
  const t = useT();
  const { locale } = useApp();
  const { state, reload } = useResource<BuyerSpend>(`${buyerApi(ws)}/spend`);
  return (
    <>
      <PageHeader title={t('spend.title')} />
      <p className="muted">{t('spend.intro')}</p>
      <Resource state={state} reload={reload}>
        {(d) => {
          const max = d.months.reduce(
            (m, x) => (BigInt(x.net_fils) > m ? BigInt(x.net_fils) : m),
            0n,
          );
          if (max === 0n)
            return (
              <Empty>
                <p>{t('spend.empty')}</p>
                <Link href={`${base}/orders`}>{t('buyer.nav.orders')}</Link>
              </Empty>
            );
          return (
            <section className="card" aria-labelledby="spend-h">
              <h2 id="spend-h" className="h3">
                {t('spend.total_12')} <Money fils={d.total_net_fils} />
              </h2>
              <div className="table-wrap">
                <table data-testid="spend-table">
                  <caption className="sr-only">{t('spend.caption')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('spend.month')}</th>
                      <th scope="col">{t('spend.orders')}</th>
                      <th scope="col">{t('spend.paid')}</th>
                      <th scope="col">{t('spend.refunded')}</th>
                      <th scope="col">{t('spend.net')}</th>
                      <th scope="col" aria-hidden="true" className="spend-bar-col" />
                    </tr>
                  </thead>
                  <tbody>
                    {d.months.map((x) => {
                      const pct = Number((BigInt(x.net_fils) * 1000n) / max) / 10;
                      return (
                        <tr key={x.month}>
                          <th scope="row">{monthLabel(x.month, locale)}</th>
                          <td>{x.orders}</td>
                          <td>
                            <Money fils={x.gross_fils} />
                          </td>
                          <td>
                            <Money fils={x.refunded_fils} />
                          </td>
                          <td>
                            <strong>
                              <Money fils={x.net_fils} />
                            </strong>
                          </td>
                          <td aria-hidden="true" className="spend-bar-col">
                            <span className="spend-bar" style={{ inlineSize: `${pct}%` }} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="muted small">{t('spend.note')}</p>
            </section>
          );
        }}
      </Resource>
    </>
  );
}

export default function SpendPage() {
  return <BuyerShell>{(ws, base) => <Spend ws={ws} base={base} />}</BuyerShell>;
}
