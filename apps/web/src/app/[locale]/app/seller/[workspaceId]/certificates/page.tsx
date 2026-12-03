'use client';
import type { CertificateItem, SellerProductSummary } from '@app/contracts';
import { useState, type FormEvent } from 'react';
import { useApp, useT } from '@/components/app-context';
import { Resource } from '@/components/resource';
import { sellerApi, SellerShell } from '@/components/seller-shell';
import type { Workspace } from '@/components/session';
import {
  Alert,
  ApiErrorAlert,
  Button,
  Empty,
  Field,
  PageHeader,
  StatusBadge,
  useFieldError,
} from '@/components/ui';
import { formatDubaiTime } from '@/i18n/messages';
import { useMutation, useResource } from '@/lib/use-resource';

const TONE: Record<string, string> = {
  PENDING: 'NEEDS_INFO',
  VERIFIED: 'APPROVED',
  REJECTED: 'REJECTED',
  WITHDRAWN: 'DRAFT',
};

/** Phase 9D (P1-14): the supplier's certificates and their checking status. */
function Certificates({ ws }: { ws: Workspace }) {
  const t = useT();
  const { locale } = useApp();
  const owner = ws.capabilities.includes('company.manage');
  const res = useResource<CertificateItem[]>(`${sellerApi(ws)}/certificates`);
  const products = useResource<SellerProductSummary[]>(owner ? `${sellerApi(ws)}/products` : null, {
    tab: 'all',
    limit: 50,
  });
  const up = useMutation();
  const act = useMutation();
  const fe = useFieldError(up.error);
  const [notice, setNotice] = useState<string | null>(null);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setNotice(null);
    const fd = new FormData(form);
    // Covered products travel as one comma-separated field.
    fd.set('product_ids', fd.getAll('product').map(String).join(','));
    fd.delete('product');
    const r = await up.run<CertificateItem>(`${sellerApi(ws)}/certificates`, {
      method: 'POST',
      form: fd,
    });
    if (r.ok) {
      form.reset();
      setNotice(t('cert.submitted'));
      res.reload();
    }
  }
  async function withdraw(id: string) {
    setNotice(null);
    const r = await act.run(`${sellerApi(ws)}/certificates/${id}/withdraw`, { method: 'POST' });
    if (r.ok) {
      setNotice(t('cert.withdrawn_done'));
      res.reload();
    }
  }
  const general = up.error && Object.keys(up.error.fieldErrors).length === 0 ? up.error : null;
  return (
    <>
      <PageHeader title={t('cert.title')} />
      <p className="muted">{t('cert.intro')}</p>
      {notice ? <Alert kind="success">{notice}</Alert> : null}
      {act.error ? <ApiErrorAlert error={act.error} /> : null}
      <Resource state={res.state} reload={res.reload} lines={3}>
        {(items) =>
          items.length === 0 ? (
            <Empty>
              <p>{t('cert.empty')}</p>
            </Empty>
          ) : (
            <div className="table-wrap">
              <table className="table" data-testid="certificates">
                <thead>
                  <tr>
                    <th scope="col">{t('cert.name')}</th>
                    <th scope="col">{t('cert.issuer')}</th>
                    <th scope="col">{t('cert.valid_until')}</th>
                    <th scope="col">{t('common.status')}</th>
                    {owner ? <th scope="col">{t('common.actions')}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {items.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <strong>{c.name}</strong>
                        {c.number ? (
                          <span className="muted small block">
                            <bdi>{c.number}</bdi>
                          </span>
                        ) : null}
                        {c.issued_on ? (
                          <span className="muted small block">
                            {t('cert.issued_on')}: <bdi>{c.issued_on}</bdi>
                          </span>
                        ) : null}
                        <span className="muted small block">
                          {c.products.length
                            ? t('cert.covers', {
                                products: c.products.map((p) => p.title).join(', '),
                              })
                            : t('cert.covers_company')}
                        </span>
                        <span className="muted small block">
                          {formatDubaiTime(c.created_at, locale)}
                        </span>
                      </td>
                      <td>{c.issuer}</td>
                      <td>
                        {c.valid_until ? <bdi>{c.valid_until}</bdi> : '—'}
                        {c.expired ? (
                          <span className="pill pill-warn small block">{t('cert.expired')}</span>
                        ) : null}
                        {c.expiring_soon ? (
                          <span className="pill pill-warn small block">
                            {t('cert.expiring_soon')}
                          </span>
                        ) : null}
                      </td>
                      <td>
                        <StatusBadge
                          value={TONE[c.state] ?? c.state}
                          label={t(`cert.state.${c.state}`)}
                        />
                        {c.decision_reason ? (
                          <span className="muted small block">
                            {t('cert.reason')}: {c.decision_reason}
                          </span>
                        ) : null}
                      </td>
                      {owner ? (
                        <td>
                          {c.state === 'PENDING' || c.state === 'VERIFIED' ? (
                            <Button
                              variant="secondary"
                              busy={act.busy}
                              onClick={() => void withdraw(c.id)}
                            >
                              {t('cert.withdraw')}
                            </Button>
                          ) : null}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </Resource>
      {owner ? (
        <section className="card" aria-labelledby="cert-up">
          <h2 id="cert-up" className="h3">
            {t('cert.upload')}
          </h2>
          <form onSubmit={submit} data-testid="certificate-upload" noValidate>
            <Field label={t('cert.name')} name="name" required error={fe('name')} />
            <Field label={t('cert.issuer')} name="issuer" required error={fe('issuer')} />
            <Field label={t('cert.number')} name="number" error={fe('number')} />
            <Field
              label={t('cert.issued_on')}
              name="issued_on"
              type="date"
              error={fe('issued_on')}
            />
            <Field
              label={t('cert.valid_until')}
              name="valid_until"
              type="date"
              hint={t('cert.reminder_hint')}
              error={fe('valid_until')}
            />
            <fieldset>
              <legend>{t('cert.products')}</legend>
              <p className="muted small">{t('cert.products_hint')}</p>
              {products.state.status === 'ready' && products.state.data.length ? (
                <ul className="plain-list" data-testid="certificate-products">
                  {products.state.data.map((p) => (
                    <li key={p.id}>
                      <label className="check">
                        <input type="checkbox" name="product" value={p.id} />{' '}
                        <bdi>{p.title_en}</bdi>
                      </label>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">{t('cert.no_products')}</p>
              )}
              {fe('product_ids') ? (
                <p className="field-error" role="alert">
                  {fe('product_ids')}
                </p>
              ) : null}
            </fieldset>
            <Field
              label={t('cert.file')}
              name="file"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              required
              error={fe('file')}
            />
            {general ? <ApiErrorAlert error={general} /> : null}
            <Button type="submit" busy={up.busy}>
              {t('cert.submit')}
            </Button>
          </form>
        </section>
      ) : (
        <p className="muted small">{t('cert.owner_only')}</p>
      )}
    </>
  );
}

export default function SellerCertificatesPage() {
  return <SellerShell>{(ws) => <Certificates ws={ws} />}</SellerShell>;
}
