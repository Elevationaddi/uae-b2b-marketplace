import { createHash, timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import { ClamdError, clamdPing, clamdScan } from './clamd';

/**
 * Scanning gateway (decision P9-22): a small HTTPS-fronted service that runs next to clamd in one
 * container (for example a Render private-repository Docker service) and exposes
 *
 * - `POST /scan` with `Authorization: Bearer <SCANNER_TOKEN>` and the raw file as the body:
 *   200 `{"result":"clean"}` or `{"result":"infected","signature":"..."}`; 401 without the token;
 *   413 over the size limit; 502 when clamd gives no verdict.
 * - `GET /healthz`: 200 when clamd answers PING, else 503 (no token, no details).
 *
 * clamd itself listens only inside the container. Files are held in memory for the scan and
 * never written to disk or logged.
 */
export type GatewayOptions = {
  token: string;
  clamdUrl: string;
  maxBytes?: number;
  log?: (entry: Record<string, unknown>) => void;
};

const digest = (s: string) => createHash('sha256').update(s).digest();

export function createGateway(opts: GatewayOptions): http.Server {
  const maxBytes = opts.maxBytes ?? 20 * 1024 * 1024;
  const expected = digest(`Bearer ${opts.token}`);
  const log = opts.log ?? (() => {});
  const json = (res: http.ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  return http.createServer((req, res) => {
    const path = (req.url ?? '/').split('?')[0];
    if (req.method === 'GET' && path === '/healthz') {
      void clamdPing({ url: opts.clamdUrl, timeoutMs: 5_000 }).then((ok) =>
        json(res, ok ? 200 : 503, { status: ok ? 'ok' : 'unavailable' }),
      );
      return;
    }
    if (req.method !== 'POST' || path !== '/scan') return json(res, 404, { error: 'not_found' });
    if (!timingSafeEqual(digest(req.headers.authorization ?? ''), expected)) {
      req.resume();
      return json(res, 401, { error: 'unauthorized' });
    }
    const declared = Number(req.headers['content-length'] ?? '0');
    if (declared > maxBytes) {
      req.resume();
      return json(res, 413, { error: 'too_large' });
    }
    const parts: Buffer[] = [];
    let size = 0;
    let aborted = false;
    req.on('data', (d: Buffer) => {
      if (aborted) return;
      size += d.length;
      if (size > maxBytes) {
        aborted = true;
        json(res, 413, { error: 'too_large' });
        req.destroy();
        return;
      }
      parts.push(d);
    });
    req.on('end', () => {
      if (aborted) return;
      const started = Date.now();
      clamdScan(Buffer.concat(parts), { url: opts.clamdUrl })
        .then((v) => {
          log({ msg: 'scan', bytes: size, infected: v.infected, ms: Date.now() - started });
          json(
            res,
            200,
            v.infected ? { result: 'infected', signature: v.signature } : { result: 'clean' },
          );
        })
        .catch((e: unknown) => {
          log({ msg: 'scan_failed', err: e instanceof ClamdError ? e.message : String(e) });
          json(res, 502, { error: 'scan_failed' });
        });
    });
  });
}
