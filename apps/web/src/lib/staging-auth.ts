import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * Staging protection (C-20): HTTP Basic credentials in front of every web and admin page and every
 * proxied API call when APP_ENV=staging. The API checks the same credentials itself (it also has
 * its own public address), so nothing under `/api/` is exempt. The scheduler runs in the worker
 * project with its own CRON_SECRET.
 */
export function stagingProtected(env: Record<string, string | undefined>): boolean {
  return env.APP_ENV === 'staging';
}

const digest = (v: string) => createHash('sha256').update(v).digest();

/** Constant-time check of an `Authorization: Basic …` header. */
export function stagingAuthorized(
  header: string | null,
  user: string | undefined,
  password: string | undefined,
): boolean {
  // Fail closed: staging without a configured password lets nobody in (the API also refuses to
  // start without one).
  if (!password || !user || !header?.startsWith('Basic ')) return false;
  let given: string;
  try {
    given = Buffer.from(header.slice(6).trim(), 'base64').toString('utf8');
  } catch {
    return false;
  }
  return timingSafeEqual(digest(given), digest(`${user}:${password}`));
}

export function stagingExempt(pathname: string): boolean {
  return pathname === '/robots.txt';
}

/** Header for the web server's own calls to the API in staging (empty elsewhere). */
export function stagingApiHeaders(env: Record<string, string | undefined>): Record<string, string> {
  if (!stagingProtected(env) || !env.STAGING_ACCESS_PASSWORD) return {};
  const user = env.STAGING_ACCESS_USER ?? 'staging';
  const token = Buffer.from(`${user}:${env.STAGING_ACCESS_PASSWORD}`).toString('base64');
  return { authorization: `Basic ${token}` };
}
