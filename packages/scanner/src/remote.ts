import { ClamdError, clamdScan, type ClamdVerdict } from './clamd';

/**
 * Client for the scanning gateway (`gateway.ts`), used when the API cannot reach clamd directly,
 * for example an API on Vercel and the scanner on Render: HTTPS with a bearer token.
 */
export async function gatewayScan(
  content: Buffer,
  opts: { url: string; token: string; timeoutMs?: number; fetchImpl?: typeof fetch },
): Promise<ClamdVerdict> {
  const doFetch = opts.fetchImpl ?? fetch;
  let res: Response;
  try {
    res = await doFetch(new URL('/scan', opts.url), {
      method: 'POST',
      headers: {
        authorization: `Bearer ${opts.token}`,
        'content-type': 'application/octet-stream',
      },
      body: new Uint8Array(content),
      signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
    });
  } catch (e) {
    throw new ClamdError(`scanner gateway unreachable: ${(e as Error).message}`);
  }
  if (res.status !== 200) throw new ClamdError(`scanner gateway answered ${res.status}`);
  const body = (await res.json().catch(() => null)) as {
    result?: string;
    signature?: unknown;
  } | null;
  if (body?.result === 'clean') return { infected: false };
  if (body?.result === 'infected' && typeof body.signature === 'string')
    return { infected: true, signature: body.signature };
  throw new ClamdError('scanner gateway returned no verdict');
}

/** Scan through whichever endpoint CLAMAV_URL names: tcp:// or tls:// clamd, or the https gateway. */
export function scanFile(
  content: Buffer,
  opts: { url: string; token?: string; caPem?: string; timeoutMs?: number },
): Promise<ClamdVerdict> {
  if (new URL(opts.url).protocol === 'https:') {
    if (!opts.token) return Promise.reject(new ClamdError('scanner gateway token missing'));
    return gatewayScan(content, { url: opts.url, token: opts.token, timeoutMs: opts.timeoutMs });
  }
  return clamdScan(content, opts);
}
