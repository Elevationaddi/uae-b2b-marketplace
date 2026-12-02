'use client';
/** Phase 9E: shipments (P1-04), production progress (P1-05) and dispute returns (P2-10). */
import {
  PRODUCTION_STAGES,
  type DisputeDetail,
  type OrderDetail,
  type ShipmentView,
} from '@app/contracts';
import { useState, type FormEvent, type ReactNode } from 'react';
import { formatDubaiTime, type MessageKey } from '@/i18n/messages';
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

type Row = [string, ReactNode];

/** One shipment: carrier, dates, contents and proof links (scoped to the caller's workspace). */
export function ShipmentBlock({
  s,
  o,
  numbered,
  orderApi,
}: {
  s: ShipmentView;
  o: OrderDetail;
  numbered: boolean;
  orderApi: string | null;
}) {
  const t = useT();
  const { locale } = useApp();
  const q = `?shipment_id=${s.id}`;
  const title = (lineId: string) => o.lines.find((l) => l.id === lineId)?.title ?? '';
  const rows: Row[] = [
    [
      t('common.status'),
      <StatusBadge key="st" value={s.state} label={t(`shipment.state.${s.state}` as MessageKey)} />,
    ],
    [t('ful.carrier'), s.carrier],
    ...(s.tracking_code
      ? ([[t('ful.tracking'), <bdi key="tr">{s.tracking_code}</bdi>]] as Row[])
      : []),
    ...(s.expected_delivery_date ? ([[t('ful.expected'), s.expected_delivery_date]] as Row[]) : []),
    [t('ful.dispatched_at'), formatDubaiTime(s.dispatched_at, locale)],
    ...(s.delivered_at
      ? ([[t('ful.delivered_at'), formatDubaiTime(s.delivered_at, locale)]] as Row[])
      : []),
    ...(s.delivery_note ? ([[t('ful.delivery_note'), s.delivery_note]] as Row[]) : []),
    ...(numbered
      ? ([
          [
            t('ship.items'),
            <ul key="it" className="plain">
              {s.items.map((i) => (
                <li key={i.order_line_id}>
                  <bdi>{title(i.order_line_id)}</bdi> × {i.quantity}
                </li>
              ))}
            </ul>,
          ],
        ] as Row[])
      : []),
    ...(s.has_proof && orderApi
      ? ([
          [
            t('ful.proof'),
            <span key="pf">
              <a href={`/api/v1${orderApi}/proof${q}`}>{t('ful.download_proof')}</a>
              {s.proof_rejected ? (
                <span className="badge"> {t('proofrev.rejected_badge')}</span>
              ) : null}
            </span>,
          ],
        ] as Row[])
      : []),
    ...(s.has_dispatch_proof && orderApi
      ? ([
          [
            t('ful.dispatch_proof'),
            <a key="dp" href={`/api/v1${orderApi}/dispatch-proof${q}`}>
              {t('ful.download_proof')}
            </a>,
          ],
        ] as Row[])
      : []),
  ];
  return (
    <div className="subcard" data-testid={`shipment-${s.position}`}>
      {numbered ? <h3 className="h4">{t('ship.title_n', { n: s.position })}</h3> : null}
      <DefinitionList items={rows} />
    </div>
  );
}

/** Quantities not yet shipped, when the order has been shipped in part. */
export function RemainingList({ o }: { o: OrderDetail }) {
  const t = useT();
  const left = o.fulfilment.remaining.filter((r) => r.quantity > 0);
  if (!o.fulfilment.shipments.length || !left.length) return null;
  return (
    <div data-testid="remaining">
      <h3 className="h4">{t('ship.remaining_title')}</h3>
      <ul className="plain">
        {left.map((r) => (
          <li key={r.order_line_id}>
            <bdi>{o.lines.find((l) => l.id === r.order_line_id)?.title ?? ''}</bdi> × {r.quantity}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Production progress timeline for buyer, seller and admin; the seller can post updates. */
export function ProgressSection({
  o,
  orderApi,
  onUpdated,
}: {
  o: OrderDetail;
  orderApi: string | null;
  onUpdated: (o: OrderDetail) => void;
}) {
  const t = useT();
  const { locale } = useApp();
  const f = o.fulfilment;
  const canPost = !!orderApi && f.actions.can_post_progress;
  if (!f.progress.length && !canPost) return null;
  return (
    <section className="card" aria-labelledby="prog-title" data-testid="progress">
      <h2 id="prog-title" className="h3">
        {t('prog.title')}
      </h2>
      {f.progress.length ? (
        <ol className="timeline">
          {[...f.progress].reverse().map((p) => (
            <li key={p.id}>
              <p>
                <strong>{t(`prog.stage.${p.stage}` as MessageKey)}</strong>
                {' · '}
                <time dateTime={p.created_at}>
                  <bdi>{formatDubaiTime(p.created_at, locale)}</bdi>
                </time>
              </p>
              {p.note ? (
                <p className="pre-wrap" dir="auto">
                  {p.note}
                </p>
              ) : null}
              {p.expected_ready_date ? (
                <p className="muted small">{t('prog.ready_by', { date: p.expected_ready_date })}</p>
              ) : null}
              {p.has_photo && orderApi ? (
                <p className="small">
                  <a href={`/api/v1${orderApi}/progress/${p.id}/photo`}>{t('prog.view_photo')}</a>
                </p>
              ) : null}
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">{t('prog.empty')}</p>
      )}
      {canPost ? <ProgressForm path={`${orderApi}/progress`} onDone={onUpdated} /> : null}
    </section>
  );
}

function ProgressForm({ path, onDone }: { path: string; onDone: (o: OrderDetail) => void }) {
  const t = useT();
  const m = useMutation();
  const fe = useFieldError(m.error);
  const [posted, setPosted] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPosted(false);
    const form = e.currentTarget;
    const fd = new FormData(form);
    for (const k of ['note', 'expected_ready_date'])
      if (!String(fd.get(k) ?? '').trim()) fd.delete(k);
    const file = fd.get('file');
    if (file instanceof File && file.size === 0) fd.delete('file');
    const r = await m.run<OrderDetail>(path, { method: 'POST', form: fd });
    if (r.ok) {
      form.reset();
      setPosted(true);
      onDone(r.data);
    }
  }
  return (
    <details className="subcard" data-testid="progress-form">
      <summary>{t('prog.post')}</summary>
      <form onSubmit={submit} noValidate>
        <SelectField
          label={t('prog.stage')}
          name="stage"
          options={PRODUCTION_STAGES.map((v) => ({
            value: v,
            label: t(`prog.stage.${v}` as MessageKey),
          }))}
          error={fe('stage')}
        />
        <TextArea label={t('prog.note')} name="note" maxLength={1000} rows={2} error={fe('note')} />
        <Field
          label={t('prog.ready_date')}
          name="expected_ready_date"
          type="date"
          optional
          error={fe('expected_ready_date')}
        />
        <Field
          label={t('prog.photo')}
          name="file"
          type="file"
          accept="image/png,image/jpeg"
          optional
          error={fe('file')}
        />
        {m.error && Object.keys(m.error.fieldErrors).length === 0 ? (
          <ApiErrorAlert error={m.error} />
        ) : null}
        {posted ? <Alert kind="success">{t('prog.posted')}</Alert> : null}
        <Button type="submit" busy={m.busy}>
          {t('prog.submit')}
        </Button>
      </form>
    </details>
  );
}

/** Return shipment inside a dispute: status for everyone, the next step for whoever acts. */
export function ReturnCard({
  d,
  apiBase,
  onUpdated,
}: {
  d: DisputeDetail;
  /** The dispute's API path for this side (party or admin). */
  apiBase: string;
  onUpdated: (d: DisputeDetail) => void;
}) {
  const t = useT();
  const { locale } = useApp();
  const r = d.return_shipment;
  if (!r && !d.can_request_return) return null;
  const rows: Row[] = r
    ? [
        [
          t('common.status'),
          <StatusBadge key="s" value={r.state} label={t(`ret.state.${r.state}` as MessageKey)} />,
        ],
        ...(r.reason
          ? ([[t('ret.reason'), t(`dispute.type.${r.reason}` as MessageKey)]] as Row[])
          : []),
        [
          t('ret.items'),
          <ul key="it" className="plain">
            {r.items.map((i) => (
              <li key={i.order_line_id}>
                <bdi>{i.title}</bdi> × {i.quantity}
              </li>
            ))}
          </ul>,
        ],
        [
          t('ret.instructions'),
          <span key="i" className="pre-wrap">
            {r.instructions}
          </span>,
        ],
        ...(r.carrier ? ([[t('ret.carrier'), r.carrier]] as Row[]) : []),
        ...(r.tracking_code
          ? ([[t('ful.tracking'), <bdi key="tr">{r.tracking_code}</bdi>]] as Row[])
          : []),
        ...(r.shipped_at
          ? ([[t('ret.shipped_at'), formatDubaiTime(r.shipped_at, locale)]] as Row[])
          : []),
        ...(r.received_at
          ? ([[t('ret.received_at'), formatDubaiTime(r.received_at, locale)]] as Row[])
          : []),
        ...(r.condition_note ? ([[t('ret.condition'), r.condition_note]] as Row[]) : []),
        ...(r.cancel_reason ? ([[t('ret.cancel_reason'), r.cancel_reason]] as Row[]) : []),
      ]
    : [];
  return (
    <section className="card" aria-labelledby="ret-title" data-testid="return-card">
      <h2 id="ret-title" className="h3">
        {t('ret.title')}
      </h2>
      {rows.length ? <DefinitionList items={rows} /> : null}
      <p className="muted small">{t('ret.no_money')}</p>
      {d.custom_goods ? <p className="muted small">{t('ret.custom_note')}</p> : null}
      {d.can_request_return ? (
        <RequestReturnForm path={`${apiBase}/return`} d={d} onDone={onUpdated} />
      ) : null}
      {d.can_cancel_return ? (
        <ReturnStep
          path={`${apiBase}/return/cancel`}
          title="ret.cancel"
          submit="ret.cancel_submit"
          fields={[{ name: 'reason', label: 'ret.cancel_reason', area: true, max: 1000 }]}
          onDone={onUpdated}
          variant="secondary"
        />
      ) : null}
      {d.can_ship_return ? (
        <ReturnStep
          path={`${apiBase}/return/ship`}
          title="ret.ship"
          submit="ret.ship_submit"
          fields={[
            { name: 'carrier', label: 'ret.carrier', max: 80 },
            { name: 'tracking_code', label: 'ret.tracking', max: 80, optional: true },
          ]}
          onDone={onUpdated}
        />
      ) : null}
      {d.can_receive_return ? (
        <ReturnStep
          path={`${apiBase}/return/receive`}
          title="ret.receive"
          submit="ret.receive_submit"
          fields={[{ name: 'condition_note', label: 'ret.condition', area: true, max: 1000 }]}
          onDone={onUpdated}
        />
      ) : null}
    </section>
  );
}

/** Support: which goods to send back (at most what was shipped) and the instructions. */
function RequestReturnForm({
  path,
  d,
  onDone,
}: {
  path: string;
  d: DisputeDetail;
  onDone: (d: DisputeDetail) => void;
}) {
  const t = useT();
  const m = useMutation();
  const fe = useFieldError(m.error);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const items = d.returnable
      .map((r) => ({
        order_line_id: r.order_line_id,
        quantity: Number(fd.get(`ret_${r.order_line_id}`) ?? 0),
      }))
      .filter((i) => i.quantity > 0);
    const r = await m.run<DisputeDetail>(path, {
      method: 'POST',
      body: { instructions: String(fd.get('instructions') ?? '').trim(), items },
    });
    if (r.ok) onDone(r.data);
  }
  return (
    <form className="subcard" onSubmit={send} noValidate data-testid="return-ret.request_submit">
      <h3 className="h4">{t('ret.request')}</h3>
      {d.returnable.map((r) => (
        <Field
          key={r.order_line_id}
          label={t('ret.qty_for', { title: r.title, max: r.quantity })}
          name={`ret_${r.order_line_id}`}
          type="number"
          min={0}
          max={r.quantity}
          defaultValue={r.quantity}
          inputMode="numeric"
        />
      ))}
      {fe('items') ? <Alert kind="error">{fe('items')}</Alert> : null}
      <TextArea
        label={t('ret.request_instructions')}
        name="instructions"
        required
        maxLength={2000}
        rows={2}
        error={fe('instructions')}
      />
      {m.error && Object.keys(m.error.fieldErrors).length === 0 ? (
        <ApiErrorAlert error={m.error} />
      ) : null}
      <Button type="submit" busy={m.busy}>
        {t('ret.request_submit')}
      </Button>
    </form>
  );
}

function ReturnStep({
  path,
  title,
  submit,
  fields,
  onDone,
  variant = 'primary',
}: {
  path: string;
  title: MessageKey;
  submit: MessageKey;
  fields: { name: string; label: MessageKey; max: number; area?: boolean; optional?: boolean }[];
  onDone: (d: DisputeDetail) => void;
  variant?: 'primary' | 'secondary';
}) {
  const t = useT();
  const m = useMutation();
  const fe = useFieldError(m.error);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const body: Record<string, string> = {};
    for (const f of fields) {
      const v = String(fd.get(f.name) ?? '').trim();
      if (v || !f.optional) body[f.name] = v;
    }
    const r = await m.run<DisputeDetail>(path, { method: 'POST', body });
    if (r.ok) onDone(r.data);
  }
  return (
    <form className="subcard" onSubmit={send} noValidate data-testid={`return-${submit}`}>
      <h3 className="h4">{t(title)}</h3>
      {fields.map((f) =>
        f.area ? (
          <TextArea
            key={f.name}
            label={t(f.label)}
            name={f.name}
            required={!f.optional}
            maxLength={f.max}
            rows={2}
            error={fe(f.name)}
          />
        ) : (
          <Field
            key={f.name}
            label={t(f.label)}
            name={f.name}
            required={!f.optional}
            optional={f.optional}
            maxLength={f.max}
            error={fe(f.name)}
          />
        ),
      )}
      {m.error && Object.keys(m.error.fieldErrors).length === 0 ? (
        <ApiErrorAlert error={m.error} />
      ) : null}
      <Button type="submit" variant={variant} busy={m.busy}>
        {t(submit)}
      </Button>
    </form>
  );
}
