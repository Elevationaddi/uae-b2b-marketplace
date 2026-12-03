# Email through the existing business mailbox (decision P9-21, founder section 13)

**Status: prepared in code, not sending.** No email platform has been joined, no mailbox has been
connected and no real email has been sent. Sending needs the founder's written approval of this
method, and the founder entering the mailbox credentials directly in the hosting provider's secret
settings (never in chat or git).

## Why this route

The founder's Phase 9 message (section 13) rules out Resend and any other new email platform and
asked for an option that uses the company's existing business mailbox. Authenticated SMTP
submission to a mailbox the company already pays for adds no platform, account or cost. The
Resend adapter (`EMAIL_PROVIDER=live`) stays in the code, inactive.

## What the code does

| Part | Behaviour |
| --- | --- |
| `EMAIL_PROVIDER=mailbox` | Worker sends outbox emails through `MAILBOX_SMTP_URL` (`apps/worker/src/mailbox.ts`) |
| Approval switch | `FEATURE_REAL_EMAIL=true` is required with `mailbox` and refused with any other provider. Without it the configuration check fails and the worker refuses to start |
| Staging | Refuses `mailbox` and `live` (staging never sends email; it keeps the `catcher`) |
| Production | Requires `mailbox` or `live`, because email verification is mandatory (decision 7) |
| Encryption | `smtps://` uses implicit TLS on 465; `smtp://` must upgrade with STARTTLS on 587 or nothing is sent. TLS 1.2 or later, certificates verified |
| Content | Same bilingual templates as today (English and Arabic, chosen by the recipient's language). Plain text plus an escaped HTML version; Arabic is right to left; https links are clickable |
| Retries | The existing outbox retries failed sends with backoff. The outbox row id is the `Message-ID`, so a retry is recognisable |
| Timeouts | 15 s connect and greeting, 30 s socket, so a slow mail server does not hold a worker |

Tests: `apps/worker/test/mailbox.test.ts` (3: TLS options for both ports, HTML rendering with
escaping and RTL, Message-ID and headers through a fake transport; no network) and
`packages/config/src/env.test.ts` (3: production accepts an approved mailbox; flag, URL and sender
are required; the flag is refused with other providers and the mailbox is refused in staging).

## What the founder must check before approving (not verified by us)

These depend on the mailbox provider and the company's plan, which we cannot see. Each needs
checking against the provider's current documentation and admin console.

1. **Which provider hosts the mailbox** (for example Microsoft 365 or Google Workspace) and
   whether its plan allows SMTP submission from an application.
2. **Authentication method.**
   - Microsoft 365: SMTP AUTH is often disabled per tenant and per mailbox, and Microsoft has
     announced the retirement of basic (password) authentication for SMTP AUTH. If the tenant only
     allows OAuth 2.0, this adapter needs an OAuth extension that is **not built yet**; tell us and
     we will add it.
   - Google Workspace: SMTP with an app password requires 2-step verification on the sending
     account, and the administrator may block app passwords.
3. **Sending limits.** Business mailboxes have daily recipient and per-minute limits set by the
   provider. A pilot with a few companies fits easily; a launch with many users may not. Exceeding
   them can suspend the mailbox for all staff, so a dedicated sending mailbox (for example
   `no-reply@`) is recommended rather than a person's mailbox.
4. **Domain authentication.** SPF, DKIM and DMARC records for the sending domain, so messages are
   not marked as spam. These are DNS settings at the existing domain host; no purchase is needed.
5. **Sender address.** `EMAIL_FROM` must be the mailbox address or an alias it is allowed to send
   as.
6. **Privacy.** Sent emails will be stored in the mailbox's Sent folder at the provider, in the
   provider's data location. They contain names, company names and order numbers, not passwords
   or payment card data.

## Steps once approved (founder does the secret steps)

1. Create or choose the sending mailbox and enable SMTP submission for it (provider console).
2. Create an app password or equivalent credential for that mailbox.
3. In the hosting provider's environment settings for production only, set `EMAIL_PROVIDER=mailbox`,
   `EMAIL_FROM`, `MAILBOX_SMTP_URL` (credentials percent-encoded, for example `@` as `%40`) and
   `FEATURE_REAL_EMAIL=true`.
4. Send one verification email to a founder-controlled address and confirm delivery, language,
   right-to-left rendering and that it did not land in spam.

Production deployment itself remains blocked on the other launch requirements; this document only
removes the "no email route" blocker once the checks above pass.
