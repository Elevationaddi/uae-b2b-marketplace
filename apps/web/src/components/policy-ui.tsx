'use client';
/**
 * Phase 9F (P0-07): legal policy links, draft labelling, a safe Markdown renderer for policy text
 * and the re-acceptance banner. Drafts are always labelled as not binding.
 */
import type { MyPolicies, PolicyKind, PolicySummary } from '@app/contracts';
import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';
import { useApp, useT } from './app-context';
import { Alert } from './ui';
import { type MessageKey } from '@/i18n/messages';
import { useResource } from '@/lib/use-resource';

export const POLICY_SLUGS: Record<PolicyKind, string> = {
  PLATFORM_TERMS: 'terms',
  PRIVACY: 'privacy',
  BUYER_AGREEMENT: 'buyer-agreement',
  SUPPLIER_AGREEMENT: 'supplier-agreement',
  COMMISSION_FEES: 'commission-and-fees',
  PAYMENT_SETTLEMENT: 'payment-and-settlement',
  DELIVERY_FULFILMENT: 'delivery-and-fulfilment',
  CANCELLATION_RETURNS: 'cancellation-returns-refunds',
  DISPUTE_RESOLUTION: 'dispute-resolution',
  PROHIBITED_PRODUCTS: 'prohibited-products',
  DATA_RETENTION: 'data-retention',
  COOKIES: 'cookies',
};

export function kindFromSlug(slug: string): PolicyKind | null {
  const hit = Object.entries(POLICY_SLUGS).find(([, s]) => s === slug);
  return hit ? (hit[0] as PolicyKind) : null;
}

export function usePolicyName() {
  const t = useT();
  return (k: PolicyKind) => t(`policy.kind.${k}` as MessageKey);
}

/** Links to the public text of each policy, opened in a new tab so a form is not lost. */
export function PolicyLinks({ kinds }: { kinds: readonly PolicyKind[] }) {
  const { locale } = useApp();
  const name = usePolicyName();
  return (
    <span className="policy-links">
      {kinds.map((k, i) => (
        <Fragment key={k}>
          {i > 0 ? (locale === 'ar' ? '، ' : ', ') : null}
          <Link href={`/${locale}/legal/${POLICY_SLUGS[k]}`} target="_blank" rel="noopener">
            {name(k)}
          </Link>
        </Fragment>
      ))}
    </span>
  );
}

/** The label every draft carries: not binding, pending professional UAE legal review. */
export function DraftNotice({ policy }: { policy?: Pick<PolicySummary, 'state' | 'binding'> }) {
  const t = useT();
  if (policy && policy.binding) return null;
  return (
    <Alert kind="warning">
      <span data-testid="policy-draft-notice">
        {policy?.state === 'RETIRED' ? t('policy.retired_notice') : t('policy.draft_notice')}
      </span>
    </Alert>
  );
}

function inline(text: string): ReactNode[] {
  // Only **bold** and `code` are interpreted; everything else is shown as text (React escapes it).
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <strong key={i}>{part.slice(2, -2)}</strong>
    ) : part.startsWith('`') && part.endsWith('`') && part.length > 2 ? (
      <code key={i} dir="ltr">
        {part.slice(1, -1)}
      </code>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

const cells = (row: string) =>
  row
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());

/**
 * Minimal Markdown for policy text: headings, paragraphs, bullet and numbered lists, and quoted
 * blocks (used for open legal questions). No HTML, links or images are rendered.
 */
export function PolicyText({ source, dir }: { source: string; dir?: 'rtl' | 'ltr' }) {
  const blocks: ReactNode[] = [];
  const lines = source.replace(/\r\n/g, '\n').split('\n');
  let para: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let quote: string[] = [];
  let table: string[][] = [];
  const flush = () => {
    const k = blocks.length;
    if (para.length) blocks.push(<p key={`p${k}`}>{inline(para.join(' '))}</p>);
    if (list) {
      const items = list.items.map((it, i) => <li key={i}>{inline(it)}</li>);
      blocks.push(list.ordered ? <ol key={`l${k}`}>{items}</ol> : <ul key={`l${k}`}>{items}</ul>);
    }
    if (quote.length)
      blocks.push(
        <blockquote key={`q${k}`} className="policy-question">
          {inline(quote.join(' '))}
        </blockquote>,
      );
    if (table.length) {
      const [head, ...body] = table;
      blocks.push(
        <div key={`t${k}`} className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                {(head ?? []).map((c, i) => (
                  <th key={i} scope="col">
                    {inline(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, i) => (
                <tr key={i}>
                  {r.map((c, j) => (
                    <td key={j}>{inline(c)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
    }
    para = [];
    list = null;
    quote = [];
    table = [];
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const q = /^>\s?(.*)$/.exec(line);
    if (!line.trim()) {
      flush();
    } else if (line.trimStart().startsWith('|')) {
      if (para.length || list || quote.length) flush();
      // The separator row (| --- |) only marks the header.
      if (!/^\s*\|[\s:|-]+\|?\s*$/.test(line)) table.push(cells(line));
    } else if (h) {
      flush();
      const level = Math.min((h[1] ?? '').length + 1, 5);
      const Tag = `h${level}` as 'h2' | 'h3' | 'h4' | 'h5';
      blocks.push(<Tag key={`h${blocks.length}`}>{inline(h[2] ?? '')}</Tag>);
    } else if (q) {
      if (para.length || list || table.length) flush();
      quote.push(q[1] ?? '');
    } else if (ul || ol) {
      const ordered = !!ol;
      if (para.length || quote.length || table.length || (list && list.ordered !== ordered))
        flush();
      if (!list) list = { ordered, items: [] };
      list.items.push((ol ?? ul)?.[1] ?? '');
    } else if (list && /^\s{2,}/.test(raw)) {
      list.items[list.items.length - 1] += ` ${line.trim()}`;
    } else {
      if (list || quote.length || table.length) flush();
      para.push(line.trim());
    }
  }
  flush();
  return (
    <div className="policy-text" dir={dir}>
      {blocks}
    </div>
  );
}

/** Shown in the signed-in app while an approved, material policy change is waiting. */
export function PendingPolicyBanner() {
  const { locale } = useApp();
  const t = useT();
  const { state } = useResource<MyPolicies>('/me/policies');
  if (state.status !== 'ready' || state.data.pending.length === 0) return null;
  return (
    <Alert kind="warning">
      <span data-testid="policy-pending-banner">
        {t('policy.pending_banner', { n: state.data.pending.length })}{' '}
        <Link href={`/${locale}/app/policies`}>{t('policy.review_now')}</Link>
      </span>
    </Alert>
  );
}
