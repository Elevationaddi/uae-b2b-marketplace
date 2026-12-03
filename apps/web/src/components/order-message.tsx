'use client';
import type { ConversationDetail } from '@app/contracts';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { errorText, useApp, useT } from '@/components/app-context';
import type { Workspace } from '@/components/session';
import { Button, TextArea } from '@/components/ui';
import { useMutation } from '@/lib/use-resource';

/**
 * Roadmap P1-16: write to the other party about this order. The first message opens the order's
 * conversation; later messages continue it. Hidden for roles without messaging.
 */
export function OrderMessageForm({ ws, orderId }: { ws: Workspace; orderId: string }) {
  const t = useT();
  const { locale } = useApp();
  const router = useRouter();
  const m = useMutation();
  const [body, setBody] = useState('');
  if (!ws.capabilities.includes('messaging')) return null;
  return (
    <section className="card" aria-labelledby="order-msg">
      <h2 id="order-msg" className="h3">
        {t('order_msg.title')}
      </h2>
      <form
        data-testid="order-message"
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await m.run<ConversationDetail>(`/workspaces/${ws.id}/conversations`, {
            method: 'POST',
            body: { order_id: orderId, body },
          });
          if (r.ok) router.push(`/${locale}/app/messages/${ws.id}/${r.data.id}`);
        }}
      >
        <TextArea
          label={t('messages.your_message')}
          value={body}
          required
          rows={3}
          maxLength={4000}
          hint={t('order_msg.hint')}
          onChange={(e) => setBody(e.target.value)}
          error={m.error?.fieldErrors?.body ? errorText(locale, m.error) : undefined}
        />
        {m.error && !m.error.fieldErrors?.body ? (
          <p className="field-error">{errorText(locale, m.error)}</p>
        ) : null}
        <Button type="submit" variant="secondary" busy={m.busy} disabled={!body.trim()}>
          {t('messages.send')}
        </Button>
      </form>
    </section>
  );
}
