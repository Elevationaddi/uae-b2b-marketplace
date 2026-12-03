import type { AddressInfo } from 'node:net';
import type http from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { fakeClamd } from './fake-clamd';
import { createGateway } from './gateway';
import { scanFile } from './remote';

const TOKEN = 'fictional-scanner-token-0123456789abcdef';
const cleanup: (() => void)[] = [];
afterEach(() => cleanup.splice(0).forEach((f) => f()));

async function start(answer: (b: Buffer) => string | null, maxBytes?: number) {
  const clamd = await fakeClamd(answer);
  const server: http.Server = createGateway({ token: TOKEN, clamdUrl: clamd.url, maxBytes });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  cleanup.push(() => server.close(), clamd.close);
  return { base, clamd };
}
const post = (base: string, body: Buffer, token = TOKEN) =>
  fetch(`${base}/scan`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}` },
    body: new Uint8Array(body),
  });

describe('scanning gateway', () => {
  it('scans with the token and returns the verdict', async () => {
    const { base, clamd } = await start((b) =>
      b.toString().includes('EICAR') ? 'stream: Eicar-Test-Signature FOUND' : 'stream: OK',
    );
    const clean = await post(base, Buffer.from('%PDF-1.4 fictional'));
    expect(clean.status).toBe(200);
    expect(await clean.json()).toEqual({ result: 'clean' });
    expect(clamd.received[0]!.toString()).toBe('%PDF-1.4 fictional');
    const bad = await post(base, Buffer.from('EICAR'));
    expect(await bad.json()).toEqual({ result: 'infected', signature: 'Eicar-Test-Signature' });
  });

  it('refuses a wrong or missing token, oversize files, other routes; reports health', async () => {
    const { base, clamd } = await start(() => 'stream: OK', 10);
    expect((await post(base, Buffer.from('x'), 'wrong')).status).toBe(401);
    expect((await fetch(`${base}/scan`, { method: 'POST', body: 'x' })).status).toBe(401);
    expect((await post(base, Buffer.alloc(11))).status).toBe(413);
    expect((await fetch(`${base}/other`)).status).toBe(404);
    expect(clamd.received).toHaveLength(0);
    expect((await fetch(`${base}/healthz`)).status).toBe(200);
  });

  it('answers 502 when clamd gives no verdict, and the client fails closed', async () => {
    const { base } = await start(() => 'INSTREAM size limit exceeded. ERROR');
    expect((await post(base, Buffer.from('x'))).status).toBe(502);
    // scanFile over https needs a token; the http test server stands in through gatewayScan.
    await expect(scanFile(Buffer.from('x'), { url: 'https://scanner.invalid' })).rejects.toThrow(
      /token missing/,
    );
  });
});

describe('gateway client', () => {
  it('maps verdicts and refuses anything else', async () => {
    const { gatewayScan } = await import('./remote');
    const reply = (status: number, body: unknown) => async () =>
      new Response(JSON.stringify(body), { status });
    const opts = (f: () => Promise<Response>) => ({
      url: 'https://scanner.invalid',
      token: TOKEN,
      fetchImpl: f as unknown as typeof fetch,
    });
    expect(await gatewayScan(Buffer.from('x'), opts(reply(200, { result: 'clean' })))).toEqual({
      infected: false,
    });
    expect(
      await gatewayScan(
        Buffer.from('x'),
        opts(reply(200, { result: 'infected', signature: 'Sig-1' })),
      ),
    ).toEqual({ infected: true, signature: 'Sig-1' });
    await expect(gatewayScan(Buffer.from('x'), opts(reply(401, {})))).rejects.toThrow(/401/);
    await expect(gatewayScan(Buffer.from('x'), opts(reply(200, { ok: 1 })))).rejects.toThrow(
      /no verdict/,
    );
    await expect(
      gatewayScan(
        Buffer.from('x'),
        opts(async () => {
          throw new Error('ECONNREFUSED');
        }),
      ),
    ).rejects.toThrow(/unreachable/);
  });
});

describe.skipIf(!process.env.CLAMAV_TEST_URL)('gateway in front of a real clamd', () => {
  it('detects the EICAR test file', async () => {
    const server = createGateway({ token: TOKEN, clamdUrl: process.env.CLAMAV_TEST_URL! });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    cleanup.push(() => server.close());
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const eicar = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
    expect(await (await post(base, Buffer.from(eicar))).json()).toEqual({
      result: 'infected',
      signature: 'Eicar-Test-Signature',
    });
    expect((await fetch(`${base}/healthz`)).status).toBe(200);
  });
});
