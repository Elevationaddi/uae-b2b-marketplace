import { afterEach, describe, expect, it } from 'vitest';
import { clamdPing, clamdScan, ClamdError } from './clamd';
import { fakeClamd } from './fake-clamd';

let close: (() => void) | undefined;
afterEach(() => close?.());

describe('clamd INSTREAM client', () => {
  it('streams the file in chunks and reports a clean verdict', async () => {
    const srv = await fakeClamd(() => 'stream: OK');
    close = srv.close;
    const file = Buffer.alloc(200_000, 7);
    expect(await clamdScan(file, { url: srv.url, chunkBytes: 65_536 })).toEqual({
      infected: false,
    });
    expect(srv.received[0]!.equals(file)).toBe(true);
  });

  it('reports the signature of an infected file', async () => {
    const srv = await fakeClamd(() => 'stream: Win.Test.EICAR_HDB-1 FOUND');
    close = srv.close;
    expect(await clamdScan(Buffer.from('x'), { url: srv.url })).toEqual({
      infected: true,
      signature: 'Win.Test.EICAR_HDB-1',
    });
  });

  it('fails closed on errors, size limits, silence and an unreachable daemon', async () => {
    const limit = await fakeClamd(() => 'INSTREAM size limit exceeded. ERROR');
    await expect(clamdScan(Buffer.from('x'), { url: limit.url })).rejects.toBeInstanceOf(
      ClamdError,
    );
    limit.close();
    const silent = await fakeClamd(() => null);
    await expect(clamdScan(Buffer.from('x'), { url: silent.url, timeoutMs: 200 })).rejects.toThrow(
      /timed out/,
    );
    silent.close();
    await expect(clamdScan(Buffer.from('x'), { url: 'tcp://127.0.0.1:1' })).rejects.toThrow(
      /connection failed/,
    );
  });

  it('answers PING', async () => {
    const srv = await fakeClamd(() => 'stream: OK');
    close = srv.close;
    expect(await clamdPing({ url: srv.url })).toBe(true);
    expect(await clamdPing({ url: 'tcp://127.0.0.1:1' })).toBe(false);
  });
});

/**
 * Against a real ClamAV daemon, when one is available locally:
 * `docker run -d -p 127.0.0.1:3310:3310 clamav/clamav:1.4` and CLAMAV_TEST_URL=tcp://127.0.0.1:3310.
 * Skipped otherwise (CI has no ClamAV).
 */
describe.skipIf(!process.env.CLAMAV_TEST_URL)('real clamd', () => {
  const url = process.env.CLAMAV_TEST_URL!;
  const eicar = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
  it('detects the EICAR test file and passes a clean PDF', async () => {
    expect(await clamdScan(Buffer.from(eicar), { url })).toEqual({
      infected: true,
      signature: 'Eicar-Test-Signature',
    });
    expect(await clamdScan(Buffer.from('%PDF-1.4\nfictional\n%%EOF'), { url })).toEqual({
      infected: false,
    });
  });
});
