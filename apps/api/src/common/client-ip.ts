import type { NextFunction, Request, Response } from 'express';
import { isIP } from 'node:net';

/**
 * SEC-05 (Phase 9A): which request header carries the real client IP. On Vercel the platform sets
 * `x-real-ip`, `x-forwarded-for` and `x-vercel-forwarded-for` at its edge and does not forward a
 * client-supplied value. Whether the original client IP survives the web project's rewrite to the
 * API project must be confirmed on the first staging deployment (founder-setup-guide, step 9);
 * until then the default is Express's own `trust proxy` handling (`TRUST_PROXY`).
 *
 * Only the first, syntactically valid IP of the configured header is used; anything else falls
 * back to Express's value, so a malformed header cannot become a rate-limit key.
 */
export function clientIpFrom(
  headers: Request['headers'],
  header: string | undefined,
  fallback: string | undefined,
): string | undefined {
  if (!header) return fallback;
  const raw = headers[header.toLowerCase()];
  const first = (Array.isArray(raw) ? raw[0] : raw)?.split(',')[0]?.trim();
  return first && isIP(first) ? first : fallback;
}

/** Express middleware: replace req.ip with the configured header's client IP. */
export function clientIpMiddleware(header: string | undefined) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (header) {
      const ip = clientIpFrom(req.headers, header, req.ip);
      Object.defineProperty(req, 'ip', { value: ip, configurable: true });
    }
    next();
  };
}
