'use client';
import { useState, type FormEvent } from 'react';
import { AdminShell, useAdmin } from '@/components/admin-shell';
import { useT } from '@/components/app-context';
import { Alert, ApiErrorAlert, Button, Field, PageHeader } from '@/components/ui';
import { useMutation } from '@/lib/use-resource';

/** Phase 9B: a signed-in admin regenerates their own recovery codes with a current TOTP code. */
function SecurityBody() {
  const t = useT();
  const me = useAdmin();
  const m = useMutation();
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = await m.run<{ recovery_codes: string[] }>('/admin/auth/mfa/recovery-codes', {
      method: 'POST',
      body: { code },
    });
    if (r.ok) {
      setCodes(r.data.recovery_codes);
      setCode('');
    }
  }
  const invalid =
    m.error?.messageKey === 'admin.mfa_code_invalid' || m.error?.code === 'VALIDATION_FAILED';

  return (
    <div className="container-narrow">
      <PageHeader title={t('admin.security_title')} />
      <p>{t('admin.security_intro')}</p>
      {codes ? (
        <>
          <Alert kind="warning">{t('admin.recovery_intro')}</Alert>
          <ol className="codes" dir="ltr" data-testid="recovery-codes">
            {codes.map((c) => (
              <li key={c}>
                <code>{c}</code>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <>
          <p>{t('admin.recovery_remaining', { count: me.recovery_codes_remaining })}</p>
          {m.error && !invalid ? <ApiErrorAlert error={m.error} /> : null}
          <form onSubmit={submit} noValidate className="form">
            <Field
              label={t('admin.mfa_code')}
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              dir="ltr"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              error={invalid ? t('error.admin.mfa_code_invalid') : undefined}
              required
            />
            <Button type="submit" busy={m.busy}>
              {t('admin.recovery_regenerate')}
            </Button>
          </form>
        </>
      )}
      <p className="muted">{t('admin.recovery_lost_note')}</p>
    </div>
  );
}

export default function AdminSecurityPage() {
  return (
    <AdminShell>
      <SecurityBody />
    </AdminShell>
  );
}
