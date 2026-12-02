'use client';
import { CERTIFICATE_STATES, type AdminCertificateItem } from '@app/contracts';
import { useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { useApp, useT } from '@/components/app-context';
import { Resource } from '@/components/resource';
import {
  Alert,
  ApiErrorAlert,
  Button,
  Empty,
  Field,
  PageHeader,
  Pager,
  StatusBadge,
  useFieldError,
} from '@/components/ui';
import { formatDubaiTime } from '@/i18n/messages';
import { useCursor, useMutation, useResource } from '@/lib/use-resource';

function Decide({ c, onDone }: { c: AdminCertificateItem; onDone: () => void }) {
  const t = useT();
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [reason, setReason] = useState('');
  async function decide(decision: 'VERIFIED' | 'REJECTED') {
    const r = await m.run(`/admin/certificates/${c.id}/decide`, {
      method: 'POST',
      body: { decision, ...(reason.trim() ? { reason: reason.trim() } : {}) },
    });
    if (r.ok) onDone();
  }
  const general = m.error && Object.keys(m.error.fieldErrors).length === 0 ? m.error : null;
  return (
    <div data-testid="certificate-decide">
      <Field
        label={t('cert.reject_reason')}
        name={`reason-${c.id}`}
        value={reason}
        onChange={(e) => setReason(e.currentTarget.value)}
        error={fe('reason')}
      />
      {general ? <ApiErrorAlert error={general} /> : null}
      <div className="row-actions">
        <Button busy={m.busy} onClick={() => void decide('VERIFIED')}>
          {t('cert.verify')}
        </Button>
        <Button variant="danger" busy={m.busy} onClick={() => void decide('REJECTED')}>
          {t('cert.reject')}
        </Button>
      </div>
    </div>
  );
}

/** Phase 9D (P1-14): compliance checks supplier certificates. */
function Certificates() {
  const t = useT();
  const { locale } = useApp();
  const [state, setState] = useState<(typeof CERTIFICATE_STATES)[number]>('PENDING');
  const pager = useCursor();
  const res = useResource<AdminCertificateItem[]>('/admin/certificates', {
    state,
    cursor: pager.cursor,
  });
  const [done, setDone] = useState(false);
  return (
    <>
      <PageHeader title={t('cert.admin_title')} />
      <p className="muted">{t('cert.admin_intro')}</p>
      {done ? <Alert kind="success">{t('cert.decided')}</Alert> : null}
      <div className="tabs" role="tablist">
        {CERTIFICATE_STATES.map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={state === s}
            onClick={() => {
              setState(s);
              pager.first();
            }}
          >
            {t(`cert.state.${s}`)}
          </button>
        ))}
      </div>
      <Resource state={res.state} reload={res.reload} lines={4}>
        {(items, next) =>
          items.length === 0 ? (
            <Empty>
              <p>{t('cert.none_in_state')}</p>
            </Empty>
          ) : (
            <>
              <ul className="plain-list" data-testid="admin-certificates">
                {items.map((c) => (
                  <li key={c.id} className="card">
                    <p>
                      <strong>{c.name}</strong> · {c.issuer}
                      {c.number ? (
                        <>
                          {' '}
                          · <bdi>{c.number}</bdi>
                        </>
                      ) : null}
                    </p>
                    <p className="muted small">
                      {t('cert.company')}: <bdi>{c.company_name}</bdi> ·{' '}
                      {formatDubaiTime(c.created_at, locale)}
                      {c.valid_until ? (
                        <>
                          {' '}
                          · {t('cert.valid_until')}: <bdi>{c.valid_until}</bdi>
                        </>
                      ) : null}
                      {c.issued_on ? (
                        <>
                          {' '}
                          · {t('cert.issued_on')}: <bdi>{c.issued_on}</bdi>
                        </>
                      ) : null}
                    </p>
                    <p className="muted small">
                      {c.products.length
                        ? t('cert.covers', { products: c.products.map((p) => p.title).join(', ') })
                        : t('cert.covers_company')}
                    </p>
                    <p>
                      <StatusBadge
                        value={
                          c.state === 'VERIFIED'
                            ? 'APPROVED'
                            : c.state === 'PENDING'
                              ? 'NEEDS_INFO'
                              : 'REJECTED'
                        }
                        label={t(`cert.state.${c.state}`)}
                      />
                      {c.expired ? (
                        <span className="pill pill-warn small">{t('cert.expired')}</span>
                      ) : null}
                      {c.decision_reason ? (
                        <span className="muted small block">
                          {t('cert.reason')}: {c.decision_reason}
                        </span>
                      ) : null}
                    </p>
                    {c.file_scan === 'CLEAN' ? (
                      <p>
                        <a href={`/api/v1/admin/certificates/${c.id}/file`}>{t('cert.download')}</a>
                      </p>
                    ) : null}
                    {c.state === 'PENDING' ? (
                      <Decide
                        c={c}
                        onDone={() => {
                          setDone(true);
                          res.reload();
                        }}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
              <Pager
                hasPrev={pager.hasPrev}
                nextCursor={next}
                onFirst={pager.first}
                onNext={pager.next}
              />
            </>
          )
        }
      </Resource>
    </>
  );
}

export default function AdminCertificatesPage() {
  return (
    <AdminShell require="admin.verification.review">
      <Certificates />
    </AdminShell>
  );
}
