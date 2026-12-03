import { request, test as setup } from '@playwright/test';
import { PASSWORD, WEB } from './support/helpers';
import { authFile, DEV_COMPANY_TOTP, ensureAuthDir, reserveCode } from './support/mfa';

/**
 * Phase 9K: seeded owners and finance users must pass two-step sign-in. Each is signed in once
 * per run here (password, then a TOTP code) and the session is reused by the browser tests, so
 * parallel tests do not compete for the same one-time codes. The full sign-in screens are tested
 * in company-mfa.spec.ts with fresh accounts.
 */
setup('sign in the seeded owners and finance users with two-step sign-in', async () => {
  setup.setTimeout(120_000);
  ensureAuthDir();
  const origin = new URL(WEB).origin;
  await Promise.all(
    Object.entries(DEV_COMPANY_TOTP).map(async ([email, secret]) => {
      const ctx = await request.newContext({ baseURL: WEB });
      const csrf = async () =>
        (await ctx.storageState()).cookies.find((c) => /csrf$/.test(c.name))?.value ?? '';
      await ctx.get('/api/v1/auth/csrf');
      const login = await ctx.post('/api/v1/auth/login', {
        data: { email, password: PASSWORD },
        headers: { origin, 'x-csrf-token': await csrf() },
      });
      if (!login.ok()) throw new Error(`login ${email}: ${login.status()} ${await login.text()}`);
      const verify = await ctx.post('/api/v1/auth/mfa/verify', {
        data: { code: await reserveCode(secret) },
        headers: { origin, 'x-csrf-token': await csrf() },
      });
      if (!verify.ok()) throw new Error(`mfa ${email}: ${verify.status()} ${await verify.text()}`);
      await ctx.storageState({ path: authFile(email) });
      await ctx.dispose();
    }),
  );
});
