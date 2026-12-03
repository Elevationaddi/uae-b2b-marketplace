import net from 'node:net';
import type { AppEnv } from '@app/config';
import { afterEach, describe, expect, it } from 'vitest';
import { ApiError } from '../common/api-error';
import { ScannerService } from './scanner.service';

const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
const servers: net.Server[] = [];
afterEach(() => servers.splice(0).forEach((s) => s.close()));

/** Fake clamd: waits for the end of the INSTREAM upload, then answers. */
async function clamd(reply: (body: string) => string) {
  const server = net.createServer((sock) => {
    let all = Buffer.alloc(0);
    sock.on('data', (d: Buffer) => {
      all = Buffer.concat([all, d]);
      if (all.length >= 4 && all.subarray(-4).equals(Buffer.alloc(4)))
        sock.end(`${reply(all.toString('latin1'))}\0`);
    });
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return `tcp://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
}
const env = (o: Record<string, unknown>) => o as unknown as AppEnv;

describe('ScannerService', () => {
  it('sandbox-eicar detects only the EICAR test string; disabled is not enabled', async () => {
    const s = new ScannerService(env({ FILE_SCANNER: 'sandbox-eicar' }));
    expect(await s.scan(Buffer.from(EICAR))).toBe('INFECTED');
    expect(await s.scan(Buffer.from('%PDF-1.4'))).toBe('CLEAN');
    expect(new ScannerService(env({ FILE_SCANNER: 'disabled' })).enabled).toBe(false);
  });

  it('live refuses to start without CLAMAV_URL', () => {
    expect(() => new ScannerService(env({ FILE_SCANNER: 'live' }))).toThrow(/CLAMAV_URL/);
  });

  it('live returns the clamd verdict and refuses the upload (503) when no verdict comes', async () => {
    const url = await clamd((b) =>
      b.includes('EICAR') ? 'stream: Eicar-Test-Signature FOUND' : 'stream: OK',
    );
    const s = new ScannerService(env({ FILE_SCANNER: 'live', CLAMAV_URL: url }));
    expect(s.enabled).toBe(true);
    expect(await s.scan(Buffer.from(EICAR))).toBe('INFECTED');
    expect(await s.scan(Buffer.from('%PDF-1.4 fictional'))).toBe('CLEAN');

    const broken = await clamd(() => 'INSTREAM size limit exceeded. ERROR');
    const b = new ScannerService(env({ FILE_SCANNER: 'live', CLAMAV_URL: broken }));
    const err = await b.scan(Buffer.from('x')).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
      messageKey: 'file.scanning_unavailable',
    });
    const down = new ScannerService(env({ FILE_SCANNER: 'live', CLAMAV_URL: 'tcp://127.0.0.1:1' }));
    await expect(down.scan(Buffer.from('x'))).rejects.toBeInstanceOf(ApiError);
  });
});
