'use client';
import type { BulkUpdateResult } from '@app/contracts';
import { useState, type FormEvent } from 'react';
import { useApp, useT } from '@/components/app-context';
import { sellerApi, SellerShell } from '@/components/seller-shell';
import type { Workspace } from '@/components/session';
import { Alert, ApiErrorAlert, Button, Field, PageHeader, useFieldError } from '@/components/ui';
import { tDynamic } from '@/i18n/messages';
import { useMutation } from '@/lib/use-resource';

/** Founder Phase 9 section 6: bulk stock and price update from the catalogue export. */
function BulkUpdate({ ws }: { ws: Workspace }) {
  const t = useT();
  const { locale } = useApp();
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [result, setResult] = useState<BulkUpdateResult | null>(null);
  const canEdit =
    ws.capabilities.includes('seller.catalog.edit') ||
    ws.capabilities.includes('seller.inventory.ship');
  async function send(form: HTMLFormElement, dryRun: boolean) {
    const fd = new FormData(form);
    fd.set('dry_run', String(dryRun));
    setResult(null);
    const r = await m.run<BulkUpdateResult>(`${sellerApi(ws)}/bulk-update`, {
      method: 'POST',
      form: fd,
    });
    if (!r.ok) return;
    setResult(r.data);
    if (r.data.applied) form.reset();
  }
  const general = m.error && Object.keys(m.error.fieldErrors).length === 0 ? m.error : null;
  return (
    <>
      <PageHeader title={t('bulk.title')} />
      <p className="muted">{t('bulk.intro')}</p>
      <p>
        <a
          className="btn btn-secondary"
          href={`/api/v1${sellerApi(ws)}/catalog-export.csv`}
          download
        >
          {t('bulk.export')}
        </a>
      </p>
      <p className="muted small">{t('bulk.columns')}</p>
      {canEdit ? (
        <section className="card" aria-labelledby="bulk-form">
          <h2 id="bulk-form" className="h3">
            {t('bulk.file')}
          </h2>
          <form
            data-testid="bulk-update"
            noValidate
            onSubmit={(e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              void send(e.currentTarget, false);
            }}
          >
            <Field
              label={t('bulk.file')}
              name="file"
              type="file"
              accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              required
              error={fe('file')}
            />
            {general ? <ApiErrorAlert error={general} /> : null}
            {result && !result.valid ? (
              <div className="alert alert-error" role="alert" data-testid="bulk-errors">
                <p className="alert-title">{t('bulk.invalid')}</p>
                <ul className="plain-list small">
                  {result.errors.map((e) => (
                    <li key={`${e.row}:${e.field}:${e.problem}`}>
                      {t('pimp.row_error', {
                        row: e.row,
                        field: e.field,
                        problem: tDynamic(
                          locale,
                          `bulk.problem.${e.problem}`,
                          'pimp.problem.invalid',
                        ),
                      })}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {result && result.valid ? (
              <Alert kind="success">
                {result.applied
                  ? t('bulk.applied', { count: result.changes.length })
                  : result.dry_run
                    ? t('bulk.checked', {
                        count: result.changes.length,
                        unchanged: result.unchanged,
                      })
                    : t('bulk.nothing')}
              </Alert>
            ) : null}
            {result && result.valid && result.changes.length > 0 ? (
              <div className="table-wrap">
                <table className="table" data-testid="bulk-changes">
                  <caption className="sr-only">{t('bulk.changes')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('bulk.col.sku')}</th>
                      <th scope="col">{t('bulk.col.product')}</th>
                      <th scope="col">{t('bulk.col.stock')}</th>
                      <th scope="col">{t('bulk.col.prices')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.changes.map((c) => (
                      <tr key={c.sku_id}>
                        <td>
                          <bdi>{c.sku_code}</bdi>
                        </td>
                        <td>
                          <bdi>{c.product_title}</bdi>
                        </td>
                        <td dir="ltr">{c.on_hand ? `${c.on_hand.from} → ${c.on_hand.to}` : '—'}</td>
                        <td dir="ltr">
                          {c.pricing
                            ? `${c.pricing.from || '—'} → ${c.pricing.to || '—'} (MOQ ${c.pricing.moq.to}, ×${c.pricing.order_increment.to})`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <div className="row-actions">
              <Button
                type="button"
                variant="secondary"
                busy={m.busy}
                onClick={(e) => {
                  const form = (e.currentTarget as HTMLButtonElement).form;
                  if (form) void send(form, true);
                }}
              >
                {t('bulk.check')}
              </Button>
              <Button type="submit" busy={m.busy}>
                {t('bulk.apply')}
              </Button>
            </div>
          </form>
        </section>
      ) : (
        <Alert kind="info">{t('bulk.read_only')}</Alert>
      )}
    </>
  );
}

export default function SellerBulkUpdatePage() {
  return <SellerShell>{(ws) => <BulkUpdate ws={ws} />}</SellerShell>;
}
