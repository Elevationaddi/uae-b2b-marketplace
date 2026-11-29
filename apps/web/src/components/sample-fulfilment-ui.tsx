'use client';
import type { SampleFulfilmentView } from '@app/contracts';
import { useState, type FormEvent } from 'react';
import { formatDubaiTime } from '@/i18n/messages';
import { useMutation } from '@/lib/use-resource';
import { useApp, useT } from './app-context';
import {
  Alert,
  ApiErrorAlert,
  Button,
  DefinitionList,
  Field,
  SelectField,
  StatusBadge,
  TextArea,
  useFieldError,
} from './ui';

/**
 * Free sample award (total 0, no order): the supplier dispatches it or offers collection, the
 * buyer confirms receipt, or the supplier cancels before dispatch with a reason. Every step is
 * recorded on the RFQ timeline and in the audit log (founder review 2026-11-29).
 */
export function SampleFulfilmentCard({
  f,
  rfqApi,
  side,
  onChange,
}: {
  f: SampleFulfilmentView;
  rfqApi: string;
  side: 'buyer' | 'seller';
  onChange: (v: SampleFulfilmentView, notice: string) => void;
}) {
  const t = useT();
  const { locale } = useApp();
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [method, setMethod] = useState<'DELIVERY' | 'COLLECTION'>('DELIVERY');
  const [cancelling, setCancelling] = useState(false);

  async function dispatch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const text = (k: string) => String(fd.get(k) ?? '').trim() || undefined;
    const body =
      method === 'DELIVERY'
        ? { method, carrier: text('carrier'), tracking_code: text('tracking_code') }
        : { method, collection_instructions: text('collection_instructions') };
    const r = await m.run<SampleFulfilmentView>(`${rfqApi}/sample/dispatch`, {
      method: 'POST',
      body,
    });
    if (r.ok)
      onChange(
        r.data,
        t(method === 'DELIVERY' ? 'samplef.notice_dispatched' : 'samplef.notice_ready'),
      );
  }
  async function cancel(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get('reason') ?? '');
    const r = await m.run<SampleFulfilmentView>(`${rfqApi}/sample/cancel`, {
      method: 'POST',
      body: { reason },
    });
    if (r.ok) onChange(r.data, t('samplef.notice_cancelled'));
  }
  async function received() {
    const r = await m.run<SampleFulfilmentView>(`${rfqApi}/sample/received`, { method: 'POST' });
    if (r.ok) onChange(r.data, t('samplef.notice_received'));
  }

  const when = (v: string | null) => (v ? formatDubaiTime(v, locale) : t('common.none'));
  const items: [string, React.ReactNode][] = [
    [
      t('samplef.state'),
      <StatusBadge key="s" value={f.state} label={t(`samplef.state.${f.state}`)} />,
    ],
  ];
  if (f.method) items.push([t('samplef.method'), t(`samplef.method.${f.method}`)]);
  if (f.carrier) items.push([t('ful.carrier'), f.carrier]);
  if (f.tracking_code) items.push([t('ful.tracking'), <bdi key="tc">{f.tracking_code}</bdi>]);
  if (f.collection_instructions)
    items.push([t('samplef.collection_instructions'), f.collection_instructions]);
  if (f.dispatched_at) items.push([t('samplef.dispatched_at'), when(f.dispatched_at)]);
  if (f.received_at) items.push([t('samplef.received_at'), when(f.received_at)]);
  if (f.cancel_reason) items.push([t('samplef.cancel_reason'), f.cancel_reason]);

  return (
    <section className="card" aria-labelledby="sample-ful" data-testid="sample-fulfilment">
      <h2 id="sample-ful" className="h3">
        {t('samplef.title')}
      </h2>
      <p className="muted small">{t('samplef.intro')}</p>
      <DefinitionList items={items} />
      {f.state === 'AWAITING_DISPATCH' && side === 'buyer' ? (
        <Alert kind="info">{t('samplef.waiting_buyer')}</Alert>
      ) : null}
      {m.error && Object.keys(m.error.fieldErrors).length === 0 ? (
        <ApiErrorAlert error={m.error} />
      ) : null}
      {f.can_dispatch && !cancelling ? (
        <form className="subcard" onSubmit={dispatch} noValidate data-testid="sample-dispatch">
          <SelectField
            label={t('samplef.method')}
            name="method"
            value={method}
            onChange={(e) => setMethod(e.target.value as 'DELIVERY' | 'COLLECTION')}
            options={[
              { value: 'DELIVERY', label: t('samplef.method.DELIVERY') },
              { value: 'COLLECTION', label: t('samplef.method.COLLECTION') },
            ]}
          />
          {method === 'DELIVERY' ? (
            <>
              <Field
                label={t('ful.carrier')}
                name="carrier"
                required
                maxLength={100}
                error={fe('carrier')}
              />
              <Field
                label={t('ful.tracking')}
                name="tracking_code"
                optional
                maxLength={100}
                error={fe('tracking_code')}
              />
            </>
          ) : (
            <TextArea
              label={t('samplef.collection_instructions')}
              hint={t('samplef.collection_hint')}
              name="collection_instructions"
              required
              maxLength={1000}
              error={fe('collection_instructions')}
            />
          )}
          <div className="actions">
            <Button type="submit" busy={m.busy}>
              {method === 'DELIVERY' ? t('samplef.dispatch') : t('samplef.ready')}
            </Button>
            {f.can_cancel ? (
              <Button type="button" variant="secondary" onClick={() => setCancelling(true)}>
                {t('samplef.cancel')}
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}
      {f.can_cancel && cancelling ? (
        <form className="subcard" onSubmit={cancel} noValidate data-testid="sample-cancel">
          <TextArea
            label={t('samplef.cancel_reason')}
            name="reason"
            required
            minLength={5}
            maxLength={500}
            error={fe('reason')}
          />
          <div className="actions">
            <Button type="submit" variant="danger" busy={m.busy}>
              {t('samplef.cancel_confirm')}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setCancelling(false)}>
              {t('common.back')}
            </Button>
          </div>
        </form>
      ) : null}
      {f.can_confirm_received ? (
        <Button type="button" busy={m.busy} onClick={received} data-testid="sample-received">
          {t('samplef.confirm_received')}
        </Button>
      ) : null}
    </section>
  );
}
