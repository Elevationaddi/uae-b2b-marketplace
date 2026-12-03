'use client';
import type { PolicySummary } from '@app/contracts';
import Link from 'next/link';
import { useApp, useT } from '@/components/app-context';
import { DraftNotice, POLICY_SLUGS, usePolicyName } from '@/components/policy-ui';
import { PublicShell } from '@/components/public-shell';
import { Resource } from '@/components/resource';
import { Empty, PageHeader, StatusBadge } from '@/components/ui';
import { formatDate } from '@/i18n/messages';
import { useResource } from '@/lib/use-resource';

/** Phase 9F: index of the platform's legal policies (approved versions, or labelled drafts). */
export default function LegalIndexPage() {
  const { locale } = useApp();
  const t = useT();
  const name = usePolicyName();
  const { state, reload } = useResource<PolicySummary[]>('/legal/policies');
  return (
    <PublicShell narrow={false}>
      <PageHeader title={t('policy.index_title')} />
      <p className="muted">{t('policy.index_intro')}</p>
      <Resource state={state} reload={reload}>
        {(rows) =>
          rows.length === 0 ? (
            <Empty>{t('policy.none_published')}</Empty>
          ) : (
            <>
              {rows.some((r) => !r.binding) ? <DraftNotice /> : null}
              <ul className="list" data-testid="policy-index">
                {rows.map((p) => (
                  <li key={p.id} className="list-row">
                    <Link href={`/${locale}/legal/${POLICY_SLUGS[p.kind]}`}>{name(p.kind)}</Link>{' '}
                    <StatusBadge
                      value={p.binding ? 'APPROVED' : 'DRAFT'}
                      label={t(p.binding ? 'policy.state.APPROVED' : 'policy.state.DRAFT')}
                    />{' '}
                    <span className="muted">
                      {t('policy.version_n', { v: p.version })}
                      {p.effective_at
                        ? ` · ${t('policy.effective', { date: formatDate(p.effective_at, locale) })}`
                        : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )
        }
      </Resource>
    </PublicShell>
  );
}
