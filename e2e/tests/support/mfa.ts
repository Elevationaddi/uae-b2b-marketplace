import { closeSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { authenticator } from 'otplib';

authenticator.options = { window: 1 };

/**
 * Phase 9K: fixed development TOTP secrets of seeded company owners and finance users
 * (apps/api/src/cli/seed-secrets.ts, docs/TEST_ACCOUNTS.md). Two-step sign-in is mandatory for them.
 */
export const DEV_COMPANY_TOTP: Record<string, string> = {
  'buyer.owner@falcon-trading.test': 'JBSWY3DPEHPK3PXPFALCONOW',
  'buyer.owner@sahara-hospitality.test': 'JBSWY3DPEHPK3PXPSAHARAOW',
  'seller.owner@desert-pack.test': 'JBSWY3DPEHPK3PXPDESERTOW',
  'seller.finance@desert-pack.test': 'JBSWY3DPEHPK3PXPDESERTFI',
  'dual.owner@oasis-textiles.test': 'JBSWY3DPEHPK3PXPOASISOWN',
  'draft.owner@palm-office.test': 'JBSWY3DPEHPK3PXPPALMOWNR',
  'seller.owner@gulf-weave.test': 'JBSWY3DPEHPK3PXPGULFOWNR',
  'seller.owner@emirates-pantry.test': 'JBSWY3DPEHPK3PXPPANTRYOW',
};

/** Signed-in sessions of the seeded MFA users, prepared once per run by auth.setup.ts. */
export const AUTH_DIR = resolve(__dirname, '../../.auth');
export const authFile = (email: string) => join(AUTH_DIR, `${email}.json`);

const STEP_MS = 30_000;
const STATE = join(tmpdir(), 'marketplace-e2e-totp.json');
const LOCK = `${STATE}.lock`;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function withLock<T>(fn: () => T): Promise<T> {
  for (let i = 0; i < 400; i++) {
    try {
      closeSync(openSync(LOCK, 'wx'));
      try {
        return fn();
      } finally {
        unlinkSync(LOCK);
      }
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      await sleep(25);
    }
  }
  // A crashed worker can leave the lock behind; take it over.
  unlinkSync(LOCK);
  return fn();
}

/**
 * The API accepts each TOTP code once (replay block) and accepts the current and next 30-second
 * step. Parallel workers using the same seeded account reserve distinct steps through a lock file,
 * waiting for the next step when both are taken.
 */
export async function reserveCode(secret: string): Promise<string> {
  for (;;) {
    const code = await withLock(() => {
      let state: Record<string, number> = {};
      try {
        state = JSON.parse(readFileSync(STATE, 'utf8')) as Record<string, number>;
      } catch {
        state = {};
      }
      const now = Math.floor(Date.now() / STEP_MS);
      const last = state[secret] ?? -Infinity;
      const step = Math.max(now, last + 1);
      if (step > now + 1) return null;
      state[secret] = step;
      writeFileSync(STATE, JSON.stringify(state));
      return authenticator.clone({ epoch: step * STEP_MS + 1000 }).generate(secret);
    });
    if (code) return code;
    await sleep(STEP_MS - (Date.now() % STEP_MS) + 200);
  }
}

export function ensureAuthDir() {
  mkdirSync(AUTH_DIR, { recursive: true });
}
