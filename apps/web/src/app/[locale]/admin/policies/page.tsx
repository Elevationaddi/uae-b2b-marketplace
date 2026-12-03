'use client';
import {
  POLICY_KINDS,
  type AdminPolicyItem,
  type PolicyAcceptanceItem,
  type PolicyKind,
} from '@app/contracts';
import { useState, type FormEvent } from 'react';
import { AdminShell, useAdmin } from '@/components/admin-shell';
import { useApp, useT } from '@/components/app-context';
import { PolicyText, usePolicyName } from '@/components/policy-ui';
import { Resource } from '@/components/resource';
import {
  Alert,
  ApiErrorAlert,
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

type DraftForm = {
  kind: PolicyKind;
  version: string;
  title_en: string;
  title_ar: string;
  body_en: string;
  body_ar: string;
  change_summary: string;
  material: boolean;
};
const emptyDraft: DraftForm = {
  kind: 'PLATFORM_TERMS',
  version: '',
  title_en: '',
  title_ar: '',
  body_en: '',
  body_ar: '',
  change_summary: '',
  material: true,
};

/** Create a draft, or edit one (kind and version are fixed once created). */
function DraftEditor({
  initial,
  id,
  onSaved,
  onCancel,
}: {
  initial: DraftForm;
  id?: string;
  onSaved: () => void;
  onCancel?: () => void;
}) {
  const t = useT();
  const name = usePolicyName();
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [f, setF] = useState(initial);
  const set = (k: keyof DraftForm) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });

  async function save(e: FormEvent) {
    e.preventDefault();
    const body = id
      ? {
          title_en: f.title_en,
          title_ar: f.title_ar,
          body_en: f.body_en,
          body_ar: f.body_ar,
          change_summary: f.change_summary || undefined,
          material: f.material,
        }
      : { ...f, change_summary: f.change_summary || undefined };
    const r = await m.run(id ? `/admin/policies/${id}` : '/admin/policies', {
      method: id ? 'PATCH' : 'POST',
      body,
    });
    if (r.ok) onSaved();
  }

  return (
    <form onSubmit={save} noValidate className="form" data-testid="policy-draft-form">
      {m.error && m.error.code !== 'VALIDATION_FAILED' ? <ApiErrorAlert error={m.error} /> : null}
      {id ? null : (
        <>
          <SelectField
            label={t('policy.col.policy')}
            value={f.kind}
            onChange={(e) => setF({ ...f, kind: e.target.value as PolicyKind })}
            options={POLICY_KINDS.map((k) => ({ value: k, label: name(k) }))}
          />
          <Field
            label={t('policy.col.version')}
            hint={t('policy.version_hint')}
            dir="ltr"
            value={f.version}
            onChange={set('version')}
            error={fe('version')}
            required
          />
        </>
      )}
      <Field
        label={t('policy.title_en')}
        value={f.title_en}
        onChange={set('title_en')}
        error={fe('title_en')}
        required
      />
      <Field
        label={t('policy.title_ar')}
        dir="rtl"
        value={f.title_ar}
        onChange={set('title_ar')}
        error={fe('title_ar')}
        required
      />
      <TextArea
        label={t('policy.body_en')}
        hint={t('policy.body_hint')}
        rows={10}
        value={f.body_en}
        onChange={set('body_en')}
        error={fe('body_en')}
        required
      />
      <TextArea
        label={t('policy.body_ar')}
        dir="rtl"
        rows={10}
        value={f.body_ar}
        onChange={set('body_ar')}
        error={fe('body_ar')}
        required
      />
      <TextArea
        label={t('policy.change_summary')}
        rows={2}
        value={f.change_summary}
        onChange={set('change_summary')}
        error={fe('change_summary')}
      />
      <label className="check">
        <input
          type="checkbox"
          checked={f.material}
          onChange={(e) => setF({ ...f, material: e.target.checked })}
        />
        <span>{t('policy.material_label')}</span>
      </label>
      <div className="actions">
        <Button type="submit" busy={m.busy}>
          {id ? t('common.save') : t('policy.create_draft')}
        </Button>
        {onCancel ? (
          <Button type="button" variant="secondary" onClick={onCancel}>
            {t('common.cancel')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}

function AcceptanceLookup() {
  const t = useT();
  const { locale } = useApp();
  const name = usePolicyName();
  const [by, setBy] = useState<'company_id' | 'user_id'>('company_id');
  const [value, setValue] = useState('');
  const [query, setQuery] = useState<Record<string, string> | null>(null);
  const { state, reload } = useResource<PolicyAcceptanceItem[]>(
    query ? '/admin/policies/acceptances' : null,
    query ?? undefined,
  );
  return (
    <section className="card" aria-labelledby="pol-lookup">
      <h2 id="pol-lookup">{t('policy.lookup_title')}</h2>
      <form
        className="form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          setQuery({ [by]: value.trim() });
        }}
      >
        <SelectField
          label={t('policy.lookup_by')}
          value={by}
          onChange={(e) => setBy(e.target.value as typeof by)}
          options={[
            { value: 'company_id', label: t('policy.lookup_company') },
            { value: 'user_id', label: t('policy.lookup_user') },
          ]}
        />
        <Field
          label={t('policy.lookup_id')}
          dir="ltr"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          required
        />
        <Button type="submit">{t('policy.lookup_submit')}</Button>
      </form>
      {query ? (
        <Resource state={state} reload={reload}>
          {(rows) =>
            rows.length === 0 ? (
              <Empty>{t('policy.history_none')}</Empty>
            ) : (
              <>
                <p>
                  <a
                    href={`/api/v1/admin/policies/acceptances.csv?${new URLSearchParams(query)}`}
                    download
                  >
                    {t('policy.download_csv')}
                  </a>
                </p>
                <div className="table-wrap">
                  <table className="table" data-testid="policy-acceptances">
                    <thead>
                      <tr>
                        <th scope="col">{t('policy.col.when')}</th>
                        <th scope="col">{t('policy.col.policy')}</th>
                        <th scope="col">{t('policy.col.version')}</th>
                        <th scope="col">{t('policy.col.context')}</th>
                        <th scope="col">{t('policy.col.who')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.id}>
                          <td>{formatDubaiTime(r.accepted_at, locale)}</td>
                          <td>{name(r.kind)}</td>
                          <td>
                            <bdi>{r.version}</bdi>{' '}
                            <StatusBadge
                              value={r.version_state}
                              label={t(`policy.state.${r.version_state}` as MessageKey)}
                            />
                          </td>
                          <td>{t(`policy.context.${r.context}` as MessageKey)}</td>
                          <td>
                            <bdi>{r.user_email ?? ''}</bdi>
                            {r.company_name ? (
                              <div className="muted">
                                <bdi>{r.company_name}</bdi>
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )
          }
        </Resource>
      ) : null}
    </section>
  );
}

type Step = { kind: 'approve' | 'retire'; item: AdminPolicyItem } | null;

function PoliciesAdmin() {
  const t = useT();
  const { locale } = useApp();
  const name = usePolicyName();
  const me = useAdmin();
  const canApprove = me.capabilities.includes('admin.policies.approve');
  const { state, reload } = useResource<AdminPolicyItem[]>('/admin/policies');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [step, setStep] = useState<Step>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [effective, setEffective] = useState('');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [totp, setTotp] = useState('');
  const m = useMutation();
  const fe = useFieldError(m.error);
  const totpError =
    m.error?.fieldErrors.totp_code || m.error?.messageKey === 'admin.mfa_code_invalid'
      ? t('error.admin.mfa_code_invalid')
      : undefined;

  const open = (kind: 'approve' | 'retire', item: AdminPolicyItem) => {
    setStep({ kind, item });
    setEffective('');
    setReference('');
    setReason('');
    setTotp('');
    setNotice(null);
    m.setError(null);
  };

  return (
    <>
      <PageHeader title={t('policy.admin_title')}>
        {creating ? null : (
          <Button type="button" onClick={() => setCreating(true)}>
            {t('policy.new_draft')}
          </Button>
        )}
      </PageHeader>
      <Alert kind="info">{t('policy.admin_intro')}</Alert>
      {notice ? <Alert kind="success">{notice}</Alert> : null}
      {creating ? (
        <section className="card" aria-labelledby="pol-new">
          <h2 id="pol-new">{t('policy.new_draft')}</h2>
          <DraftEditor
            initial={emptyDraft}
            onSaved={() => {
              setCreating(false);
              setNotice(t('policy.draft_saved'));
              reload();
            }}
            onCancel={() => setCreating(false)}
          />
        </section>
      ) : null}
      <Resource state={state} reload={reload}>
        {(rows) =>
          rows.length === 0 ? (
            <Empty>{t('policy.none_admin')}</Empty>
          ) : (
            <div className="table-wrap">
              <table className="table" data-testid="admin-policies">
                <thead>
                  <tr>
                    <th scope="col">{t('policy.col.policy')}</th>
                    <th scope="col">{t('policy.col.version')}</th>
                    <th scope="col">{t('common.status')}</th>
                    <th scope="col">{t('policy.col.approval')}</th>
                    <th scope="col">{t('policy.col.acceptances')}</th>
                    <th scope="col">{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id} data-testid={`policy-${p.kind}-${p.version}`}>
                      <td>
                        <strong>{name(p.kind)}</strong>
                        {p.current ? (
                          <div className="muted">{t('policy.current_label')}</div>
                        ) : null}
                        {editing === p.id ? (
                          <DraftEditor
                            id={p.id}
                            initial={{
                              kind: p.kind,
                              version: p.version,
                              title_en: p.title_en,
                              title_ar: p.title_ar,
                              body_en: p.body_en,
                              body_ar: p.body_ar,
                              change_summary: p.change_summary ?? '',
                              material: p.material,
                            }}
                            onSaved={() => {
                              setEditing(null);
                              setNotice(t('policy.draft_saved'));
                              reload();
                            }}
                            onCancel={() => setEditing(null)}
                          />
                        ) : null}
                        {viewing === p.id ? (
                          <PolicyText
                            source={locale === 'ar' ? p.body_ar : p.body_en}
                            dir={locale === 'ar' ? 'rtl' : 'ltr'}
                          />
                        ) : null}
                      </td>
                      <td>
                        <bdi>{p.version}</bdi>
                        {p.material ? <div className="muted">{t('policy.material')}</div> : null}
                      </td>
                      <td>
                        <StatusBadge
                          value={p.state}
                          label={t(`policy.state.${p.state}` as MessageKey)}
                        />
                      </td>
                      <td>
                        {p.approved_at ? (
                          <>
                            {formatDubaiTime(p.approved_at, locale)} · <bdi>{p.approved_by}</bdi>
                            <div className="muted">
                              <bdi>{p.approval_reference}</bdi>
                            </div>
                            {p.effective_at ? (
                              <div className="muted">
                                {t('policy.effective', {
                                  date: formatDubaiTime(p.effective_at, locale),
                                })}
                              </div>
                            ) : null}
                          </>
                        ) : (
                          t('policy.not_approved')
                        )}
                      </td>
                      <td>{p.acceptances}</td>
                      <td>
                        <div className="actions">
                          <Button
                            type="button"
                            variant="link"
                            onClick={() => setViewing(viewing === p.id ? null : p.id)}
                          >
                            {viewing === p.id ? t('policy.hide_text') : t('policy.show_text')}
                          </Button>
                          {p.state === 'DRAFT' ? (
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={() => setEditing(p.id)}
                            >
                              {t('policy.edit')}
                            </Button>
                          ) : null}
                          {p.state === 'DRAFT' && canApprove ? (
                            <Button type="button" onClick={() => open('approve', p)}>
                              {t('policy.approve')}
                            </Button>
                          ) : null}
                          {p.state === 'APPROVED' && canApprove ? (
                            <Button
                              type="button"
                              variant="danger"
                              onClick={() => open('retire', p)}
                            >
                              {t('policy.retire')}
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </Resource>
      <AcceptanceLookup />
      <ConfirmDialog
        open={step !== null}
        title={
          step
            ? t(step.kind === 'approve' ? 'policy.approve_title' : 'policy.retire_title', {
                name: name(step.item.kind),
                version: step.item.version,
              })
            : ''
        }
        body={step ? t(step.kind === 'approve' ? 'policy.approve_body' : 'policy.retire_body') : ''}
        confirmLabel={step?.kind === 'approve' ? t('policy.approve') : t('policy.retire')}
        danger={step?.kind === 'retire'}
        busy={m.busy}
        error={m.error && !totpError && m.error.code !== 'VALIDATION_FAILED' ? m.error : null}
        onClose={() => {
          setStep(null);
          m.setError(null);
        }}
        onConfirm={async () => {
          if (!step) return;
          const body =
            step.kind === 'approve'
              ? {
                  effective_at: effective ? new Date(effective).toISOString() : '',
                  approval_reference: reference,
                  totp_code: totp,
                }
              : { reason, totp_code: totp };
          const r = await m.run<AdminPolicyItem>(`/admin/policies/${step.item.id}/${step.kind}`, {
            method: 'POST',
            body,
          });
          if (r.ok) {
            setNotice(t(step.kind === 'approve' ? 'policy.approved_ok' : 'policy.retired_ok'));
            setStep(null);
            reload();
          }
        }}
      >
        {step?.kind === 'approve' ? (
          <>
            <Field
              label={t('policy.effective_at')}
              hint={t('policy.effective_hint')}
              type="datetime-local"
              value={effective}
              onChange={(e) => setEffective(e.target.value)}
              error={fe('effective_at')}
              required
            />
            <Field
              label={t('policy.approval_reference')}
              hint={t('policy.approval_reference_hint')}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              error={fe('approval_reference')}
              required
            />
          </>
        ) : (
          <TextArea
            label={t('common.reason')}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            error={fe('reason')}
            required
          />
        )}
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

export default function AdminPoliciesPage() {
  return (
    <AdminShell require="admin.policies.manage">
      <PoliciesAdmin />
    </AdminShell>
  );
}
