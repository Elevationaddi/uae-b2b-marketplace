import net from 'node:net';

/** Test helper, not shipped: excluded from the build. */
/** A fake clamd that decodes INSTREAM chunks and answers like the real daemon. */
export function fakeClamd(answer: (payload: Buffer) => string | null) {
  const received: Buffer[] = [];
  const server = net.createServer((sock) => {
    let buf = Buffer.alloc(0);
    let commandSeen = false;
    const chunks: Buffer[] = [];
    sock.on('data', (d: Buffer) => {
      buf = Buffer.concat([buf, d]);
      if (!commandSeen) {
        const end = buf.indexOf(0);
        if (end < 0) return;
        const command = buf.subarray(0, end).toString();
        buf = buf.subarray(end + 1);
        if (command === 'zPING') return void sock.end('PONG\0');
        if (command !== 'zINSTREAM') return void sock.end('UNKNOWN COMMAND\0');
        commandSeen = true;
      }
      while (buf.length >= 4) {
        const len = buf.readUInt32BE(0);
        if (buf.length < 4 + len) return;
        if (len === 0) {
          const payload = Buffer.concat(chunks);
          received.push(payload);
          const reply = answer(payload);
          if (reply !== null) sock.end(`${reply}\0`);
          return;
        }
        chunks.push(buf.subarray(4, 4 + len));
        buf = buf.subarray(4 + len);
      }
    });
  });
  return new Promise<{ url: string; received: Buffer[]; close: () => void }>((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as net.AddressInfo;
      resolve({ url: `tcp://127.0.0.1:${port}`, received, close: () => server.close() });
    }),
  );
}
