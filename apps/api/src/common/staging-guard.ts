import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Staging access control for the API itself (C-20, founder message of 2026-11-29). The web app's
 * password prompt is not enough: a deployed API (Vercel or Render) also has its own public
 * address, so in staging every API request must carry the same HTTP Basic credentials. Browsers
 * resend them automatically on same-origin `/api/v1` calls once the person has entered the
 * staging password, and the web server adds them to its own server-side calls.
 *
 * Nothing is exempt: the sandbox payment provider delivers its webhooks internally, the
 * scheduler runs in the worker with its own CRON_SECRET, and files are only ever served through
 * API routes. Production does not use this guard.
 */
const digest = (v: string) => createHash('sha256').update(v).digest();

export function basicAuthorized(
  header: string | undefined,
  user: string,
  password: string | undefined,
): boolean {
  if (!password || !header?.startsWith('Basic ')) return false;
  const given = Buffer.from(header.slice(6).trim(), 'base64').toString('utf8');
  return timingSafeEqual(digest(given), digest(`${user}:${password}`));
}

export function stagingGuard(user: string, password: string | undefined) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (basicAuthorized(req.headers.authorization, user, password)) return next();
    res.status(401);
    res.setHeader('www-authenticate', 'Basic realm="Staging", charset="UTF-8"');
    res.setHeader('cache-control', 'no-store');
    res.json({
      error: { code: 'UNAUTHENTICATED', message_key: 'common.staging_password', field_errors: {} },
    });
  };
}
