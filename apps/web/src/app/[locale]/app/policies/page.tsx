'use client';
import type { MyPolicies } from '@app/contracts';
import Link from 'next/link';
import { useState } from 'react';
import { errorText, useApp, useT } from '@/components/app-context';
import { POLICY_SLUGS, usePolicyName } from '@/components/policy-ui';
import { Resource } from '@/components/resource';
import { AppShell } from '@/components/session';
import { Alert, Button, Empty, PageHeader, StatusBadge } from '@/components/ui';
import { formatDate, formatDubaiTime, type MessageKey } from '@/i18n/messages';
import { useMutation, useResource } from '@/lib/use-resource';

/** Phase 9F: policies to re-accept after an approved material change, and acceptance history. */
function PoliciesBody() {
  const { locale } = useApp();
  const t = useT();
  const name = usePolicyName();
  const { state, reload, setData } = useResource<MyPolicies>('/me/policies');
  const m = useMutation();
  const [agree, setAgree] = useState(false);
  const [done, setDone] = useState(false);

  return (
    <>
      <PageHeader title={t('policy.my_title')} />
      <Resource state={state} reload={reload}>
        {(d) => (
          <>
            {done ? <Alert kind="success">{t('policy.accepted_ok')}</Alert> : null}
            <section className="card" aria-labelledby="pol-pending">
              <h2 id="pol-pending">{t('policy.pending_title')}</h2>
              {d.pending.length === 0 ? (
                <Empty>{t('policy.pending_none')}</Empty>
              ) : (
                <>
                  <p>{t('policy.pending_intro')}</p>
                  <ul className="list" data-testid="policy-pending">
                    {d.pending.map((p) => (
                      <li key={`${p.id}-${p.company_id ?? 'me'}`} className="list-row">
                        <Link
                          href={`/${locale}/legal/${POLICY_SLUGS[p.kind]}?version=${encodeURIComponent(p.version)}`}
                          target="_blank"
                          rel="noopener"
                        >
                          {name(p.kind)}
                        </Link>{' '}
                        <span className="muted">
                          {t('policy.version_n', { v: p.version })}
                          {p.effective_at
                            ? ` · ${t('policy.effective', { date: formatDate(p.effective_at, locale) })}`
                            : ''}
                          {' · '}
                          {p.company_name ? <bdi>{p.company_name}</bdi> : t('policy.for_you')}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <label className="check">
                    <input
                      type="checkbox"
                      checked={agree}
                      onChange={(e) => setAgree(e.target.checked)}
                    />
                    <span>{t('policy.accept_pending_label')}</span>
                  </label>
                  {m.error ? <Alert kind="error">{errorText(locale, m.error)}</Alert> : null}
                  <Button
                    type="button"
                    busy={m.busy}
                    disabled={!agree}
                    onClick={async () => {
                      const r = await m.run<MyPolicies>('/me/policies/accept', {
                        method: 'POST',
                        body: {
                          items: d.pending.map((p) => ({
                            policy_version_id: p.id,
                            company_id: p.company_id ?? undefined,
                          })),
                        },
                      });
                      if (r.ok) {
                        setData(r.data);
                        setAgree(false);
                        setDone(true);
                      }
                    }}
                  >
                    {t('policy.accept_pending')}
                  </Button>
                </>
              )}
            </section>
            <section className="card" aria-labelledby="pol-history">
              <h2 id="pol-history">{t('policy.history_title')}</h2>
              {d.history.length === 0 ? (
                <Empty>{t('policy.history_none')}</Empty>
              ) : (
                <div className="table-wrap">
                  <table className="table" data-testid="policy-history">
                    <thead>
                      <tr>
                        <th scope="col">{t('policy.col.policy')}</th>
                        <th scope="col">{t('policy.col.version')}</th>
                        <th scope="col">{t('policy.col.when')}</th>
                        <th scope="col">{t('policy.col.context')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {d.history.map((h) => (
                        <tr key={h.id}>
                          <td>
                            {name(h.kind)}
                            {h.company_name ? (
                              <div className="muted">
                                <bdi>{h.company_name}</bdi>
                              </div>
                            ) : null}
                          </td>
                          <td>
                            <bdi>{h.version}</bdi>{' '}
                            <StatusBadge
                              value={h.version_state}
                              label={t(`policy.state.${h.version_state}` as MessageKey)}
                            />
                          </td>
                          <td>{formatDubaiTime(h.accepted_at, locale)}</td>
                          <td>{t(`policy.context.${h.context}` as MessageKey)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </Resource>
    </>
  );
}

export default function MyPoliciesPage() {
  return (
    <AppShell>
      <PoliciesBody />
    </AppShell>
  );
}
