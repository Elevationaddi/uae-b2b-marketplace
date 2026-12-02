'use client';
import type { ReorderResult } from '@app/contracts';
import Link from 'next/link';
import { useState } from 'react';
import { useApp, useT } from './app-context';
import { Money } from './catalog-ui';
import { Alert, ApiErrorAlert, Button } from './ui';
import { tDynamic } from '@/i18n/messages';
import { useMutation } from '@/lib/use-resource';

/**
 * P1-06 "Buy again": puts an earlier catalogue order's lines back in the cart at today's prices
 * (the server checks each line as it would any cart addition) and says what could not be added.
 */
export function ReorderButton({
  apiBase,
  orderId,
  cartHref,
}: {
  apiBase: string;
  orderId: string;
  cartHref: string;
}) {
  const t = useT();
  const { locale } = useApp();
  const m = useMutation();
  const [result, setResult] = useState<ReorderResult | null>(null);
  async function go() {
    setResult(null);
    const r = await m.run<ReorderResult>(`${apiBase}/orders/${orderId}/reorder`, {
      method: 'POST',
    });
    if (r.ok) setResult(r.data);
  }
  return (
    <section aria-labelledby="reorder-h" data-testid="reorder">
      <h2 id="reorder-h" className="sr-only">
        {t('reorder.button')}
      </h2>
      <Button variant="secondary" busy={m.busy} onClick={() => void go()}>
        {t('reorder.button')}
      </Button>
      {m.error ? <ApiErrorAlert error={m.error} /> : null}
      {result ? (
        <div>
          {result.added.length ? (
            <Alert kind="success">
              <p>{t('reorder.added', { count: result.added.length })}</p>
              <ul className="plain-list small">
                {result.added.map((a, i) => (
                  <li key={`${a.title}:${i}`}>
                    <bdi>{a.title}</bdi> × {a.quantity}
                    {a.unit_price_fils !== a.previous_unit_price_fils ? (
                      <span className="block muted">
                        {t('reorder.price_changed')} <Money fils={a.previous_unit_price_fils} /> →{' '}
                        <Money fils={a.unit_price_fils} />
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
              <p>
                <Link href={cartHref}>{t('reorder.go_to_cart')}</Link>
              </p>
            </Alert>
          ) : null}
          {result.unavailable.length ? (
            <Alert kind="warning">
              <p>{t('reorder.unavailable')}</p>
              <ul className="plain-list small">
                {result.unavailable.map((u, i) => (
                  <li key={`${u.title}:${i}`}>
                    <bdi>{u.title}</bdi> × {u.quantity}:{' '}
                    {tDynamic(locale, `reorder.reason.${u.reason}`, 'reorder.reason.other')}
                  </li>
                ))}
              </ul>
            </Alert>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
