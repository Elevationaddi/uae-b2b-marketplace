'use client';
import type { OperationalSettingKey } from '@app/contracts';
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
  TextArea,
  useFieldError,
} from '@/components/ui';
import { formatDubaiTime, type MessageKey } from '@/i18n/messages';
import { useMutation, useResource } from '@/lib/use-resource';

type Setting = {
  key: OperationalSettingKey;
  value: number;
  default_value: number;
  min: number;
  max: number;
  unit: 'tickets' | 'days' | 'hours' | 'minutes';
  reason: string | null;
  changed_by: string | null;
  changed_at: string | null;
};

/** Phase 9B operational settings: bounded limits, reason and fresh code, applied to new work. */
function SettingsBody() {
  const { locale } = useApp();
  const t = useT();
  const { state, reload } = useResource<Setting[]>('/admin/platform/settings');
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [target, setTarget] = useState<Setting | null>(null);
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [totp, setTotp] = useState('');
  const [saved, setSaved] = useState(false);

  const totpError =
    m.error?.fieldErrors.totp_code || m.error?.messageKey === 'admin.mfa_code_invalid'
      ? t('error.admin.mfa_code_invalid')
      : undefined;
  const label = (k: OperationalSettingKey) => t(`settings.key.${k}` as MessageKey);
  const amount = (s: Pick<Setting, 'unit'>, n: number) =>
    t(`settings.unit.${s.unit}` as MessageKey, { n });

  return (
    <>
      <PageHeader title={t('settings.title')} />
      <p className="muted">{t('settings.intro')}</p>
      {saved ? <Alert kind="success">{t('common.saved')}</Alert> : null}
      <Resource state={state} reload={reload}>
        {(rows) => (
          <div className="table-wrap">
            <table className="table" data-testid="operational-settings">
              <thead>
                <tr>
                  <th scope="col">{t('settings.setting')}</th>
                  <th scope="col">{t('settings.value')}</th>
                  <th scope="col">{t('platform.last_change')}</th>
                  <th scope="col">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.key}>
                    <td>
                      <strong>{label(s.key)}</strong>
                      <div className="muted">{t(`settings.help.${s.key}` as MessageKey)}</div>
                    </td>
                    <td>
                      {amount(s, s.value)}
                      <div className="muted">
                        {t('settings.default_range', {
                          def: amount(s, s.default_value),
                          min: s.min,
                          max: s.max,
                        })}
                      </div>
                    </td>
                    <td>
                      {s.changed_at ? (
                        <>
                          {formatDubaiTime(s.changed_at, locale)} · <bdi>{s.changed_by}</bdi>
                          <div className="muted">{s.reason}</div>
                        </>
                      ) : (
                        t('settings.default_in_use')
                      )}
                    </td>
                    <td>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setTarget(s);
                          setValue(String(s.value));
                          setReason('');
                          setTotp('');
                          setSaved(false);
                          m.setError(null);
                        }}
                      >
                        {t('settings.change')}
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
        title={target ? t('settings.change_title', { name: label(target.key) }) : ''}
        body={t('settings.applies_to_new')}
        confirmLabel={t('common.save')}
        busy={m.busy}
        error={
          m.error && !totpError && !m.error.fieldErrors.reason && !m.error.fieldErrors.value
            ? m.error
            : null
        }
        onClose={() => {
          setTarget(null);
          m.setError(null);
        }}
        onConfirm={async () => {
          if (!target) return;
          const r = await m.run(`/admin/platform/settings/${target.key}`, {
            method: 'POST',
            body: { value: Number(value), reason, totp_code: totp },
          });
          if (r.ok) {
            setTarget(null);
            setSaved(true);
            reload();
          }
        }}
      >
        {target ? (
          <Field
            label={t('settings.new_value')}
            hint={t('settings.range', { min: target.min, max: target.max })}
            type="number"
            inputMode="numeric"
            min={target.min}
            max={target.max}
            dir="ltr"
            value={value}
            onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))}
            error={fe('value')}
            required
          />
        ) : null}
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

export default function AdminSettingsPage() {
  return (
    <AdminShell require="admin.platform.control">
      <SettingsBody />
    </AdminShell>
  );
}
