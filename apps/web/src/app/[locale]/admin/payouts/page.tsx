'use client';
import {
  PAYOUT_STATES,
  type PayoutEligibleSeller,
  type PayoutHolidayItem,
  type PayoutItem,
  type PayoutRunSummary,
} from '@app/contracts';
import { useState, type FormEvent } from 'react';
import { AdminShell, useAdmin } from '@/components/admin-shell';
import { useApp, useT } from '@/components/app-context';
import { Money } from '@/components/catalog-ui';
import { SandboxNotice } from '@/components/commerce-ui';
import { DecisionButtons, ProposalButtons, SandboxComplete } from '@/components/finance-ops';
import { StateBadge } from '@/components/fulfilment-ui';
import { Resource } from '@/components/resource';
import {
  ApiErrorAlert,
  Button,
  ConfirmDialog,
  DefinitionList,
  Empty,
  Field,
  PageHeader,
  Pager,
  useFieldError,
} from '@/components/ui';
import { formatDubaiTime } from '@/i18n/messages';
import { useCursor, useMutation, useResource } from '@/lib/use-resource';

/** Calendar month of a timestamp in Asia/Dubai (UTC+4, no DST), as YYYY-MM. */
const dubaiMonth = (iso: string) =>
  new Date(Date.parse(iso) + 4 * 3_600_000).toISOString().slice(0, 7);

function RequestPayout({ s, onDone }: { s: PayoutEligibleSeller; onDone: () => void }) {
  const t = useT();
  const m = useMutation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {t('payout.request')}
      </Button>
      <ConfirmDialog
        open={open}
        title={t('payout.request_title', { company: s.seller_company_name })}
        confirmLabel={t('payout.request')}
        busy={m.busy}
        error={m.error}
        onClose={() => {
          setOpen(false);
          m.setError(null);
        }}
        onConfirm={async () => {
          const r = await m.run('/admin/payouts', {
            method: 'POST',
            body: { seller_workspace_id: s.seller_workspace_id },
          });
          if (r.ok) {
            setOpen(false);
            onDone();
          }
        }}
      />
    </>
  );
}

/** Weekly payout run (C-04) and the balance approvals are checked against. */
function PayoutRun() {
  const t = useT();
  const { locale } = useApp();
  const res = useResource<PayoutRunSummary>('/admin/payouts/run');
  return (
    <section className="card" aria-labelledby="po-run">
      <h2 id="po-run" className="h3">
        {t('payout.run_title')}
      </h2>
      <p className="muted small">{t('payout.run_note')}</p>
      <Resource state={res.state} reload={res.reload} lines={2}>
        {(r) => (
          <div data-testid="payout-run">
            <DefinitionList
              items={[
                [
                  t('payout.week', { date: r.week_start }),
                  t('payout.run_week', { start: r.week_start, end: r.week_end }),
                ],
                [t('payout.scheduled_for'), formatDubaiTime(r.scheduled_for, locale)],
                [
                  t('payout.proposal_status'),
                  r.proposed_at
                    ? t('payout.proposed_on', {
                        count: String(r.proposed_count ?? 0),
                        date: formatDubaiTime(r.proposed_at, locale),
                      })
                    : t('payout.not_proposed'),
                ],
                [t('payout.next_run'), formatDubaiTime(r.next_scheduled_for, locale)],
                [t('payout.run_count'), String(r.payout_count)],
                [t('payout.run_amount'), <Money key="a" fils={r.amount_fils} />],
                [
                  t('payout.available'),
                  <span key="b">
                    <Money fils={r.available_fils} />
                    {r.sandbox ? (
                      <span className="muted small block">{t('payout.available_sandbox')}</span>
                    ) : null}
                  </span>,
                ],
              ]}
            />
          </div>
        )}
      </Resource>
    </section>
  );
}

/** UAE public holidays: a run due on one moves to the next working day (Q9). */
function Holidays({ canManage, onChange }: { canManage: boolean; onChange: () => void }) {
  const t = useT();
  const res = useResource<PayoutHolidayItem[]>('/admin/payouts/holidays');
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [removing, setRemoving] = useState<PayoutHolidayItem | null>(null);
  const del = useMutation();
  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const r = await m.run('/admin/payouts/holidays', {
      method: 'POST',
      body: { date: String(fd.get('date') ?? ''), name: String(fd.get('name') ?? '') },
    });
    if (r.ok) {
      form.reset();
      res.reload();
      onChange();
    }
  }
  return (
    <section className="card" aria-labelledby="po-hol">
      <h2 id="po-hol" className="h3">
        {t('payout.holidays')}
      </h2>
      <p className="muted small">{t('payout.holidays_note')}</p>
      <Resource state={res.state} reload={res.reload} lines={2}>
        {(items) =>
          items.length === 0 ? (
            <Empty>
              <p>{t('payout.holidays_empty')}</p>
            </Empty>
          ) : (
            <ul className="doc-list" data-testid="payout-holidays">
              {items.map((h) => (
                <li key={h.date}>
                  <bdi>{h.date}</bdi> · {h.name}{' '}
                  {canManage ? (
                    <Button variant="link" onClick={() => setRemoving(h)}>
                      {t('payout.holiday_remove')}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )
        }
      </Resource>
      {canManage ? (
        <form onSubmit={add} noValidate className="inline-form" data-testid="holiday-form">
          {m.error && Object.keys(m.error.fieldErrors).length === 0 ? (
            <ApiErrorAlert error={m.error} />
          ) : null}
          <Field
            label={t('payout.holiday_date')}
            name="date"
            type="date"
            required
            error={fe('date')}
          />
          <Field label={t('payout.holiday_name')} name="name" required error={fe('name')} />
          <Button type="submit" variant="secondary" busy={m.busy}>
            {t('payout.holiday_add')}
          </Button>
        </form>
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        title={t('payout.holiday_remove_title', { date: removing?.date ?? '' })}
        confirmLabel={t('payout.holiday_remove')}
        danger
        busy={del.busy}
        error={del.error}
        onClose={() => {
          setRemoving(null);
          del.setError(null);
        }}
        onConfirm={async () => {
          if (!removing) return;
          const r = await del.run(`/admin/payouts/holidays/${removing.date}`, {
            method: 'DELETE',
          });
          if (r.ok) {
            setRemoving(null);
            res.reload();
            onChange();
          }
        }}
      />
    </section>
  );
}

function Eligible({ canRequest, onChange }: { canRequest: boolean; onChange: () => void }) {
  const t = useT();
  const res = useResource<PayoutEligibleSeller[]>('/admin/payouts/eligible');
  return (
    <section className="card" aria-labelledby="po-elig">
      <h2 id="po-elig" className="h3">
        {t('payout.eligible')}
      </h2>
      <Resource state={res.state} reload={res.reload}>
        {(items) =>
          items.length === 0 ? (
            <Empty>
              <p>{t('payout.eligible_empty')}</p>
            </Empty>
          ) : (
            <div className="table-wrap">
              <table className="table" data-testid="payout-eligible">
                <thead>
                  <tr>
                    <th scope="col">{t('order.supplier')}</th>
                    <th scope="col">{t('payout.orders')}</th>
                    <th scope="col">{t('sandbox.amount')}</th>
                    <th scope="col">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((s) => (
                    <tr key={s.seller_workspace_id}>
                      <td>{s.seller_company_name}</td>
                      <td>{s.order_count}</td>
                      <td>
                        <Money fils={s.amount_fils} />
                      </td>
                      <td>
                        {canRequest ? (
                          <RequestPayout
                            s={s}
                            onDone={() => {
                              res.reload();
                              onChange();
                            }}
                          />
                        ) : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </Resource>
    </section>
  );
}

function Payouts() {
  const t = useT();
  const { locale } = useApp();
  const me = useAdmin();
  const canRequest = me.capabilities.includes('admin.payouts.request');
  const canApprove = me.capabilities.includes('admin.payouts.approve');
  const [state, setState] = useState('');
  const pager = useCursor();
  const res = useResource<PayoutItem[]>('/admin/payouts', {
    state: state || undefined,
    cursor: pager.cursor,
  });
  const [version, setVersion] = useState(0);
  const changed = () => {
    res.reload();
    setVersion((v) => v + 1);
  };
  return (
    <>
      <PageHeader title={t('admin.nav.payouts')} />
      <p className="muted">{t('payout.intro')}</p>
      <SandboxNotice />
      <PayoutRun key={version} />
      <Holidays canManage={canRequest} onChange={() => setVersion((v) => v + 1)} />
      <Eligible canRequest={canRequest} onChange={changed} />
      <section className="card" aria-labelledby="po-list">
        <h2 id="po-list" className="h3">
          {t('payout.list')}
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
            {PAYOUT_STATES.map((s) => (
              <option key={s} value={s}>
                {t(`payout.state.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <Resource state={res.state} reload={res.reload} lines={5}>
          {(items, next) =>
            items.length === 0 ? (
              <Empty>
                <p>{t('payout.empty')}</p>
              </Empty>
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table" data-testid="payouts">
                    <thead>
                      <tr>
                        <th scope="col">{t('payout.list')}</th>
                        <th scope="col">{t('order.supplier')}</th>
                        <th scope="col">{t('common.status')}</th>
                        <th scope="col">{t('sandbox.amount')}</th>
                        <th scope="col">{t('refund.requested_by')}</th>
                        <th scope="col">{t('common.actions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <bdi>{p.number}</bdi>
                            <span className="muted small block">
                              {formatDubaiTime(p.created_at, locale)} ·{' '}
                              {t('order.line_count', { count: p.order_count })}
                            </span>
                            {p.week_start ? (
                              <span className="muted small block">
                                {t('payout.week', { date: p.week_start })}
                              </span>
                            ) : null}
                          </td>
                          <td>
                            {p.seller_company_name}
                            <a
                              className="small block"
                              href={`/api/v1/admin/suppliers/${p.seller_workspace_id}/statements/${dubaiMonth(p.created_at)}/csv`}
                              download
                            >
                              {t('st.admin_csv', { month: dubaiMonth(p.created_at) })}
                            </a>
                          </td>
                          <td>
                            <StateBadge ns="payout" value={p.state} />
                            {p.failure_code ? (
                              <span className="muted small block">{p.failure_code}</span>
                            ) : null}
                            {p.paid_at ? (
                              <span className="muted small block">
                                {formatDubaiTime(p.paid_at, locale)}
                              </span>
                            ) : null}
                          </td>
                          <td>
                            <Money fils={p.amount_fils} />
                            {p.recovered_fils !== '0' ? (
                              <span className="muted small block">
                                {t('payout.recovered')} <Money fils={p.recovered_fils} />
                              </span>
                            ) : null}
                          </td>
                          <td>
                            {p.requested_by ?? (
                              <span className="muted small">
                                {t('payout.proposed_by_schedule')}
                              </span>
                            )}
                            {p.approved_by ? (
                              <span className="muted small block">
                                {t('refund.approved_by')}: {p.approved_by}
                              </span>
                            ) : null}
                          </td>
                          <td>
                            {p.state === 'PROPOSED' && canRequest ? (
                              <ProposalButtons id={p.id} number={p.number} onDone={changed} />
                            ) : null}
                            {p.state === 'REQUESTED' && canApprove && !p.requested_by_me ? (
                              <DecisionButtons
                                path={`/admin/payouts/${p.id}`}
                                number={p.number}
                                ns="payout"
                                onDone={changed}
                              />
                            ) : null}
                            {p.state === 'REQUESTED' && p.requested_by_me ? (
                              <span className="muted small">{t('refund.self_note')}</span>
                            ) : null}
                            {p.state === 'PENDING' && p.sandbox && p.provider_ref ? (
                              <SandboxComplete providerRef={p.provider_ref} onDone={res.reload} />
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
    </>
  );
}

export default function AdminPayoutsPage() {
  return (
    <AdminShell require="admin.finance.read">
      <Payouts />
    </AdminShell>
  );
}
