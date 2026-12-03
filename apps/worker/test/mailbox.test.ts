/**
 * Founder Phase 9 section 13: business mailbox SMTP adapter (prepared, not sending). Transport
 * options, TLS rules, bilingual HTML and the approval gate, against a fake transport. No network.
 */
import { describe, expect, it } from 'vitest';
import { EnvValidationError, mailboxUrlIssue, parseEnv } from '@app/config';
import { createMailer } from '../src/jobs';
import { createMailboxMailer, mailboxTransportOptions, renderHtml } from '../src/mailbox';
import { TEMPLATES } from '../src/email-templates';

describe('business mailbox adapter', () => {
  it('requires TLS: implicit on smtps, STARTTLS on smtp submission', () => {
    expect(
      mailboxTransportOptions('smtps://u%40x.invalid:p%21w@mail.example.invalid'),
    ).toMatchObject({
      host: 'mail.example.invalid',
      port: 465,
      secure: true,
      requireTLS: false,
      auth: { user: 'u@x.invalid', pass: 'p!w' },
      tls: { rejectUnauthorized: true },
    });
    expect(mailboxTransportOptions('smtp://u:p@smtp.example.invalid')).toMatchObject({
      port: 587,
      secure: false,
      requireTLS: true,
    });
    expect(mailboxUrlIssue('https://u:p@x.invalid')).toMatch(/smtps:\/\/ or smtp:\/\//);
    expect(mailboxUrlIssue('smtp://smtp.example.invalid')).toMatch(/user and password/);
    expect(mailboxUrlIssue('smtps://u:p@mail.example.invalid')).toBeNull();
  });

  it('sends plain text with an escaped HTML alternative, right to left for Arabic', async () => {
    const sent: Record<string, unknown>[] = [];
    const m = createMailboxMailer({
      url: 'smtps://u:p@mail.example.invalid',
      from: 'Marketplace <no-reply@example.invalid>',
      createTransport: () => ({
        sendMail: async (o: Record<string, unknown>) => {
          sent.push(o);
          return {} as never;
        },
      }),
    });
    const msg = TEMPLATES.verify_email.ar(
      { name: '<b>Test</b>', verify_url: 'https://example.invalid/v?t=1' },
      'سوق',
    );
    await m.send('a@example.invalid', msg.subject, msg.text, {
      template: 'verify_email',
      locale: 'ar',
      id: 'row-1',
    });
    const o = sent[0]!;
    expect(o).toMatchObject({ to: 'a@example.invalid', subject: msg.subject, text: msg.text });
    expect(o.messageId).toBe('<row-1@example.invalid>');
    const html = String(o.html);
    expect(html).toContain('dir="rtl"');
    expect(html).toContain('&lt;b&gt;Test&lt;/b&gt;');
    expect(html).toContain('<a href="https://example.invalid/v?t=1" dir="ltr">');
    expect(renderHtml('Hello', 'en')).toContain('dir="ltr"');
  });

  it('is refused without the founder approval flag and in staging', () => {
    const base = parseEnv(process.env);
    expect(() =>
      createMailer({
        ...base,
        EMAIL_PROVIDER: 'mailbox',
        MAILBOX_SMTP_URL: 'smtps://u:p@mail.example.invalid',
        EMAIL_FROM: 'a@example.invalid',
        FEATURE_REAL_EMAIL: false,
      }),
    ).toThrow(/not approved/);
    const env = {
      ...process.env,
      EMAIL_PROVIDER: 'mailbox',
      MAILBOX_SMTP_URL: 'smtps://u:p@mail.example.invalid',
      EMAIL_FROM: 'a@example.invalid',
    };
    expect(() => parseEnv(env)).toThrow(EnvValidationError);
    try {
      parseEnv(env);
    } catch (e) {
      expect((e as EnvValidationError).issues.join()).toMatch(/FEATURE_REAL_EMAIL=true/);
    }
  });
});
