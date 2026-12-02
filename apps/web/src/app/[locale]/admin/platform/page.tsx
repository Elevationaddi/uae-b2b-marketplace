'use client';
import type { PlatformSwitch } from '@app/contracts';
import { useState } from 'react';
import { AdminShell } from '@/components/admin-shell';
import { useApp, useT } from '@/components/app-context';
import { Resource } from '@/components/resource';
import {
  Alert,
  Button,
  ConfirmDialog,
  Field,
  PageHeader,
  StatusBadge,
  TextArea,
  useFieldError,
} from '@/components/ui';
import { formatDubaiTime, type MessageKey } from '@/i18n/messages';
import { useMutation, useResource } from '@/lib/use-resource';

type Switch = {
  key: PlatformSwitch;
  paused: boolean;
  reason: string | null;
  changed_by: string | null;
  changed_at: string | null;
};

/** Phase 9B emergency controls: pause or resume a platform function (reason and fresh code). */
function PlatformBody() {
  const { locale } = useApp();
  const t = useT();
  const { state, reload } = useResource<Switch[]>('/admin/platform/switches');
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [target, setTarget] = useState<Switch | null>(null);
  const [reason, setReason] = useState('');
  const [totp, setTotp] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const totpError =
    m.error?.fieldErrors.totp_code || m.error?.messageKey === 'admin.mfa_code_invalid'
      ? t('error.admin.mfa_code_invalid')
      : undefined;
  const name = (k: PlatformSwitch) => t(`platform.switch.${k}` as MessageKey);

  return (
    <>
      <PageHeader title={t('platform.title')} />
      <p className="muted">{t('platform.intro')}</p>
      {notice ? <Alert kind="success">{notice}</Alert> : null}
      <Resource state={state} reload={reload}>
        {(rows) => (
          <div className="table-wrap">
            <table className="table" data-testid="platform-switches">
              <thead>
                <tr>
                  <th scope="col">{t('platform.function')}</th>
                  <th scope="col">{t('common.status')}</th>
                  <th scope="col">{t('platform.last_change')}</th>
                  <th scope="col">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.key}>
                    <td>
                      <strong>{name(s.key)}</strong>
                      <div className="muted">{t(`platform.effect.${s.key}` as MessageKey)}</div>
                    </td>
                    <td>
                      <StatusBadge
                        value={s.paused ? 'PAUSED' : 'ACTIVE'}
                        label={s.paused ? t('platform.paused') : t('platform.running')}
                      />
                    </td>
                    <td>
                      {s.changed_at ? (
                        <>
                          {formatDubaiTime(s.changed_at, locale)} · <bdi>{s.changed_by}</bdi>
                          <div className="muted">{s.reason}</div>
                        </>
                      ) : (
                        t('platform.never_changed')
                      )}
                    </td>
                    <td>
                      <Button
                        type="button"
                        variant={s.paused ? 'secondary' : 'danger'}
                        onClick={() => {
                          setTarget(s);
                          setReason('');
                          setTotp('');
                          setNotice(null);
                          m.setError(null);
                        }}
                      >
                        {s.paused ? t('platform.resume') : t('platform.pause')}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Resource>
      <ConfirmDialog
        open={target !== null}
        title={
          target
            ? t(target.paused ? 'platform.resume_title' : 'platform.pause_title', {
                name: name(target.key),
              })
            : ''
        }
        body={target ? t(`platform.effect.${target.key}` as MessageKey) : undefined}
        confirmLabel={target?.paused ? t('platform.resume') : t('platform.pause')}
        danger={!target?.paused}
        busy={m.busy}
        error={m.error && !totpError && !m.error.fieldErrors.reason ? m.error : null}
        onClose={() => {
          setTarget(null);
          m.setError(null);
        }}
        onConfirm={async () => {
          if (!target) return;
          const r = await m.run<Switch>(`/admin/platform/switches/${target.key}`, {
            method: 'POST',
            body: { paused: !target.paused, reason, totp_code: totp },
          });
          if (r.ok) {
            setNotice(
              t(r.data.paused ? 'platform.paused_ok' : 'platform.resumed_ok', {
                name: name(r.data.key),
              }),
            );
            setTarget(null);
            reload();
          }
        }}
      >
        <TextArea
          label={t('common.reason')}
          hint={t('platform.reason_hint')}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={fe('reason')}
          required
          minLength={5}
        />
        <Field
          label={t('staff.totp')}
          hint={t('staff.totp_hint')}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          dir="ltr"
          value={totp}
          onChange={(e) => setTotp(e.target.value.replace(/\D/g, ''))}
          error={totpError}
          required
        />
      </ConfirmDialog>
    </>
  );
}

export default function AdminPlatformPage() {
  return (
    <AdminShell require="admin.platform.control">
      <PlatformBody />
    </AdminShell>
  );
}
