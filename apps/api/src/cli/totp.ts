/** DEVELOPMENT HELPER: prints the current TOTP code for a seeded admin or company owner/finance user. Refuses production. */
import { authenticator } from 'otplib';
import { DEV_ADMIN_TOTP, DEV_COMPANY_TOTP } from './seed-secrets';

const ALL = { ...DEV_ADMIN_TOTP, ...DEV_COMPANY_TOTP };

if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to run in production.');
  process.exit(1);
}
const email = process.argv[2];
const secret = email ? ALL[email] : undefined;
if (!secret) {
  console.error(`usage: pnpm dev:totp <email>  (one of: ${Object.keys(ALL).join(', ')})`);
  process.exit(2);
}
console.log(authenticator.generate(secret));
