import { Inject, Injectable, Logger } from '@nestjs/common';
import type { AppEnv } from '@app/config';
import { ApiError } from '../common/api-error';
import { APP_ENV } from '../infra/tokens';
import { ClamdError, scanFile } from '@app/scanner';

/** EICAR anti-malware test signature (public test string, not malware). */
const EICAR = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';

export type ScanResult = 'CLEAN' | 'INFECTED';

/**
 * Malware scanning adapter.
 * - sandbox-eicar: DEVELOPMENT ONLY. Detects the EICAR test file so the quarantine path can be
 *   exercised end to end. It is not a malware scanner and is refused in production.
 * - disabled: uploads are refused (no file is accepted unscanned).
 * - live: the ClamAV daemon at CLAMAV_URL (decision P9-22, `clamd.ts`). Configuration refuses
 *   live without a protected endpoint (tls:// or private tcp:// clamd, or the https gateway in
 *   `packages/scanner` with CLAMAV_TOKEN); a scan that cannot complete refuses the upload (503).
 */
@Injectable()
export class ScannerService {
  private readonly log = new Logger('ScannerService');

  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {
    if (env.FILE_SCANNER === 'live' && !env.CLAMAV_URL) {
      throw new Error('FILE_SCANNER=live needs CLAMAV_URL. Refusing to start.');
    }
  }

  get enabled(): boolean {
    return this.env.FILE_SCANNER === 'sandbox-eicar' || this.env.FILE_SCANNER === 'live';
  }

  async scan(content: Buffer): Promise<ScanResult> {
    if (!this.enabled) throw new Error('scanner disabled');
    if (this.env.FILE_SCANNER === 'sandbox-eicar')
      return content.includes(EICAR) ? 'INFECTED' : 'CLEAN';
    try {
      const verdict = await scanFile(content, {
        url: this.env.CLAMAV_URL!,
        token: this.env.CLAMAV_TOKEN,
        caPem: this.env.CLAMAV_CA_PEM?.replace(/\\n/g, '\n'),
      });
      if (verdict.infected) {
        this.log.warn({ msg: 'upload rejected by malware scan', signature: verdict.signature });
        return 'INFECTED';
      }
      return 'CLEAN';
    } catch (err) {
      if (!(err instanceof ClamdError)) throw err;
      this.log.error({ msg: 'malware scan unavailable', err: err.message });
      throw new ApiError('PROVIDER_UNAVAILABLE', 'file.scanning_unavailable');
    }
  }
}

/** Identify allowed file types by magic bytes; never trust the client-declared type. */
export function sniffMime(buf: Buffer): 'application/pdf' | 'image/png' | 'image/jpeg' | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-')
    return 'application/pdf';
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  )
    return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  return null;
}

export function sanitizeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file';
  const cleaned = base
    .replace(/[^\p{L}\p{N}._ -]/gu, '_')
    .replace(/^\.+/, '')
    .slice(0, 150)
    .trim();
  return cleaned || 'file';
}
