import nodemailer, { type Transporter } from 'nodemailer';

/**
 * Founder Phase 9 section 13: email through the Operator's existing business mailbox (SMTP
 * submission, for example a Microsoft 365 or Google Workspace mailbox the founder already pays
 * for). Prepared, not sending: configuration refuses `EMAIL_PROVIDER=mailbox` unless the founder
 * sets FEATURE_REAL_EMAIL=true, and staging refuses it entirely.
 *
 * - TLS is mandatory: smtps:// uses implicit TLS (port 465); smtp:// must upgrade with STARTTLS
 *   (port 587) or the message is not sent. Certificates are verified.
 * - Each email is plain text with an HTML alternative; Arabic is rendered right to left.
 * - The outbox row id becomes the Message-ID, so a retried delivery is recognisable.
 */
export type TransportFactory = (options: Record<string, unknown>) => Pick<Transporter, 'sendMail'>;

export function mailboxTransportOptions(url: string): Record<string, unknown> {
  const u = new URL(url);
  const secure = u.protocol === 'smtps:';
  return {
    host: u.hostname,
    port: u.port ? Number(u.port) : secure ? 465 : 587,
    secure,
    requireTLS: !secure,
    auth: { user: decodeURIComponent(u.username), pass: decodeURIComponent(u.password) },
    tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
    // Fail fast so the outbox retries later instead of holding a worker.
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
  };
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** HTML alternative of a plain-text template: escaped, links clickable, RTL for Arabic. */
export function renderHtml(text: string, locale: string): string {
  const dir = locale === 'ar' ? 'rtl' : 'ltr';
  const body = escapeHtml(text)
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p>${p
          .replace(/(https:\/\/[^\s<]+)/g, '<a href="$1" dir="ltr">$1</a>')
          .replace(/\n/g, '<br>')}</p>`,
    )
    .join('\n');
  return `<!doctype html><html lang="${locale === 'ar' ? 'ar' : 'en'}" dir="${dir}"><head><meta charset="utf-8"></head><body style="font-family:Arial,Tahoma,sans-serif;line-height:1.5;text-align:${dir === 'rtl' ? 'right' : 'left'}">${body}</body></html>`;
}

export function createMailboxMailer(opts: {
  url: string;
  from: string;
  createTransport?: TransportFactory;
}) {
  const factory: TransportFactory =
    opts.createTransport ?? ((o) => nodemailer.createTransport(o as never));
  const transport = factory(mailboxTransportOptions(opts.url));
  const domain = opts.from.split('@')[1]?.replace(/>$/, '') ?? 'mailbox.invalid';
  return {
    async send(
      to: string,
      subject: string,
      text: string,
      meta?: { template: string; locale: string; id?: string },
    ): Promise<void> {
      const locale = meta?.locale ?? 'en';
      await transport.sendMail({
        from: opts.from,
        to,
        subject,
        text,
        html: renderHtml(text, locale),
        ...(meta?.id ? { messageId: `<${meta.id}@${domain}>` } : {}),
        headers: { 'Content-Language': locale === 'ar' ? 'ar' : 'en' },
      });
    },
  };
}
