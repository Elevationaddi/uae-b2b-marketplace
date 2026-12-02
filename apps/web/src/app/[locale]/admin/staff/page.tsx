'use client';
import { ADMIN_ROLES, type AdminRole } from '@app/contracts';
import Link from 'next/link';
import { useState } from 'react';
import { AdminShell, useAdmin } from '@/components/admin-shell';
import { useApp, useT } from '@/components/app-context';
import { Resource } from '@/components/resource';
import {
  Alert,
  Button,
  ConfirmDialog,
  Empty,
  Field,
  PageHeader,
  SelectField,
  StatusBadge,
  TextArea,
  useFieldError,
} from '@/components/ui';
import { formatDubaiTime, type MessageKey } from '@/i18n/messages';
import { useMutation, useResource } from '@/lib/use-resource';

type Staff = {
  id: string;
  email: string;
  full_name: string | null;
  roles: AdminRole[];
  mfa_enabled: boolean;
  status: 'ACTIVE' | 'DISABLED';
  invitation_pending: boolean;
  last_sign_in_at: string | null;
  pending_mfa_reset_id: string | null;
};

type MfaReset = {
  id: string;
  target_user_id: string;
  target_email: string;
  requested_by: string;
  requested_by_me: boolean;
  reason: string;
  state: 'PENDING' | 'APPROVED' | 'REJECTED' | 'EXPIRED';
  expires_at: string;
  created_at: string;
};

/** One dialog serves every reasoned action; `totp` marks the ones that need a fresh code. */
type Action =
  | { kind: 'suspend' | 'reactivate' | 'reset'; staff: Staff }
  | { kind: 'approve' | 'reject'; reset: MfaReset };

const NEEDS_TOTP: Record<Action['kind'], boolean> = {
  suspend: true,
  reactivate: true,
  reset: false,
  approve: true,
  reject: false,
};

function TotpField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (v: string) => void;
  error?: string;
}) {
  const t = useT();
  return (
    <Field
      label={t('staff.totp')}
      hint={t('staff.totp_hint')}
      inputMode="numeric"
      autoComplete="one-time-code"
      maxLength={6}
      dir="ltr"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
      error={error}
      required
    />
  );
}

function StaffBody() {
  const { locale } = useApp();
  const t = useT();
  const me = useAdmin();
  const { state, reload } = useResource<Staff[]>('/admin/staff');
  const resets = useResource<MfaReset[]>('/admin/staff/mfa-resets', { state: 'PENDING' });
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [notice, setNotice] = useState<MessageKey | null>(null);

  const [editing, setEditing] = useState<Staff | null>(null);
  const [roles, setRoles] = useState<AdminRole[]>([]);
  const [inviting, setInviting] = useState(false);
  const [invite, setInvite] = useState({
    email: '',
    full_name: '',
    roles: [] as AdminRole[],
    locale: locale as string,
  });
  const [action, setAction] = useState<Action | null>(null);
  const [reason, setReason] = useState('');
  const [totp, setTotp] = useState('');

  const reloadAll = () => {
    reload();
    resets.reload();
  };
  const start = () => {
    setReason('');
    setTotp('');
    setNotice(null);
    m.setError(null);
  };
  const totpError =
    m.error?.fieldErrors.totp_code || m.error?.messageKey === 'admin.mfa_code_invalid'
      ? t('error.admin.mfa_code_invalid')
      : undefined;

  const roleBoxes = (value: AdminRole[], set: (r: AdminRole[]) => void) => (
    <fieldset className="fieldset">
      <legend>{t('admin.roles')}</legend>
      {ADMIN_ROLES.map((r) => (
        <label key={r} className="check">
          <input
            type="checkbox"
            checked={value.includes(r)}
            onChange={() => set(value.includes(r) ? value.filter((x) => x !== r) : [...value, r])}
          />
          <span>{t(`adminrole.${r}` as MessageKey)}</span>
        </label>
      ))}
    </fieldset>
  );
  const reasonField = (
    <TextArea
      label={t('common.reason')}
      hint={t('admin.reason_hint')}
      value={reason}
      onChange={(e) => setReason(e.target.value)}
      error={fe('reason')}
      required
      minLength={5}
    />
  );

  async function runAction() {
    if (!action) return;
    const body: Record<string, string> = { reason };
    if (NEEDS_TOTP[action.kind]) body.totp_code = totp;
    let path: string;
    let ok: MessageKey;
    if ('reset' in action) {
      path = `/admin/staff/mfa-resets/${action.reset.id}/${action.kind}`;
      ok = action.kind === 'approve' ? 'staff.approved_ok' : 'staff.rejected_ok';
    } else if (action.kind === 'reset') {
      path = `/admin/staff/${action.staff.id}/mfa-reset`;
      ok = 'staff.reset_requested_ok';
    } else {
      path = `/admin/staff/${action.staff.id}/${action.kind}`;
      ok = action.kind === 'suspend' ? 'staff.suspended_ok' : 'staff.reactivated_ok';
    }
    const r = await m.run(path, { method: 'POST', body });
    if (r.ok) {
      setAction(null);
      setNotice(ok);
      reloadAll();
    }
  }

  const actionTitle = (a: Action) => {
    const email = 'staff' in a ? a.staff.email : a.reset.target_email;
    const key: Record<Action['kind'], MessageKey> = {
      suspend: 'staff.suspend_title',
      reactivate: 'staff.reactivate_title',
      reset: 'staff.reset_request_title',
      approve: 'staff.approve_title',
      reject: 'staff.reject_title',
    };
    return t(key[a.kind], { email });
  };
  const actionBody: Partial<Record<Action['kind'], MessageKey>> = {
    suspend: 'staff.suspend_body',
    reset: 'staff.reset_request_body',
    approve: 'staff.approve_body',
  };
  const actionLabel: Record<Action['kind'], MessageKey> = {
    suspend: 'staff.suspend',
    reactivate: 'staff.reactivate',
    reset: 'staff.reset_request',
    approve: 'staff.approve',
    reject: 'staff.reject',
  };

  return (
    <>
      <PageHeader title={t('admin.staff_title')}>
        <Button
          type="button"
          onClick={() => {
            start();
            setInvite({ email: '', full_name: '', roles: [], locale });
            setInviting(true);
          }}
        >
          {t('staff.invite')}
        </Button>
      </PageHeader>
      <p className="muted">{t('staff.intro')}</p>
      {notice ? <Alert kind="success">{t(notice)}</Alert> : null}

      <section aria-labelledby="resets-h">
        <h2 id="resets-h">{t('staff.resets_title')}</h2>
        <Resource state={resets.state} reload={resets.reload}>
          {(rows) =>
            rows.length === 0 ? (
              <Empty>{t('staff.resets_empty')}</Empty>
            ) : (
              <div className="table-wrap">
                <table className="table" data-testid="mfa-resets">
                  <thead>
                    <tr>
                      <th scope="col">{t('staff.reset_target')}</th>
                      <th scope="col">{t('staff.reset_requested_by')}</th>
                      <th scope="col">{t('common.reason')}</th>
                      <th scope="col">{t('staff.reset_expires')}</th>
                      <th scope="col">{t('common.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <bdi>{r.target_email}</bdi>
                        </td>
                        <td>
                          <bdi>{r.requested_by}</bdi>
                        </td>
                        <td>{r.reason}</td>
                        <td>{formatDubaiTime(r.expires_at, locale)}</td>
                        <td>
                          {r.requested_by_me || r.target_user_id === me.user.id ? (
                            <span className="muted">{t('staff.reset_mine')}</span>
                          ) : (
                            <>
                              <Button
                                type="button"
                                variant="link"
                                onClick={() => {
                                  start();
                                  setAction({ kind: 'approve', reset: r });
                                }}
                              >
                                {t('staff.approve')}
                              </Button>{' '}
                              <Button
                                type="button"
                                variant="link"
                                onClick={() => {
                                  start();
                                  setAction({ kind: 'reject', reset: r });
                                }}
                              >
                                {t('staff.reject')}
                              </Button>
                            </>
                          )}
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

      <Resource state={state} reload={reload}>
        {(rows) =>
          rows.length === 0 ? (
            <Empty>{t('common.empty')}</Empty>
          ) : (
            <div className="table-wrap">
              <table className="table" data-testid="staff-table">
                <thead>
                  <tr>
                    <th scope="col">{t('common.email')}</th>
                    <th scope="col">{t('admin.roles')}</th>
                    <th scope="col">{t('admin.mfa_enabled')}</th>
                    <th scope="col">{t('staff.last_sign_in')}</th>
                    <th scope="col">{t('common.status')}</th>
                    <th scope="col">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => {
                    const self = s.id === me.user.id;
                    return (
                      <tr key={s.id}>
                        <td>
                          <bdi>{s.email}</bdi>
                          {self ? <span className="tag">{t('team.you')}</span> : null}
                          {s.invitation_pending ? (
                            <span className="tag">{t('staff.invitation_pending')}</span>
                          ) : null}
                          {s.pending_mfa_reset_id ? (
                            <span className="tag">{t('staff.reset_pending_tag')}</span>
                          ) : null}
                          <div className="muted">{s.full_name ?? '—'}</div>
                        </td>
                        <td>
                          {s.roles.length
                            ? s.roles.map((r) => t(`adminrole.${r}` as MessageKey)).join(', ')
                            : t('common.none')}
                        </td>
                        <td>{s.mfa_enabled ? t('common.yes') : t('common.no')}</td>
                        <td>
                          {s.last_sign_in_at
                            ? formatDubaiTime(s.last_sign_in_at, locale)
                            : t('staff.never')}
                        </td>
                        <td>
                          <StatusBadge value={s.status} label={t(`ustatus.${s.status}`)} />
                        </td>
                        <td className="row-actions">
                          <Button
                            type="button"
                            variant="link"
                            onClick={() => {
                              start();
                              setEditing(s);
                              setRoles(s.roles);
                            }}
                          >
                            {t('admin.edit_roles')}
                          </Button>
                          {!self && s.status === 'ACTIVE' ? (
                            <Button
                              type="button"
                              variant="link"
                              onClick={() => {
                                start();
                                setAction({ kind: 'suspend', staff: s });
                              }}
                            >
                              {t('staff.suspend')}
                            </Button>
                          ) : null}
                          {!self && s.status === 'DISABLED' ? (
                            <Button
                              type="button"
                              variant="link"
                              onClick={() => {
                                start();
                                setAction({ kind: 'reactivate', staff: s });
                              }}
                            >
                              {t('staff.reactivate')}
                            </Button>
                          ) : null}
                          {!self &&
                          s.status === 'ACTIVE' &&
                          s.mfa_enabled &&
                          !s.pending_mfa_reset_id ? (
                            <Button
                              type="button"
                              variant="link"
                              onClick={() => {
                                start();
                                setAction({ kind: 'reset', staff: s });
                              }}
                            >
                              {t('staff.reset_request')}
                            </Button>
                          ) : null}
                          <Link href={`/${locale}/admin/audit?actor_id=${s.id}`}>
                            {t('staff.activity')}
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        }
      </Resource>

      <ConfirmDialog
        open={inviting}
        title={t('staff.invite_title')}
        body={t('staff.invite_note')}
        confirmLabel={t('staff.invite')}
        busy={m.busy}
        error={m.error && !m.error.fieldErrors.totp_code ? m.error : null}
        onClose={() => {
          setInviting(false);
          m.setError(null);
        }}
        onConfirm={async () => {
          const r = await m.run('/admin/staff/invitations', {
            method: 'POST',
            body: { ...invite, reason, totp_code: totp },
          });
          if (r.ok) {
            setInviting(false);
            setNotice('staff.invited_ok');
            reload();
          }
        }}
      >
        <Field
          label={t('common.email')}
          type="email"
          dir="ltr"
          autoComplete="off"
          value={invite.email}
          onChange={(e) => setInvite({ ...invite, email: e.target.value })}
          error={fe('email')}
          required
        />
        <Field
          label={t('staff.full_name')}
          value={invite.full_name}
          onChange={(e) => setInvite({ ...invite, full_name: e.target.value })}
          error={fe('full_name')}
          required
        />
        <SelectField
          label={t('staff.locale')}
          value={invite.locale}
          onChange={(e) => setInvite({ ...invite, locale: e.target.value })}
          options={[
            { value: 'en', label: 'English' },
            { value: 'ar', label: 'العربية' },
          ]}
        />
        {roleBoxes(invite.roles, (r) => setInvite({ ...invite, roles: r }))}
        {fe('roles') ? <p className="field-error">{fe('roles')}</p> : null}
        {reasonField}
        <TotpField value={totp} onChange={setTotp} error={totpError} />
      </ConfirmDialog>

      <ConfirmDialog
        open={action !== null}
        title={action ? actionTitle(action) : ''}
        body={action && actionBody[action.kind] ? t(actionBody[action.kind]!) : undefined}
        confirmLabel={action ? t(actionLabel[action.kind]) : ''}
        danger={action?.kind === 'suspend' || action?.kind === 'approve'}
        busy={m.busy}
        error={m.error && !totpError ? m.error : null}
        onClose={() => {
          setAction(null);
          m.setError(null);
        }}
        onConfirm={runAction}
      >
        {reasonField}
        {action && NEEDS_TOTP[action.kind] ? (
          <TotpField value={totp} onChange={setTotp} error={totpError} />
        ) : null}
      </ConfirmDialog>

      <ConfirmDialog
        open={editing !== null}
        title={`${t('admin.edit_roles')}: ${editing?.email ?? ''}`}
        confirmLabel={t('common.save')}
        busy={m.busy}
        error={m.error}
        onClose={() => {
          setEditing(null);
          m.setError(null);
        }}
        onConfirm={async () => {
          if (!editing) return;
          const r = await m.run(`/admin/staff/${editing.id}/roles`, {
            method: 'POST',
            body: { roles, reason },
          });
          if (r.ok) {
            setEditing(null);
            setNotice('common.saved');
            reload();
          }
        }}
      >
        {roleBoxes(roles, setRoles)}
        {reasonField}
      </ConfirmDialog>
    </>
  );
}

export default function AdminStaffPage() {
  return (
    <AdminShell require="admin.staff.manage">
      <StaffBody />
    </AdminShell>
  );
}
