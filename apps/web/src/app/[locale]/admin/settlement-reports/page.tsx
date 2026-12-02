'use client';
import type {
  ChargebackSummary,
  SettlementReportDetail,
  SettlementReportItem,
  SettlementReportValidation,
} from '@app/contracts';
import { useState, type FormEvent } from 'react';
import { AdminShell, useAdmin } from '@/components/admin-shell';
import { useApp, useT } from '@/components/app-context';
import { Money } from '@/components/catalog-ui';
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
import { formatDubaiTime, tDynamic } from '@/i18n/messages';
import { useCursor, useMutation, useResource } from '@/lib/use-resource';

const generalError = (e: ReturnType<typeof useMutation>['error']) =>
  e && Object.keys(e.fieldErrors).length === 0 ? e : null;

function Upload({ onDone }: { onDone: (id: string) => void }) {
  const t = useT();
  const { locale } = useApp();
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [check, setCheck] = useState<SettlementReportValidation | null>(null);
  async function send(form: HTMLFormElement, dryRun: boolean) {
    const fd = new FormData(form);
    fd.set('provider', 'sandbox');
    fd.set('dry_run', String(dryRun));
    const r = await m.run<SettlementReportValidation | SettlementReportDetail>(
      '/admin/settlement-reports',
      { method: 'POST', form: fd },
    );
    if (!r.ok) return;
    if ('valid' in r.data) setCheck(r.data);
    else {
      setCheck(null);
      form.reset();
      onDone(r.data.id);
    }
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await send(e.currentTarget, false);
  }
  return (
    <section className="card" aria-labelledby="sr-upload">
      <h2 id="sr-upload" className="h3">
        {t('sr.upload')}
      </h2>
      <p className="muted small">{t('sr.format')}</p>
      <pre className="small" dir="ltr">
        type,provider_ref,amount_fils,fee_fils,currency,occurred_at
      </pre>
      <form onSubmit={submit} data-testid="sr-upload" noValidate>
        <Field
          label={t('sr.report_date')}
          name="report_date"
          type="date"
          required
          error={fe('report_date')}
        />
        <Field
          label={t('sr.file')}
          name="file"
          type="file"
          accept=".csv,text/csv"
          required
          error={fe('file')}
        />
        {check ? (
          check.valid ? (
            <Alert kind="success">{t('sr.valid', { rows: check.rows })}</Alert>
          ) : (
            <div className="alert alert-error" role="alert" data-testid="sr-errors">
              <p className="alert-title">{t('sr.invalid')}</p>
              <ul className="plain-list small">
                {check.errors.map((e) => (
                  <li key={`${e.row}:${e.field}:${e.problem}`}>
                    {t('sr.row_error', {
                      row: e.row,
                      field: e.field,
                      problem: tDynamic(locale, `sr.problem.${e.problem}`, 'sr.problem.format'),
                    })}
                  </li>
                ))}
              </ul>
            </div>
          )
        ) : null}
        {generalError(m.error) ? <ApiErrorAlert error={m.error!} /> : null}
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
            {t('sr.validate')}
          </Button>
          <Button type="submit" busy={m.busy}>
            {t('sr.import')}
          </Button>
        </div>
      </form>
    </section>
  );
}

function SandboxRun({ onDone }: { onDone: (id: string) => void }) {
  const t = useT();
  const m = useMutation();
  const fe = useFieldError(m.error);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const r = await m.run<SettlementReportDetail>('/admin/settlement-reports/sandbox', {
      method: 'POST',
      body: { report_date: String(fd.get('report_date') ?? '') },
    });
    if (r.ok) onDone(r.data.id);
  }
  return (
    <section className="card" aria-labelledby="sr-sandbox">
      <h2 id="sr-sandbox" className="h3">
        {t('sr.sandbox')} <span className="pill pill-warn small">{t('payment.sandbox_pill')}</span>
      </h2>
      <p className="muted small">{t('sr.sandbox_intro')}</p>
      <form onSubmit={submit} data-testid="sr-sandbox" noValidate>
        <Field
          label={t('sr.report_date')}
          name="report_date"
          type="date"
          required
          error={fe('report_date')}
        />
        {generalError(m.error) ? <ApiErrorAlert error={m.error!} /> : null}
        <Button type="submit" busy={m.busy}>
          {t('sr.sandbox_run')}
        </Button>
      </form>
    </section>
  );
}

const LINE_TONE: Record<string, string> = {
  MATCHED: 'APPROVED',
  REPORTED_LATER: 'APPROVED',
  FEE: 'DRAFT',
  AMOUNT_DIFFERS: 'REJECTED',
  UNKNOWN_REFERENCE: 'REJECTED',
  NOT_CONFIRMED: 'REJECTED',
  MISSING_FROM_REPORT: 'NEEDS_INFO',
};

function Detail({ id }: { id: string }) {
  const t = useT();
  const { locale } = useApp();
  const res = useResource<SettlementReportDetail>(`/admin/settlement-reports/${id}`);
  return (
    <Resource state={res.state} reload={res.reload} lines={3}>
      {(r) =>
        r.lines.length === 0 ? (
          <Empty>
            <p>{t('sr.no_lines')}</p>
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table" data-testid="sr-lines">
              <thead>
                <tr>
                  <th scope="col">{t('sr.line')}</th>
                  <th scope="col">{t('sr.type')}</th>
                  <th scope="col">{t('sr.reference')}</th>
                  <th scope="col">{t('sr.reported')}</th>
                  <th scope="col">{t('sr.platform')}</th>
                  <th scope="col">{t('sr.match')}</th>
                </tr>
              </thead>
              <tbody>
                {r.lines.map((l, i) => (
                  <tr key={`${l.provider_ref}:${l.type}:${i}`}>
                    <td>{l.line_no ?? '—'}</td>
                    <td>{t(`sr.type.${l.type}`)}</td>
                    <td>
                      <bdi className="small">{l.provider_ref}</bdi>
                      {l.occurred_at ? (
                        <span className="muted small block">
                          {formatDubaiTime(l.occurred_at, locale)}
                        </span>
                      ) : null}
                    </td>
                    <td>
                      {l.line_no === null ? '—' : <Money fils={l.amount_fils} />}
                      {l.fee_fils !== '0' ? (
                        <span className="muted small block">
                          {t('sr.fee')} <Money fils={l.fee_fils} />
                        </span>
                      ) : null}
                    </td>
                    <td>{l.platform_fils === null ? '—' : <Money fils={l.platform_fils} />}</td>
                    <td>
                      <StatusBadge
                        value={LINE_TONE[l.status] ?? l.status}
                        label={t(`sr.status.${l.status}`)}
                      />
                      {l.case_id ? (
                        <span className="muted small block">{t('sr.case_opened')}</span>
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
  );
}

function Reports() {
  const t = useT();
  const canImport = useAdmin().capabilities.includes('admin.payouts.request');
  const { locale } = useApp();
  const pager = useCursor();
  const summary = useResource<ChargebackSummary>('/admin/chargebacks/summary');
  const res = useResource<SettlementReportItem[]>('/admin/settlement-reports', {
    cursor: pager.cursor,
  });
  const [open, setOpen] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const imported = (id: string) => {
    setDone(true);
    setOpen(id);
    pager.first();
    res.reload();
  };
  return (
    <>
      <PageHeader title={t('sr.title')} />
      <p className="muted">{t('sr.intro')}</p>
      {done ? <Alert kind="success">{t('sr.imported')}</Alert> : null}
      {canImport ? (
        <div className="two-col">
          <Upload onDone={imported} />
          {summary.state.status === 'ready' && summary.state.data.sandbox_tools ? (
            <SandboxRun onDone={imported} />
          ) : null}
        </div>
      ) : null}
      <section aria-labelledby="sr-list">
        <h2 id="sr-list" className="h3">
          {t('sr.list')}
        </h2>
        <Resource state={res.state} reload={res.reload} lines={4}>
          {(items, next) =>
            items.length === 0 ? (
              <Empty>
                <p>{t('sr.empty')}</p>
              </Empty>
            ) : (
              <>
                <div className="table-wrap">
                  <table className="table" data-testid="settlement-reports">
                    <thead>
                      <tr>
                        <th scope="col">{t('sr.report_date')}</th>
                        <th scope="col">{t('sr.source')}</th>
                        <th scope="col">{t('sr.lines')}</th>
                        <th scope="col">{t('sr.differences')}</th>
                        <th scope="col">{t('sr.totals')}</th>
                        <th scope="col">{t('common.actions')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((r) => (
                        <tr key={r.id}>
                          <td>
                            <bdi>{r.report_date}</bdi>
                            <span className="muted small block">
                              {r.provider} · {formatDubaiTime(r.created_at, locale)}
                            </span>
                          </td>
                          <td>
                            {r.source === 'SANDBOX' ? (
                              <span className="pill pill-warn small">
                                {t('payment.sandbox_pill')}
                              </span>
                            ) : (
                              t('sr.source.UPLOAD')
                            )}
                            {r.file_name ? (
                              <span className="muted small block">
                                <bdi>{r.file_name}</bdi>
                                {r.imported_by ? ` · ${r.imported_by}` : ''}
                              </span>
                            ) : null}
                          </td>
                          <td>
                            {t('sr.lines_matched', {
                              lines: r.line_count,
                              matched: r.matched_count,
                            })}
                          </td>
                          <td>
                            <StatusBadge
                              value={r.difference_count ? 'NEEDS_INFO' : 'APPROVED'}
                              label={String(r.difference_count)}
                            />
                            {r.cases_opened ? (
                              <span className="muted small block">
                                {t('sr.cases', { count: r.cases_opened })}
                              </span>
                            ) : null}
                          </td>
                          <td className="small">
                            {t('sr.in')} <Money fils={r.gross_in_fils} />
                            <span className="block">
                              {t('sr.out')} <Money fils={r.gross_out_fils} />
                            </span>
                            <span className="block">
                              {t('sr.fees')} <Money fils={r.fees_fils} />
                            </span>
                          </td>
                          <td>
                            <Button
                              variant="secondary"
                              aria-expanded={open === r.id}
                              onClick={() => setOpen(open === r.id ? null : r.id)}
                            >
                              {open === r.id ? t('sr.hide') : t('sr.show')}
                            </Button>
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
      {open ? (
        <section className="card" aria-labelledby="sr-detail">
          <h2 id="sr-detail" className="h3">
            {t('sr.detail')}
          </h2>
          <p className="muted small">{t('sr.detail_help')}</p>
          <Detail key={open} id={open} />
        </section>
      ) : null}
    </>
  );
}

export default function AdminSettlementReportsPage() {
  return (
    <AdminShell require="admin.finance.read">
      <Reports />
    </AdminShell>
  );
}
