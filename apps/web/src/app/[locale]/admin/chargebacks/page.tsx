'use client';
import {
  CHARGEBACK_STATES,
  type ChargebackItem,
  type ChargebackSummary,
  type SupplierRecoveryItem,
} from '@app/contracts';
import { useState, type FormEvent } from 'react';
import { AdminShell, useAdmin } from '@/components/admin-shell';
import { useApp, useT } from '@/components/app-context';
import { Money } from '@/components/catalog-ui';
import { SandboxNotice } from '@/components/commerce-ui';
import { StateBadge } from '@/components/fulfilment-ui';
import { Resource } from '@/components/resource';
import {
  Alert,
  ApiErrorAlert,
  Button,
  ConfirmDialog,
  DefinitionList,
  Empty,
  Field,
  PageHeader,
  Pager,
  SelectField,
  TextArea,
  useFieldError,
} from '@/components/ui';
import { formatDubaiTime, tDynamic } from '@/i18n/messages';
import { useCursor, useMutation, useResource } from '@/lib/use-resource';

const generalError = (e: ReturnType<typeof useMutation>['error']) =>
  e && Object.keys(e.fieldErrors).length === 0 ? e : null;

/** Sandbox only: the simulated card network opens a chargeback on an order. */
function SimulateChargeback({ onDone }: { onDone: () => void }) {
  const t = useT();
  const { locale } = useApp();
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [ok, setOk] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setOk(false);
    const form = e.currentTarget;
    const fd = new FormData(form);
    const r = await m.run('/admin/sandbox/chargebacks', {
      method: 'POST',
      body: {
        order_id: String(fd.get('order_id') ?? '').trim(),
        amount_fils: String(fd.get('amount_fils') ?? '').trim(),
        reason_code: String(fd.get('reason_code') ?? 'fraudulent'),
      },
    });
    if (r.ok) {
      form.reset();
      setOk(true);
      onDone();
    }
  }
  return (
    <section className="card" aria-labelledby="cb-sim">
      <h2 id="cb-sim" className="h3">
        {t('cb.simulate')} <span className="pill pill-warn small">{t('payment.sandbox_pill')}</span>
      </h2>
      <p className="muted small">{t('cb.simulate_intro')}</p>
      <form onSubmit={submit} data-testid="cb-simulate" noValidate>
        {ok ? <Alert kind="success">{t('cb.simulated')}</Alert> : null}
        <Field label={t('hold.order_id')} name="order_id" required error={fe('order_id')} />
        <Field
          label={t('cb.amount_fils')}
          name="amount_fils"
          inputMode="numeric"
          required
          error={fe('amount_fils')}
        />
        <SelectField
          label={t('cb.reason')}
          name="reason_code"
          options={['fraudulent', 'product_not_received', 'not_as_described', 'duplicate'].map(
            (k) => ({ value: k, label: tDynamic(locale, `cb.reason.${k}`, 'cb.reason.other') }),
          )}
        />
        {generalError(m.error) ? <ApiErrorAlert error={m.error!} /> : null}
        <Button type="submit" busy={m.busy}>
          {t('cb.simulate')}
        </Button>
      </form>
    </section>
  );
}

function Evidence({ cb, onDone }: { cb: ChargebackItem; onDone: () => void }) {
  const t = useT();
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(cb.evidence_note ?? '');
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t('cb.evidence')}
      </Button>
      <ConfirmDialog
        open={open}
        title={t('cb.evidence_title', { number: cb.number })}
        confirmLabel={t('common.save')}
        busy={m.busy}
        error={generalError(m.error)}
        onClose={() => {
          setOpen(false);
          m.setError(null);
        }}
        onConfirm={async () => {
          const r = await m.run(`/admin/chargebacks/${cb.id}/evidence`, {
            method: 'POST',
            body: { note },
          });
          if (r.ok) {
            setOpen(false);
            onDone();
          }
        }}
      >
        <p className="muted small">{t('cb.evidence_help')}</p>
        <TextArea
          label={t('cb.evidence_note')}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          required
          rows={4}
          error={fe('note')}
        />
      </ConfirmDialog>
    </>
  );
}

function SandboxDecide({ cb, onDone }: { cb: ChargebackItem; onDone: () => void }) {
  const t = useT();
  const m = useMutation();
  const [done, setDone] = useState(false);
  async function decide(outcome: 'won' | 'lost') {
    const r = await m.run(`/admin/sandbox/chargebacks/${cb.id}/decide`, {
      method: 'POST',
      body: { outcome },
    });
    if (r.ok) {
      setDone(true);
      onDone();
    }
  }
  if (done) return <span className="muted small">{t('cb.decision_queued')}</span>;
  return (
    <span className="row-actions">
      <Button variant="secondary" busy={m.busy} onClick={() => decide('won')}>
        {t('cb.sandbox_won')}
      </Button>
      <Button variant="secondary" busy={m.busy} onClick={() => decide('lost')}>
        {t('cb.sandbox_lost')}
      </Button>
      {m.error ? <ApiErrorAlert error={m.error} /> : null}
    </span>
  );
}

function Chargebacks({ tools, onChange }: { tools: boolean; onChange: () => void }) {
  const t = useT();
  const canNote = useAdmin().capabilities.includes('admin.payouts.request');
  const { locale } = useApp();
  const [state, setState] = useState('');
  const pager = useCursor();
  const res = useResource<ChargebackItem[]>('/admin/chargebacks', {
    state: state || undefined,
    cursor: pager.cursor,
  });
  const reload = () => {
    res.reload();
    onChange();
  };
  return (
    <section aria-labelledby="cb-list">
      <h2 id="cb-list" className="h3">
        {t('cb.list')}
      </h2>
      <label className="inline-field">
        <span>{t('common.status')}</span>
        <select
          value={state}
          onChange={(e) => {
            setState(e.target.value);
            pager.first();
          }}
        >
          <option value="">{t('common.all')}</option>
          {CHARGEBACK_STATES.map((s) => (
            <option key={s} value={s}>
              {t(`chargeback.state.${s}`)}
            </option>
          ))}
        </select>
      </label>
      <Resource state={res.state} reload={res.reload} lines={4}>
        {(items, next) =>
          items.length === 0 ? (
            <Empty>
              <p>{t('cb.empty')}</p>
            </Empty>
          ) : (
            <>
              <div className="table-wrap">
                <table className="table" data-testid="chargebacks">
                  <thead>
                    <tr>
                      <th scope="col">{t('cb.number')}</th>
                      <th scope="col">{t('common.status')}</th>
                      <th scope="col">{t('sandbox.amount')}</th>
                      <th scope="col">{t('cb.split')}</th>
                      <th scope="col">{t('cb.evidence_note')}</th>
                      <th scope="col">{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((cb) => (
                      <tr key={cb.id}>
                        <td>
                          <bdi>{cb.number}</bdi>
                          {cb.sandbox ? (
                            <span className="pill pill-warn small">
                              {t('payment.sandbox_pill')}
                            </span>
                          ) : null}
                          <span className="muted small block">
                            {tDynamic(locale, `cb.reason.${cb.reason_code}`, 'cb.reason.other')} ·{' '}
                            {formatDubaiTime(cb.opened_at, locale)}
                          </span>
                        </td>
                        <td>
                          <StateBadge ns="chargeback" value={cb.state} />
                          {cb.decided_at ? (
                            <span className="muted small block">
                              {formatDubaiTime(cb.decided_at, locale)}
                            </span>
                          ) : null}
                        </td>
                        <td>
                          <Money fils={cb.amount_fils} />
                        </td>
                        <td>
                          <ul className="plain-list small">
                            {cb.allocations.map((a) => (
                              <li key={a.order_id}>
                                <bdi>{a.order_number}</bdi> · {a.seller_company_name}:{' '}
                                {t('cb.supplier_share')} <Money fils={a.seller_fils} />,{' '}
                                {t('cb.commission_share')} <Money fils={a.commission_fils} />
                              </li>
                            ))}
                          </ul>
                        </td>
                        <td>
                          {cb.evidence_note ?? '—'}
                          {cb.evidence_at ? (
                            <span className="muted small block">
                              {cb.evidence_by} · {formatDubaiTime(cb.evidence_at, locale)}
                            </span>
                          ) : null}
                        </td>
                        <td>
                          {cb.state === 'OPEN' ? (
                            <>
                              {canNote ? <Evidence cb={cb} onDone={reload} /> : null}
                              {tools && cb.sandbox ? (
                                <SandboxDecide cb={cb} onDone={reload} />
                              ) : null}
                            </>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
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
    </section>
  );
}

function Resolve({ r, onDone }: { r: SupplierRecoveryItem; onDone: () => void }) {
  const t = useT();
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<'RECOVERED_EXTERNALLY' | 'WRITTEN_OFF'>(
    'RECOVERED_EXTERNALLY',
  );
  const [reason, setReason] = useState('');
  const [code, setCode] = useState('');
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t('rec.resolve')}
      </Button>
      <ConfirmDialog
        open={open}
        title={t('rec.resolve_title', { number: r.number })}
        confirmLabel={t('rec.resolve')}
        busy={m.busy}
        error={generalError(m.error)}
        onClose={() => {
          setOpen(false);
          m.setError(null);
        }}
        onConfirm={async () => {
          const res = await m.run(`/admin/recoveries/${r.id}/resolve`, {
            method: 'POST',
            body: { outcome, reason, totp_code: code.replace(/\s/g, '') },
          });
          setCode('');
          if (res.ok) {
            setOpen(false);
            setReason('');
            onDone();
          }
        }}
      >
        <p className="muted small">
          {t('rec.resolve_help')} <Money fils={r.outstanding_fils} />
        </p>
        <SelectField
          label={t('rec.outcome')}
          value={outcome}
          onChange={(e) =>
            setOutcome(e.target.value === 'WRITTEN_OFF' ? 'WRITTEN_OFF' : 'RECOVERED_EXTERNALLY')
          }
          options={(['RECOVERED_EXTERNALLY', 'WRITTEN_OFF'] as const).map((k) => ({
            value: k,
            label: t(`recovery.state.${k}`),
          }))}
        />
        <TextArea
          label={t('hold.reason')}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
          rows={2}
          error={fe('reason')}
        />
        <Field
          label={t('commission.totp')}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          required
          error={fe('totp_code')}
        />
      </ConfirmDialog>
    </>
  );
}

function Recoveries({ onChange }: { onChange: () => void }) {
  const t = useT();
  const canSettle = useAdmin().capabilities.includes('admin.payouts.approve');
  const { locale } = useApp();
  const pager = useCursor();
  const res = useResource<SupplierRecoveryItem[]>('/admin/recoveries', { cursor: pager.cursor });
  const reload = () => {
    res.reload();
    onChange();
  };
  return (
    <section aria-labelledby="rec-list">
      <h2 id="rec-list" className="h3">
        {t('rec.list')}
      </h2>
      <p className="muted small">{t('rec.intro')}</p>
      <Resource state={res.state} reload={res.reload} lines={3}>
        {(items, next) =>
          items.length === 0 ? (
            <Empty>
              <p>{t('rec.empty')}</p>
            </Empty>
          ) : (
            <>
              <div className="table-wrap">
                <table className="table" data-testid="recoveries">
                  <thead>
                    <tr>
                      <th scope="col">{t('rec.number')}</th>
                      <th scope="col">{t('common.status')}</th>
                      <th scope="col">{t('rec.amount')}</th>
                      <th scope="col">{t('rec.recovered')}</th>
                      <th scope="col">{t('rec.outstanding')}</th>
                      <th scope="col">{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <bdi>{r.number}</bdi>
                          <span className="muted small block">
                            {r.seller_company_name} · <bdi>{r.order_number}</bdi> ·{' '}
                            <bdi>{r.chargeback_number}</bdi>
                          </span>
                        </td>
                        <td>
                          <StateBadge ns="recovery" value={r.state} />
                          {r.resolved_at ? (
                            <span className="muted small block">
                              {r.resolution} · {formatDubaiTime(r.resolved_at, locale)}
                            </span>
                          ) : null}
                        </td>
                        <td>
                          <Money fils={r.amount_fils} />
                        </td>
                        <td>
                          <Money fils={r.recovered_fils} />
                          {r.pending_fils !== '0' ? (
                            <span className="muted small block">
                              {t('rec.pending')} <Money fils={r.pending_fils} />
                            </span>
                          ) : null}
                        </td>
                        <td>
                          <Money fils={r.outstanding_fils} />
                        </td>
                        <td>
                          {canSettle && r.state === 'OPEN' && r.pending_fils === '0' ? (
                            <Resolve r={r} onDone={reload} />
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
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
    </section>
  );
}

function ChargebacksPage() {
  const t = useT();
  const summary = useResource<ChargebackSummary>('/admin/chargebacks/summary');
  return (
    <>
      <PageHeader title={t('cb.title')} />
      <p className="muted">{t('cb.intro')}</p>
      <Resource state={summary.state} reload={summary.reload} lines={2}>
        {(s) => (
          <>
            {s.sandbox ? <SandboxNotice /> : null}
            <section className="card" aria-labelledby="cb-summary" data-testid="cb-summary">
              <h2 id="cb-summary" className="h3">
                {t('cb.summary')}
              </h2>
              <DefinitionList
                items={[
                  [t('cb.open'), `${s.open_count}`],
                  [t('cb.open_amount'), <Money key="o" fils={s.open_fils} />],
                  [t('cb.lost_amount'), <Money key="l" fils={s.lost_fils} />],
                  [t('rec.open'), `${s.recoveries_open}`],
                  [t('rec.outstanding'), <Money key="r" fils={s.recoveries_outstanding_fils} />],
                ]}
              />
              <p className="muted small">{t('cb.liability_note')}</p>
            </section>
            {s.sandbox_tools ? <SimulateChargeback onDone={summary.reload} /> : null}
            <Chargebacks tools={s.sandbox_tools} onChange={summary.reload} />
            <Recoveries onChange={summary.reload} />
          </>
        )}
      </Resource>
    </>
  );
}

export default function AdminChargebacksPage() {
  return (
    <AdminShell require="admin.finance.read">
      <ChargebacksPage />
    </AdminShell>
  );
}
