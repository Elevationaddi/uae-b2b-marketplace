/**
 * Resend email adapter (founder decision: Resend for email). Prepared but not sending: it is used
 * only with EMAIL_PROVIDER=live, which staging refuses and production allows only with an API key
 * and a verified sender. No key is configured anywhere, so nothing is sent today.
 *
 * Plain-text emails (EN or AR) are posted to the Resend HTTP API. The outbox row id is sent as the
 * idempotency key so a retried delivery is not sent twice.
 */
export const RESEND_ENDPOINT = 'https://api.resend.com/emails';

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string },
) => Promise<{ ok: boolean; status: number; text(): Promise<string> }>;

export class ResendError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
  /** 429 and 5xx are worth retrying; other 4xx are permanent (bad address, bad key). */
  get retryable() {
    return this.status === 429 || this.status >= 500;
  }
}

export function createResendMailer(opts: { apiKey: string; from: string; fetch?: FetchLike }) {
  const doFetch: FetchLike = opts.fetch ?? (globalThis.fetch as unknown as FetchLike);
  return {
    async send(
      to: string,
      subject: string,
      text: string,
      meta?: { template: string; locale: string; id?: string },
    ): Promise<void> {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${opts.apiKey}`,
        'Content-Type': 'application/json',
      };
      if (meta?.id) headers['Idempotency-Key'] = `outbox-${meta.id}`;
      const res = await doFetch(RESEND_ENDPOINT, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          from: opts.from,
          to: [to],
          subject,
          text,
          headers: meta ? { 'Content-Language': meta.locale } : undefined,
          tags: meta
            ? [{ name: 'template', value: meta.template.replace(/[^A-Za-z0-9_-]/g, '_') }]
            : undefined,
        }),
      });
      if (!res.ok) {
        // Never log the response body verbatim with the key; keep only the status and a short reason.
        const body = (await res.text()).slice(0, 200);
        throw new ResendError(res.status, `Resend responded ${res.status}: ${body}`);
      }
    },
  };
}
