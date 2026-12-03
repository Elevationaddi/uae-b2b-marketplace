import net from 'node:net';
import tls from 'node:tls';

/**
 * Minimal ClamAV daemon client (founder Phase 9 section 14, conflict C-22). Uses clamd's
 * INSTREAM command: `zINSTREAM\0`, then chunks of `<uint32 big-endian length><bytes>`, ended by
 * a zero-length chunk. clamd answers `stream: OK`, `stream: <signature> FOUND`, or an error.
 *
 * Fails closed: a timeout, connection error, size-limit reply or anything unrecognised throws, so
 * the caller refuses the upload instead of storing an unscanned file.
 */
export type ClamdOptions = {
  url: string;
  caPem?: string;
  timeoutMs?: number;
  chunkBytes?: number;
};

export type ClamdVerdict = { infected: false } | { infected: true; signature: string };

export class ClamdError extends Error {}

/** Open a connection to clamd and run one command; resolves with clamd's reply text. */
function clamdCommand(opts: ClamdOptions, write: (socket: net.Socket) => void): Promise<string> {
  const u = new URL(opts.url);
  const host = u.hostname;
  const port = Number(u.port);
  const timeoutMs = opts.timeoutMs ?? 30_000;

  return new Promise((resolve, reject) => {
    let settled = false;
    const reply: Buffer[] = [];
    const finish = (err: Error | null, text?: string) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      if (err) reject(err);
      else resolve(text!);
    };
    const socket =
      u.protocol === 'tls:'
        ? tls.connect(
            {
              host,
              port,
              servername: net.isIP(host) ? undefined : host,
              ca: opts.caPem,
              minVersion: 'TLSv1.2',
              rejectUnauthorized: true,
            },
            () => write(socket),
          )
        : net.connect({ host, port }, () => write(socket));
    socket.setTimeout(timeoutMs, () => finish(new ClamdError('clamd timed out')));
    socket.on('error', (e) => finish(new ClamdError(`clamd connection failed: ${e.message}`)));
    socket.on('data', (d: Buffer) => {
      reply.push(d);
      if (d.includes(0)) socket.end();
    });
    socket.on('close', () =>
      finish(null, Buffer.concat(reply).toString('utf8').replace(/\0/g, '').trim()),
    );
  });
}

export async function clamdScan(content: Buffer, opts: ClamdOptions): Promise<ClamdVerdict> {
  const chunk = opts.chunkBytes ?? 64 * 1024;
  const text = await clamdCommand(opts, (socket) => {
    socket.write('zINSTREAM\0');
    for (let i = 0; i < content.length; i += chunk) {
      const part = content.subarray(i, i + chunk);
      const len = Buffer.alloc(4);
      len.writeUInt32BE(part.length);
      socket.write(len);
      socket.write(part);
    }
    socket.write(Buffer.alloc(4));
  });
  if (text === 'stream: OK') return { infected: false };
  const found = /^stream: (.+) FOUND$/.exec(text);
  if (found) return { infected: true, signature: found[1]! };
  throw new ClamdError(`clamd did not return a verdict: ${text.slice(0, 200) || '(empty)'}`);
}

/** clamd liveness: `zPING` answers `PONG`. */
export async function clamdPing(opts: ClamdOptions): Promise<boolean> {
  try {
    return (await clamdCommand(opts, (s) => s.write('zPING\0'))) === 'PONG';
  } catch {
    return false;
  }
}
