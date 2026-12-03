import { createGateway } from './gateway';

/** Gateway entry point. Refuses to start without a strong token. */
const token = process.env.SCANNER_TOKEN ?? '';
if (token.length < 32) {
  console.error('SCANNER_TOKEN (at least 32 random characters) is required. Refusing to start.');
  process.exit(1);
}
const clamdUrl = process.env.CLAMD_URL ?? 'tcp://127.0.0.1:3310';
const maxBytes = Number(process.env.SCANNER_MAX_BYTES ?? 20 * 1024 * 1024);
const port = Number(process.env.PORT ?? 10000);
createGateway({
  token,
  clamdUrl,
  maxBytes,
  log: (e) => console.log(JSON.stringify({ time: new Date().toISOString(), ...e })),
}).listen(port, () => console.log(JSON.stringify({ msg: 'scanner gateway listening', port })));
