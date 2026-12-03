'use client';
import { useState, type FormEvent } from 'react';
import { AdminShell, useAdmin } from '@/components/admin-shell';
import { useApp, useT } from '@/components/app-context';
import { Resource } from '@/components/resource';
import {
  Alert,
  ApiErrorAlert,
  Button,
  ConfirmDialog,
  Empty,
  Field,
  PageHeader,
  Pager,
  SelectField,
  TextArea,
} from '@/components/ui';
import { formatDubaiTime } from '@/i18n/messages';
import { useCursor, useMutation, useResource } from '@/lib/use-resource';

type UserRow = {
  id: string;
  email: string;
  full_name: string | null;
  account_type: 'COMPANY' | 'PLATFORM_ADMIN';
  status: 'ACTIVE' | 'DISABLED';
  email_verified: boolean;
  active_sessions: number;
  memberships: number;
  created_at: string;
};

function Users() {
  const { locale } = useApp();
  const t = useT();
  const me = useAdmin();
  const canRevoke = me.capabilities.includes('admin.users.revoke_sessions');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ q: '', account_type: '' });
  const pager = useCursor();
  const { state, reload } = useResource<UserRow[]>('/admin/users', {
    q: filters.q || undefined,
    account_type: filters.account_type || undefined,
    cursor: pager.cursor,
  });
  const m = useMutation();
  const [target, setTarget] = useState<UserRow | null>(null);
  const [reason, setReason] = useState('');
  const [revoked, setRevoked] = useState<number | null>(null);

  return (
    <>
      <PageHeader title={t('admin.users_title')} />
      <form
        className="filters"
        role="search"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          pager.first();
          setFilters({ ...filters, q: search.trim() });
        }}
      >
        <Field
          label={t('admin.search_users')}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <SelectField
          label={t('admin.account_type')}
          value={filters.account_type}
          onChange={(e) => {
            pager.first();
            setFilters({ ...filters, account_type: e.target.value });
          }}
          options={[
            { value: '', label: t('common.all') },
            { value: 'COMPANY', label: t('admin.account_type.COMPANY') },
            { value: 'PLATFORM_ADMIN', label: t('admin.account_type.PLATFORM_ADMIN') },
          ]}
        />
        <Button type="submit" variant="secondary">
          {t('common.search')}
        </Button>
      </form>
      {revoked !== null ? (
        <Alert kind="success">{t('admin.sessions_revoked', { count: revoked })}</Alert>
      ) : null}
      <Resource state={state} reload={reload}>
        {(rows, next) =>
          rows.length === 0 ? (
            <Empty>{t('common.empty')}</Empty>
          ) : (
            <>
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">{t('common.email')}</th>
                      <th scope="col">{t('admin.account_type')}</th>
                      <th scope="col">{t('admin.email_verified')}</th>
                      <th scope="col">{t('admin.sessions')}</th>
                      <th scope="col">{t('admin.memberships')}</th>
                      <th scope="col">{t('common.created')}</th>
                      {canRevoke ? <th scope="col">{t('common.actions')}</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <bdi>{u.email}</bdi>
                          <div className="muted">{u.full_name ?? '—'}</div>
                          <div className="muted" dir="ltr">
                            <code>{u.id}</code>
                          </div>
                        </td>
                        <td>{t(`admin.account_type.${u.account_type}`)}</td>
                        <td>{u.email_verified ? t('common.yes') : t('common.no')}</td>
                        <td>{u.active_sessions}</td>
                        <td>{u.memberships}</td>
                        <td>{formatDubaiTime(u.created_at, locale)}</td>
                        {canRevoke ? (
                          <td>
                            {u.active_sessions > 0 ? (
                              <Button type="button" variant="link" onClick={() => setTarget(u)}>
                                {t('admin.revoke_sessions')}
                              </Button>
                            ) : null}
                          </td>
                        ) : null}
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
      <ConfirmDialog
        open={target !== null}
        title={t('admin.revoke_sessions')}
        body={target?.email}
        confirmLabel={t('admin.revoke_sessions')}
        danger
        busy={m.busy}
        error={m.error}
        onClose={() => {
          setTarget(null);
          m.setError(null);
        }}
        onConfirm={async () => {
          if (!target) return;
          const r = await m.run<{ revoked: number }>(`/admin/users/${target.id}/revoke-sessions`, {
            method: 'POST',
            body: { reason },
          });
          if (r.ok) {
            setRevoked(r.data.revoked);
            setTarget(null);
            setReason('');
            reload();
          }
        }}
      >
        <TextArea
          label={t('common.reason')}
          hint={t('admin.reason_hint')}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          required
          minLength={5}
        />
      </ConfirmDialog>
    </>
  );
}

type MfaReset = {
  id: string;
  target_email: string;
  requested_by: string;
  requested_by_me: boolean;
  reason: string;
  verification_note: string;
  state: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  decided_by: string | null;
  decision_reason: string | null;
  expires_at: string;
  created_at: string;
};

/**
 * Phase 9K: a company user lost their authenticator and recovery codes. One staff member records
 * the identity check and requests; a different one approves with their own code.
 */
function CompanyMfaResets() {
  const { locale } = useApp();
  const t = useT();
  const me = useAdmin();
  const canRequest = me.capabilities.includes('admin.users.mfa_reset_request');
  const canApprove = me.capabilities.includes('admin.users.mfa_reset_approve');
  const { state, reload } = useResource<MfaReset[]>('/admin/user-mfa-resets');
  const req = useMutation();
  const dec = useMutation();
  const [form, setForm] = useState({ user_id: '', reason: '', verification_note: '' });
  const [requested, setRequested] = useState(false);
  const [decision, setDecision] = useState<{ row: MfaReset; approve: boolean } | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [code, setCode] = useState('');

  return (
    <section className="card" aria-labelledby="user-mfa-heading">
      <h2 id="user-mfa-heading">{t('admin.user_mfa.title')}</h2>
      <p className="muted">{t('admin.user_mfa.intro')}</p>
      {canRequest ? (
        <form
          className="form"
          noValidate
          onSubmit={async (e: FormEvent) => {
            e.preventDefault();
            setRequested(false);
            const r = await req.run(`/admin/users/${form.user_id.trim()}/mfa-reset`, {
              method: 'POST',
              body: { reason: form.reason, verification_note: form.verification_note },
            });
            if (r.ok) {
              setRequested(true);
              setForm({ user_id: '', reason: '', verification_note: '' });
              reload();
            }
          }}
        >
          {requested ? <Alert kind="success">{t('admin.user_mfa.requested')}</Alert> : null}
          {req.error ? <ApiErrorAlert error={req.error} /> : null}
          <Field
            label={t('admin.user_mfa.user_id')}
            dir="ltr"
            value={form.user_id}
            onChange={(e) => setForm({ ...form, user_id: e.target.value })}
            required
          />
          <Field
            label={t('admin.user_mfa.reason')}
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            required
          />
          <TextArea
            label={t('admin.user_mfa.verification_note')}
            value={form.verification_note}
            onChange={(e) => setForm({ ...form, verification_note: e.target.value })}
            required
            minLength={10}
          />
          <Button type="submit" busy={req.busy}>
            {t('admin.user_mfa.request')}
          </Button>
        </form>
      ) : null}
      <Resource state={state} reload={reload}>
        {(rows) =>
          rows.length === 0 ? (
            <Empty>{t('admin.user_mfa.none')}</Empty>
          ) : (
            <ul className="doc-list" data-testid="user-mfa-resets">
              {rows.map((r) => (
                <li key={r.id} className="doc">
                  <div>
                    <bdi>{r.target_email}</bdi> · {t(`admin.user_mfa.state.${r.state}`)}
                    <div className="muted">
                      {r.requested_by} · {formatDubaiTime(r.created_at, locale)} · {r.reason}
                    </div>
                    <div className="muted">{r.verification_note}</div>
                    {r.decided_by ? (
                      <div className="muted">
                        {r.decided_by}: {r.decision_reason}
                      </div>
                    ) : null}
                  </div>
                  <div className="doc-actions">
                    {r.state === 'PENDING' && r.requested_by_me ? (
                      <span className="muted">{t('admin.user_mfa.your_request')}</span>
                    ) : null}
                    {r.state === 'PENDING' && canApprove && !r.requested_by_me ? (
                      <Button
                        type="button"
                        variant="link"
                        onClick={() => setDecision({ row: r, approve: true })}
                      >
                        {t('admin.user_mfa.approve')}
                      </Button>
                    ) : null}
                    {r.state === 'PENDING' && canApprove ? (
                      <Button
                        type="button"
                        variant="link"
                        onClick={() => setDecision({ row: r, approve: false })}
                      >
                        {t('admin.user_mfa.reject')}
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )
        }
      </Resource>
      <ConfirmDialog
        open={decision !== null}
        title={decision?.approve ? t('admin.user_mfa.approve') : t('admin.user_mfa.reject')}
        body={decision?.row.target_email}
        confirmLabel={decision?.approve ? t('admin.user_mfa.approve') : t('admin.user_mfa.reject')}
        danger={decision?.approve}
        busy={dec.busy}
        error={dec.error}
        onClose={() => {
          setDecision(null);
          dec.setError(null);
        }}
        onConfirm={async () => {
          if (!decision) return;
          const r = await dec.run(`/admin/user-mfa-resets/${decision.row.id}/decide`, {
            method: 'POST',
            body: {
              approve: decision.approve,
              reason: decisionReason,
              ...(decision.approve ? { totp_code: code } : {}),
            },
          });
          if (r.ok) {
            setDecision(null);
            setDecisionReason('');
            setCode('');
            reload();
          }
        }}
      >
        <Field
          label={t('admin.user_mfa.decision_reason')}
          value={decisionReason}
          onChange={(e) => setDecisionReason(e.target.value)}
          required
        />
        {decision?.approve ? (
          <Field
            label={t('admin.user_mfa.code')}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            dir="ltr"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
            required
          />
        ) : null}
      </ConfirmDialog>
    </section>
  );
}

export default function AdminUsersPage() {
  return (
    <AdminShell require="admin.users.read">
      <Users />
      <CompanyMfaResets />
    </AdminShell>
  );
}
