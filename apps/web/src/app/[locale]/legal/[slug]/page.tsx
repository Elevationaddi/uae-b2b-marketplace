'use client';
import type { PolicyView } from '@app/contracts';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { useApp, useT } from '@/components/app-context';
import { DraftNotice, PolicyText, kindFromSlug, usePolicyName } from '@/components/policy-ui';
import { PublicShell } from '@/components/public-shell';
import { Resource } from '@/components/resource';
import { Alert, PageHeader, Skeleton } from '@/components/ui';
import { formatDate } from '@/i18n/messages';
import { useResource } from '@/lib/use-resource';

function PolicyBody() {
  const { locale } = useApp();
  const t = useT();
  const name = usePolicyName();
  const { slug } = useParams<{ slug: string }>();
  const version = useSearchParams().get('version') ?? undefined;
  const kind = kindFromSlug(slug);
  const { state, reload } = useResource<PolicyView>(kind ? `/legal/policies/${kind}` : null, {
    version,
  });
  if (!kind) return <Alert kind="error">{t('error.common.not_found')}</Alert>;
  return (
    <>
      <p className="muted">
        <Link href={`/${locale}/legal`}>{t('policy.index_title')}</Link>
      </p>
      <Resource state={state} reload={reload}>
        {(p) => (
          <article data-testid="policy-page">
            <PageHeader title={locale === 'ar' ? p.title_ar : p.title_en} />
            <DraftNotice policy={p} />
            <p className="muted">
              {name(p.kind)} · {t('policy.version_n', { v: p.version })}
              {p.effective_at
                ? ` · ${t('policy.effective', { date: formatDate(p.effective_at, locale) })}`
                : ''}
            </p>
            <PolicyText
              source={locale === 'ar' ? p.body_ar : p.body_en}
              dir={locale === 'ar' ? 'rtl' : 'ltr'}
            />
          </article>
        )}
      </Resource>
    </>
  );
}

export default function PolicyPage() {
  return (
    <PublicShell narrow={false}>
      <Suspense fallback={<Skeleton />}>
        <PolicyBody />
      </Suspense>
    </PublicShell>
  );
}
