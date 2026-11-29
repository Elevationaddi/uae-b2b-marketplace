'use client';
import type { AdminDataRights, CompanyDataRights } from '@app/contracts';
import { useState, type FormEvent } from 'react';
import { formatDubaiTime, type MessageKey } from '@/i18n/messages';
import { useMutation, useResource } from '@/lib/use-resource';
import { useApp, useT } from './app-context';
import { Resource } from './resource';
import { Alert, ApiErrorAlert, Button, SelectField, TextArea, useFieldError } from './ui';

/**
 * C-19: the company's own data download and closure request (owners act; other members see the
 * state). Legal holds are internal to compliance and never appear here.
 */
export function CompanyDataRightsCard({ companyId }: { companyId: string }) {
  const t = useT();
  const { locale } = useApp();
  const path = `/companies/${companyId}/data-rights`;
  const res = useResource<CompanyDataRights>(path);
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [reason, setReason] = useState('');
  const run = async (sub: string, body?: unknown) => {
    const r = await m.run<CompanyDataRights>(`${path}${sub}`, { method: 'POST', body });
    if (r.ok) {
      res.setData(r.data);
      setReason('');
    }
  };
  return (
    <section className="card" aria-labelledby="dr-heading" data-testid="data-rights">
      <h2 id="dr-heading" className="h3">
        {t('dr.title')}
      </h2>
      <Resource state={res.state} reload={res.reload} lines={3}>
        {(d) => (
          <>
            {d.closed_at ? (
              <Alert kind="info">
                {t('dr.closed', { date: formatDubaiTime(d.closed_at, locale) })}
              </Alert>
            ) : null}
            {m.error && Object.keys(m.error.fieldErrors).length === 0 ? (
              <ApiErrorAlert error={m.error} />
            ) : null}
            <h3 className="h4">{t('dr.export_title')}</h3>
            <p className="muted small">{t('dr.export_hint')}</p>
            {d.can_manage ? (
              <>
                <Button
                  type="button"
                  variant="secondary"
                  busy={m.busy}
                  onClick={() => run('/exports')}
                >
                  {t('dr.export_create')}
                </Button>
                {d.exports.length ? (
                  <ul className="plain">
                    {d.exports.map((e) => (
                      <li key={e.id}>
                        {formatDubaiTime(e.created_at, locale)} · {Math.ceil(e.bytes / 1024)} KB ·{' '}
                        {e.available ? (
                          <a href={`/api/v1${path}/exports/${e.id}/download`}>{t('dr.download')}</a>
                        ) : (
                          <span className="muted">
                            {e.mine ? t('dr.expired') : t('dr.other_owner')}
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : (
              <p className="muted small">{t('dr.owner_only')}</p>
            )}
            <h3 className="h4">{t('dr.closure_title')}</h3>
            {d.closure ? (
              <p>
                {t(`dr.closure_state.${d.closure.state}` as MessageKey)} ·{' '}
                {formatDubaiTime(d.closure.created_at, locale)}
                {d.closure.decision_reason ? (
                  <>
                    <br />
                    <span className="pre-wrap">{d.closure.decision_reason}</span>
                  </>
                ) : null}
              </p>
            ) : null}
            {d.can_manage && !d.closed_at ? (
              d.closure?.state === 'REQUESTED' ? (
                <Button
                  type="button"
                  variant="secondary"
                  busy={m.busy}
                  onClick={() => run('/closure/withdraw')}
                >
                  {t('dr.closure_withdraw')}
                </Button>
              ) : (
                <form
                  noValidate
                  onSubmit={(e: FormEvent<HTMLFormElement>) => {
                    e.preventDefault();
                    void run('/closure', { reason });
                  }}
                >
                  <p className="muted small">{t('dr.closure_hint')}</p>
                  <TextArea
                    label={t('dr.closure_reason')}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    required
                    rows={2}
                    maxLength={1000}
                    error={fe('reason')}
                  />
                  <Button type="submit" variant="danger" busy={m.busy}>
                    {t('dr.closure_request')}
                  </Button>
                </form>
              )
            ) : null}
          </>
        )}
      </Resource>
    </section>
  );
}

/** C-19 compliance view: legal holds, closure requests and what blocks a closure now. */
export function AdminDataRightsCard({ companyId }: { companyId: string }) {
  const t = useT();
  const { locale } = useApp();
  const path = `/admin/companies/${companyId}/data-rights`;
  const res = useResource<AdminDataRights>(path);
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [reason, setReason] = useState('');
  const [decision, setDecision] = useState('reject');
  const run = async (url: string, body: unknown) => {
    const r = await m.run<AdminDataRights>(url, { method: 'POST', body });
    if (r.ok) {
      res.setData(r.data);
      setReason('');
    }
    return r.ok;
  };
  return (
    <section className="card" aria-labelledby="adr-heading" data-testid="admin-data-rights">
      <h2 id="adr-heading" className="h3">
        {t('dr.admin_title')}
      </h2>
      <Resource state={res.state} reload={res.reload} lines={3}>
        {(d) => {
          const open = d.closure_requests.find((r) => r.state === 'REQUESTED');
          const active = d.legal_holds.filter((h) => !h.released_at);
          return (
            <>
              {d.closed_at ? (
                <Alert kind="info">
                  {t('dr.closed', { date: formatDubaiTime(d.closed_at, locale) })}
                </Alert>
              ) : null}
              {m.error && Object.keys(m.error.fieldErrors).length === 0 ? (
                <ApiErrorAlert error={m.error} />
              ) : null}
              {m.error?.fieldErrors?.blockers ? (
                <Alert kind="warning">
                  {m.error.fieldErrors.blockers
                    .split(',')
                    .map((b) => t(`dr.blocker.${b}` as MessageKey))
                    .join(' · ')}
                </Alert>
              ) : null}
              <h3 className="h4">{t('dr.holds')}</h3>
              {d.legal_holds.length === 0 ? <p className="muted">{t('common.none')}</p> : null}
              <ul className="plain">
                {d.legal_holds.map((h) => (
                  <li key={h.id}>
                    <strong>{h.released_at ? t('dr.hold_released') : t('dr.hold_active')}</strong> ·{' '}
                    {formatDubaiTime(h.placed_at, locale)} · {h.reason}
                    {!h.released_at ? (
                      <>
                        {' '}
                        <Button
                          type="button"
                          variant="secondary"
                          busy={m.busy}
                          onClick={() => run(`/admin/legal-holds/${h.id}/release`, { reason })}
                        >
                          {t('dr.hold_release')}
                        </Button>
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
              {!d.closed_at && d.blockers.length ? (
                <p className="muted small">
                  {t('dr.blockers_now')}{' '}
                  {d.blockers.map((b) => t(`dr.blocker.${b}` as MessageKey)).join(' · ')}
                </p>
              ) : null}
              <TextArea
                label={t('dr.admin_reason')}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
                rows={2}
                maxLength={1000}
                hint={t('dr.admin_reason_hint')}
                error={fe('reason')}
              />
              <div className="actions">
                <Button
                  type="button"
                  variant="secondary"
                  busy={m.busy}
                  onClick={() => run(`/admin/companies/${companyId}/legal-holds`, { reason })}
                >
                  {active.length ? t('dr.hold_place_another') : t('dr.hold_place')}
                </Button>
              </div>
              {open ? (
                <form
                  className="subcard"
                  noValidate
                  onSubmit={(e: FormEvent<HTMLFormElement>) => {
                    e.preventDefault();
                    void run(`/admin/closure-requests/${open.id}/decide`, {
                      approve: decision === 'approve',
                      reason,
                    });
                  }}
                >
                  <h3 className="h4">{t('dr.closure_title')}</h3>
                  <p className="pre-wrap">{open.reason}</p>
                  <SelectField
                    label={t('dr.decision')}
                    value={decision}
                    onChange={(e) => setDecision(e.target.value)}
                    options={[
                      { value: 'reject', label: t('dr.decision.reject') },
                      { value: 'approve', label: t('dr.decision.approve') },
                    ]}
                  />
                  <Button type="submit" busy={m.busy}>
                    {t('dr.decision_submit')}
                  </Button>
                </form>
              ) : null}
            </>
          );
        }}
      </Resource>
    </section>
  );
}
