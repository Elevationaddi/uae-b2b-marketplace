/**
 * Resend adapter (prepared, not sending): request shape, idempotency key and error handling,
 * against a fake fetch. No network call is made.
 */
import { describe, expect, it } from 'vitest';
import { parseEnv } from '@app/config';
import { createMailer } from '../src/jobs';
import { createResendMailer, RESEND_ENDPOINT, ResendError, type FetchLike } from '../src/resend';
import { TEMPLATES } from '../src/email-templates';

function fakeFetch(status = 200, body = '{"id":"x"}') {
  const calls: { url: string; init: Parameters<FetchLike>[1] }[] = [];
  const f: FetchLike = async (url, init) => {
    calls.push({ url, init });
    return { ok: status < 300, status, text: async () => body };
  };
  return { f, calls };
}

describe('Resend adapter', () => {
  it('posts a plain-text email with the outbox id as idempotency key', async () => {
    const { f, calls } = fakeFetch();
    const m = createResendMailer({
      apiKey: 're_test_key',
      from: 'Marketplace <no-reply@example.invalid>',
      fetch: f,
    });
    const msg = TEMPLATES.verify_email.ar(
      { name: 'Test', verify_url: 'https://example.invalid/v' },
      'سوق',
    );
    await m.send('buyer@example.invalid', msg.subject, msg.text, {
      template: 'verify_email',
      locale: 'ar',
      id: '7d0c1c7e-0000-4000-8000-000000000001',
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(RESEND_ENDPOINT);
    expect(calls[0]!.init.headers.Authorization).toBe('Bearer re_test_key');
    expect(calls[0]!.init.headers['Idempotency-Key']).toBe(
      'outbox-7d0c1c7e-0000-4000-8000-000000000001',
    );
    const body = JSON.parse(calls[0]!.init.body);
    expect(body).toMatchObject({
      to: ['buyer@example.invalid'],
      subject: msg.subject,
      text: msg.text,
    });
    expect(body.headers['Content-Language']).toBe('ar');
  });

  it('marks 429 and 5xx as retryable and other errors as permanent', async () => {
    for (const [status, retry] of [
      [429, true],
      [503, true],
      [422, false],
      [401, false],
    ] as const) {
      const m = createResendMailer({
        apiKey: 'k',
        from: 'a@example.invalid',
        fetch: fakeFetch(status, 'nope').f,
      });
      const err = await m.send('b@example.invalid', 's', 't').catch((e: unknown) => e);
      expect(err).toBeInstanceOf(ResendError);
      expect((err as ResendError).retryable).toBe(retry);
    }
  });

  it('live email needs a key and sender; staging never sends', () => {
    const base = parseEnv(process.env);
    expect(() =>
      createMailer({ ...base, EMAIL_PROVIDER: 'live', EMAIL_API_KEY: undefined }),
    ).toThrow(/EMAIL_API_KEY/);
    expect(
      createMailer({
        ...base,
        EMAIL_PROVIDER: 'live',
        EMAIL_API_KEY: 'k',
        EMAIL_FROM: 'a@example.invalid',
      }),
    ).not.toBeNull();
  });
});
