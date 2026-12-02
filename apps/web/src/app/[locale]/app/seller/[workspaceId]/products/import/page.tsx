'use client';
import type { CategoryNode, ProductImportResult } from '@app/contracts';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { useApp, useT } from '@/components/app-context';
import { useLocalized } from '@/components/catalog-ui';
import { Resource } from '@/components/resource';
import { sellerApi, SellerShell } from '@/components/seller-shell';
import type { Workspace } from '@/components/session';
import { Alert, ApiErrorAlert, Button, Field, PageHeader, useFieldError } from '@/components/ui';
import { tDynamic } from '@/i18n/messages';
import { useMutation, useResource } from '@/lib/use-resource';

/** P1-09: check, then import a CSV/XLSX file of products as drafts (all rows or none). */
function ImportProducts({ ws, base }: { ws: Workspace; base: string }) {
  const t = useT();
  const { locale } = useApp();
  const L = useLocalized();
  const m = useMutation();
  const fe = useFieldError(m.error);
  const cats = useResource<CategoryNode[]>('/marketplace/categories');
  const [result, setResult] = useState<ProductImportResult | null>(null);
  async function send(form: HTMLFormElement, dryRun: boolean) {
    const fd = new FormData(form);
    fd.set('dry_run', String(dryRun));
    setResult(null);
    const r = await m.run<ProductImportResult>(`${sellerApi(ws)}/product-import`, {
      method: 'POST',
      form: fd,
    });
    if (!r.ok) return;
    setResult(r.data);
    if (!r.data.dry_run && r.data.valid) form.reset();
  }
  const general = m.error && Object.keys(m.error.fieldErrors).length === 0 ? m.error : null;
  return (
    <>
      <PageHeader title={t('pimp.title')} />
      <p className="muted">{t('pimp.intro')}</p>
      <p>
        <a
          className="btn btn-secondary"
          href={`/api/v1${sellerApi(ws)}/product-import/template`}
          download
        >
          {t('pimp.template')}
        </a>
      </p>
      <p className="muted small">{t('pimp.columns')}</p>
      <section className="card" aria-labelledby="pimp-form">
        <h2 id="pimp-form" className="h3">
          {t('pimp.file')}
        </h2>
        <form
          data-testid="product-import"
          noValidate
          onSubmit={(e: FormEvent<HTMLFormElement>) => {
            e.preventDefault();
            void send(e.currentTarget, false);
          }}
        >
          <Field
            label={t('pimp.file')}
            name="file"
            type="file"
            accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            required
            error={fe('file')}
          />
          {general ? <ApiErrorAlert error={general} /> : null}
          {result ? (
            result.valid ? (
              result.dry_run ? (
                <Alert kind="success">{t('pimp.valid', { rows: result.rows })}</Alert>
              ) : (
                <Alert kind="success">
                  <p>{t('pimp.done', { count: result.created.length })}</p>
                  <ul className="plain-list small" data-testid="import-created">
                    {result.created.slice(0, 20).map((c) => (
                      <li key={c.id}>
                        <Link href={`${base}/products/${c.id}`}>
                          <bdi>{c.sku_code}</bdi> · <bdi>{c.title_en}</bdi>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </Alert>
              )
            ) : (
              <div className="alert alert-error" role="alert" data-testid="import-errors">
                <p className="alert-title">{t('pimp.invalid')}</p>
                <ul className="plain-list small">
                  {result.errors.map((e) => (
                    <li key={`${e.row}:${e.field}:${e.problem}`}>
                      {t('pimp.row_error', {
                        row: e.row,
                        field: e.field,
                        problem: tDynamic(
                          locale,
                          `pimp.problem.${e.problem}`,
                          'pimp.problem.invalid',
                        ),
                      })}
                    </li>
                  ))}
                </ul>
              </div>
            )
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
              {t('pimp.check')}
            </Button>
            <Button type="submit" busy={m.busy}>
              {t('pimp.import')}
            </Button>
          </div>
        </form>
      </section>
      <section className="card" aria-labelledby="pimp-cats">
        <h2 id="pimp-cats" className="h3">
          {t('pimp.categories')}
        </h2>
        <p className="muted small">{t('pimp.categories_help')}</p>
        <Resource state={cats.state} reload={cats.reload} lines={3}>
          {(list) => (
            <ul className="plain-list small" data-testid="import-categories">
              {list
                .flatMap((c) => [c, ...c.children])
                .map((c) => (
                  <li key={c.id}>
                    <code dir="ltr">{c.slug}</code> · {L(c.name_en, c.name_ar)}
                  </li>
                ))}
            </ul>
          )}
        </Resource>
      </section>
    </>
  );
}

export default function SellerProductImportPage() {
  return <SellerShell>{(ws, base) => <ImportProducts ws={ws} base={base} />}</SellerShell>;
}
