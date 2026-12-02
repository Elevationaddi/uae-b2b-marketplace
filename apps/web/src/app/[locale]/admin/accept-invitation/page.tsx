'use client';
import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { AdminFrame } from '@/components/admin-shell';
import { useApp, useT } from '@/components/app-context';
import {
  Alert,
  ApiErrorAlert,
  Button,
  Field,
  PageHeader,
  Skeleton,
  useFieldError,
} from '@/components/ui';
import { takeFragmentToken } from '@/lib/nav';
import { useMutation } from '@/lib/use-resource';

/** Phase 9B: an invited staff member sets their password; TOTP enrolment follows at sign-in. */
export default function AdminAcceptInvitationPage() {
  const { locale } = useApp();
  const t = useT();
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);

  useEffect(() => setToken((prev) => prev ?? takeFragmentToken()), []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const r = await m.run('/admin/auth/invitations/accept', {
      method: 'POST',
      body: { token, password },
    });
    if (r.ok) setDone(true);
  }

  return (
    <AdminFrame>
      <div className="container-narrow">
        <PageHeader title={t('admin.accept_title')} />
        {token === undefined ? <Skeleton lines={2} /> : null}
        {token === null ? <Alert kind="error">{t('auth.token_missing')}</Alert> : null}
        {done ? (
          <>
            <Alert kind="success">{t('admin.accept_done')}</Alert>
            <Link className="btn btn-primary" href={`/${locale}/admin/login`}>
              {t('admin.accept_go_login')}
            </Link>
          </>
        ) : null}
        {token && !done ? (
          <>
            <p>{t('admin.accept_intro')}</p>
            {m.error && m.error.code !== 'VALIDATION_FAILED' ? (
              <ApiErrorAlert error={m.error} />
            ) : null}
            <form onSubmit={submit} noValidate className="form">
              <Field
                label={t('auth.new_password')}
                type="password"
                autoComplete="new-password"
                minLength={12}
                hint={t('auth.password_hint')}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                error={fe('password')}
                required
              />
              <Button type="submit" busy={m.busy}>
                {t('admin.accept_submit')}
              </Button>
            </form>
          </>
        ) : null}
      </div>
    </AdminFrame>
  );
}
