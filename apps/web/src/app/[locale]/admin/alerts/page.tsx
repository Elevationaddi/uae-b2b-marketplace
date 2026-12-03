'use client';
import type { AlertItem, AlertSummary } from '@app/contracts';
import { useState } from 'react';
import { AdminShell, useAdmin } from '@/components/admin-shell';
import { useApp, useT } from '@/components/app-context';
import { Resource } from '@/components/resource';
import {
  Alert,
  Button,
  ConfirmDialog,
  Empty,
  PageHeader,
  Pager,
  SelectField,
  StatusBadge,
  TextArea,
  useFieldError,
} from '@/components/ui';
import { formatDubaiTime, type MessageKey } from '@/i18n/messages';
import { useCursor, useMutation, useResource } from '@/lib/use-resource';

type Filter = 'LIVE' | 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';

/** Phase 9G: operational alerts raised by the health checks (P9-16). */
function AlertsBody() {
  const { locale } = useApp();
  const t = useT();
  const me = useAdmin();
  const canManage = me.capabilities.includes('admin.alerts.manage');
  const [filter, setFilter] = useState<Filter>('LIVE');
  const c = useCursor();
  const list = useResource<AlertItem[]>('/admin/alerts', {
    state: filter,
    cursor: c.cursor || undefined,
  });
  const summary = useResource<AlertSummary>('/admin/alerts/summary');
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [resolving, setResolving] = useState<AlertItem | null>(null);
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const reload = () => {
    list.reload();
    summary.reload();
  };

  return (
    <>
      <PageHeader title={t('alerts.title')}>
        {canManage ? (
          <Button
            type="button"
            variant="secondary"
            busy={m.busy && !resolving}
            onClick={async () => {
              const r = await m.run<{ opened: number; resolved: number }>('/admin/alerts/run', {
                method: 'POST',
              });
              if (r.ok) {
                setNotice(t('alerts.run_ok', { opened: r.data.opened, resolved: r.data.resolved }));
                reload();
              }
            }}
          >
            {t('alerts.run_now')}
          </Button>
        ) : null}
      </PageHeader>
      <p className="muted">{t('alerts.intro')}</p>
      {notice ? <Alert kind="success">{notice}</Alert> : null}
      {m.error && !resolving ? (
        <Alert kind="error">{t('error.common.internal_error')}</Alert>
      ) : null}
      <Resource state={summary.state} reload={summary.reload} lines={1}>
        {(s) => (
          <ul className="kpis" data-testid="alert-summary" aria-label={t('alerts.summary')}>
            {(['critical', 'high', 'medium', 'low'] as const).map((k) => (
              <li key={k} className="kpi">
                <span className="kpi-value">{s[k]}</span>
                <span className="kpi-label">
                  {t(`alerts.severity.${k.toUpperCase()}` as MessageKey)}
                </span>
              </li>
            ))}
            <li className="kpi">
              <span className="kpi-label">
                {s.last_check_at
                  ? t('alerts.last_check', { time: formatDubaiTime(s.last_check_at, locale) })
                  : t('alerts.never_checked')}
              </span>
            </li>
          </ul>
        )}
      </Resource>
      <SelectField
        label={t('alerts.show')}
        value={filter}
        onChange={(e) => {
          setFilter(e.target.value as Filter);
          c.first();
        }}
        options={(['LIVE', 'OPEN', 'ACKNOWLEDGED', 'RESOLVED'] as const).map((v) => ({
          value: v,
          label: t(`alerts.filter.${v}` as MessageKey),
        }))}
      />
      <Resource state={list.state} reload={list.reload}>
        {(rows) =>
          rows.length === 0 ? (
            <Empty>{filter === 'LIVE' ? t('alerts.none_live') : t('alerts.none')}</Empty>
          ) : (
            <>
              <ul className="list" data-testid="alerts">
                {rows.map((a) => (
                  <li key={a.id} className="card" data-key={a.key}>
                    <p>
                      <StatusBadge
                        value={a.severity}
                        label={t(`alerts.severity.${a.severity}` as MessageKey)}
                      />{' '}
                      <StatusBadge
                        value={a.state}
                        label={t(`alerts.state.${a.state}` as MessageKey)}
                      />{' '}
                      <strong>{a.title}</strong>
                    </p>
                    <p className="muted">
                      {t(`alerts.check.${a.check}` as MessageKey)} ·{' '}
                      {t('alerts.seen', {
                        first: formatDubaiTime(a.first_seen_at, locale),
                        last: formatDubaiTime(a.last_seen_at, locale),
                        n: a.occurrences,
                      })}
                    </p>
                    {a.acknowledged_by ? (
                      <p className="muted">
                        {t('alerts.acknowledged_by', {
                          who: a.acknowledged_by,
                          time: formatDubaiTime(a.acknowledged_at!, locale),
                        })}
                      </p>
                    ) : null}
                    {a.state === 'RESOLVED' ? (
                      <p className="muted">
                        {a.auto_resolved
                          ? t('alerts.auto_resolved', {
                              time: formatDubaiTime(a.resolved_at!, locale),
                            })
                          : t('alerts.resolved_by', {
                              who: a.resolved_by ?? '',
                              time: formatDubaiTime(a.resolved_at!, locale),
                            })}
                        {a.resolution_note ? ` · ${a.resolution_note}` : ''}
                      </p>
                    ) : null}
                    <p className="muted">
                      {t('alerts.runbook')}: <code dir="ltr">{a.runbook}</code>
                    </p>
                    {canManage && a.state !== 'RESOLVED' ? (
                      <div className="actions">
                        {a.state === 'OPEN' ? (
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={async () => {
                              setNotice(null);
                              const r = await m.run(`/admin/alerts/${a.id}/acknowledge`, {
                                method: 'POST',
                              });
                              if (r.ok) reload();
                            }}
                          >
                            {t('alerts.acknowledge')}
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          onClick={() => {
                            setResolving(a);
                            setNote('');
                            m.setError(null);
                          }}
                        >
                          {t('alerts.resolve')}
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
              <Pager
                hasPrev={c.hasPrev}
                nextCursor={list.state.status === 'ready' ? list.state.nextCursor : null}
                onFirst={c.first}
                onNext={c.next}
              />
            </>
          )
        }
      </Resource>
      <ConfirmDialog
        open={resolving !== null}
        title={t('alerts.resolve_title')}
        body={resolving?.title}
        confirmLabel={t('alerts.resolve')}
        busy={m.busy}
        error={m.error && m.error.code !== 'VALIDATION_FAILED' ? m.error : null}
        onClose={() => setResolving(null)}
        onConfirm={async () => {
          if (!resolving) return;
          const r = await m.run(`/admin/alerts/${resolving.id}/resolve`, {
            method: 'POST',
            body: { note },
          });
          if (r.ok) {
            setResolving(null);
            setNotice(t('alerts.resolved_ok'));
            reload();
          }
        }}
      >
        <TextArea
          label={t('alerts.note')}
          hint={t('alerts.note_hint')}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          error={fe('note')}
          required
          minLength={5}
        />
      </ConfirmDialog>
    </>
  );
}

export default function AdminAlertsPage() {
  return (
    <AdminShell require="admin.alerts.read">
      <AlertsBody />
    </AdminShell>
  );
}
