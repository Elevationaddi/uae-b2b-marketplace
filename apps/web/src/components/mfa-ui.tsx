'use client';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, type ApiError } from '@/lib/client';
import { useMutation } from '@/lib/use-resource';
import { useT } from './app-context';
import { Alert, ApiErrorAlert, Button, Field, PageHeader, Skeleton } from './ui';

type Enrolment = { otpauth_url: string; secret: string; qr_svg: string };

/** Phase 9K: shows the recovery codes once, after enrolment or regeneration. */
export function RecoveryCodes({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const t = useT();
  return (
    <section className="card">
      <h2>{t('mfa.recovery_title')}</h2>
      <Alert kind="warning">{t('mfa.recovery_intro')}</Alert>
      <ol className="codes" dir="ltr" data-testid="recovery-codes">
        {codes.map((c) => (
          <li key={c}>
            <code>{c}</code>
          </li>
        ))}
      </ol>
      <Button type="button" onClick={onDone}>
        {t('mfa.recovery_saved')}
      </Button>
    </section>
  );
}

function CodeField({
  value,
  onChange,
  invalid,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  invalid: boolean;
  label?: string;
}) {
  const t = useT();
  return (
    <Field
      label={label ?? t('mfa.code')}
      inputMode="numeric"
      autoComplete="one-time-code"
      pattern="\d{6}"
      maxLength={6}
      dir="ltr"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
      error={invalid ? t('error.auth.mfa_code_invalid') : undefined}
      required
    />
  );
}

const isInvalid = (e: ApiError | null) =>
  e?.messageKey === 'auth.mfa_code_invalid' || e?.code === 'VALIDATION_FAILED';

/** Enrolment: QR code and key, first code, then recovery codes. */
export function MfaEnroll({ onDone, title }: { onDone: () => void; title?: string }) {
  const t = useT();
  const [enrolment, setEnrolment] = useState<Enrolment | null>(null);
  const [loadError, setLoadError] = useState<ApiError | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [code, setCode] = useState('');
  const started = useRef(false);
  const m = useMutation();

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void api<Enrolment>('/me/mfa/enrolment', { method: 'POST' }).then((r) => {
      if (r.ok) setEnrolment(r.data);
      else setLoadError(r);
    });
  }, []);

  async function confirm(e: FormEvent) {
    e.preventDefault();
    const r = await m.run<{ recovery_codes: string[] }>('/me/mfa/enrolment/confirm', {
      method: 'POST',
      body: { code },
    });
    if (r.ok) setCodes(r.data.recovery_codes);
  }

  if (codes) return <RecoveryCodes codes={codes} onDone={onDone} />;
  return (
    <section className="card">
      <h2>{title ?? t('mfa.gate_enroll_title')}</h2>
      <p>{t('mfa.gate_enroll_intro')}</p>
      {loadError ? <ApiErrorAlert error={loadError} /> : null}
      {!enrolment && !loadError ? <Skeleton /> : null}
      {enrolment ? (
        <>
          {/* Rendered as an image so the SVG cannot run script in the page. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="qr"
            width={200}
            height={200}
            alt={t('mfa.qr_alt')}
            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(enrolment.qr_svg)}`}
          />
          <p>
            {t('mfa.secret')}:{' '}
            <code dir="ltr" data-testid="mfa-secret">
              {enrolment.secret}
            </code>
          </p>
          {m.error && !isInvalid(m.error) ? <ApiErrorAlert error={m.error} /> : null}
          <form onSubmit={confirm} noValidate className="form">
            <CodeField value={code} onChange={setCode} invalid={isInvalid(m.error)} />
            <Button type="submit" busy={m.busy}>
              {t('mfa.confirm')}
            </Button>
          </form>
        </>
      ) : null}
    </section>
  );
}

/** Second sign-in step: authenticator code or a recovery code. */
export function MfaVerify({ onDone }: { onDone: () => void }) {
  const t = useT();
  const m = useMutation();
  const [useRecovery, setUseRecovery] = useState(false);
  const [value, setValue] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    const body = useRecovery ? { recovery_code: value } : { code: value };
    const r = await m.run('/auth/mfa/verify', { method: 'POST', body });
    if (r.ok) onDone();
  }

  return (
    <section className="card">
      <h2>{t('mfa.gate_verify_title')}</h2>
      <p>{t('mfa.gate_verify_intro')}</p>
      {m.error && !isInvalid(m.error) ? <ApiErrorAlert error={m.error} /> : null}
      <form onSubmit={submit} noValidate className="form">
        {useRecovery ? (
          <Field
            label={t('mfa.recovery_code')}
            dir="ltr"
            autoComplete="off"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            error={isInvalid(m.error) ? t('error.auth.mfa_code_invalid') : undefined}
            required
          />
        ) : (
          <CodeField value={value} onChange={setValue} invalid={isInvalid(m.error)} />
        )}
        <Button type="submit" busy={m.busy}>
          {t('mfa.verify')}
        </Button>
      </form>
      <Button
        type="button"
        variant="link"
        onClick={() => {
          setUseRecovery(!useRecovery);
          setValue('');
          m.setError(null);
        }}
      >
        {useRecovery ? t('mfa.use_code') : t('mfa.use_recovery')}
      </Button>
      <p className="muted">{t('mfa.lost_help')}</p>
    </section>
  );
}

/** Shown instead of any company screen until the second sign-in step is done. */
export function MfaGate({ enabled, onDone }: { enabled: boolean; onDone: () => void }) {
  const t = useT();
  return (
    <div className="container-narrow">
      <PageHeader title={t('mfa.settings_title')} />
      {enabled ? <MfaVerify onDone={onDone} /> : <MfaEnroll onDone={onDone} />}
    </div>
  );
}
