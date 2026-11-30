/**
 * SEC-13 (Phase 9A): offline weak-password check. No external service is called. Length stays the
 * main rule (NIST 800-63B: at least 12 characters); this refuses passwords that are long but
 * trivially guessable: well-known passwords and their simple variants, a single repeated
 * character or short repeated pattern, keyboard or number sequences, and the account's own email
 * name or company name.
 */

/** Well-known passwords of 12 or more characters (lower case), from public breach frequency lists. */
const COMMON = new Set([
  '123456789012',
  '1234567890123',
  '12345678901234',
  '123456789123',
  '111111111111',
  '000000000000',
  '123123123123',
  'password1234',
  'password12345',
  'password123456',
  'passwordpassword',
  'password@123',
  'password!123',
  'p@ssw0rd1234',
  'p@ssword1234',
  'qwertyuiop12',
  'qwertyuiopas',
  'qwertyuiopasdf',
  'qwertyuiopasdfghjkl',
  'qwerty123456',
  'qwertyqwerty',
  'asdfghjkl123',
  'asdfghjklqwe',
  'zxcvbnm12345',
  '1qaz2wsx3edc',
  '1q2w3e4r5t6y',
  'q1w2e3r4t5y6',
  'abcdefghijkl',
  'abc123abc123',
  'iloveyou1234',
  'letmein12345',
  'welcome12345',
  'welcome@1234',
  'welcome123456',
  'administrator',
  'admin1234567',
  'admin@123456',
  'changeme1234',
  'trustno11234',
  'football1234',
  'baseball1234',
  'sunshine1234',
  'princess1234',
  'dragon123456',
  'monkey123456',
  'master123456',
  'superman1234',
  'starwars1234',
  'whatever1234',
  'computer1234',
  'internet1234',
  'secret123456',
  'mypassword12',
  'mypassword123',
  'thisismypassword',
  'correcthorsebatterystaple',
  'dubai1234567',
  'dubai@123456',
  'uae123456789',
  'emirates1234',
  'marketplace1',
  'marketplace12',
  'marketplace123',
]);

const SEQUENCES = [
  'abcdefghijklmnopqrstuvwxyz',
  '012345678901234567890123456789',
  'qwertyuiop',
  'asdfghjkl',
  'zxcvbnm',
  '1qaz2wsx3edc4rfv5tgb',
];

/** Common base words: a password that is only one of these plus digits or symbols is refused. */
const COMMON_BASES = new Set([
  'password',
  'passwort',
  'qwerty',
  'qwertyuiop',
  'welcome',
  'letmein',
  'admin',
  'administrator',
  'iloveyou',
  'monkey',
  'dragon',
  'football',
  'baseball',
  'sunshine',
  'princess',
  'master',
  'superman',
  'starwars',
  'whatever',
  'computer',
  'internet',
  'secret',
  'mypassword',
  'changeme',
  'trustno',
  'marketplace',
  'dubai',
  'emirates',
]);

/** Drop leading and trailing digits and symbols and undo common swaps (p@ssw0rd1! → password). */
function base(pw: string): string {
  return pw
    .toLowerCase()
    .replace(/^[^a-z@$]+/, '')
    .replace(/[^a-z]+$/, '')
    .replace(/@/g, 'a')
    .replace(/\$/g, 's')
    .replace(/0/g, 'o')
    .replace(/1/g, 'i')
    .replace(/3/g, 'e');
}

function isRepeatedPattern(pw: string): boolean {
  // "aaaaaaaaaaaa", "abcabcabcabc", "12121212..." : a unit of up to 4 characters repeated.
  for (let n = 1; n <= 4; n++) {
    const unit = pw.slice(0, n);
    if (unit.repeat(Math.ceil(pw.length / n)).slice(0, pw.length) === pw) return true;
  }
  return false;
}

function isSequence(pw: string): boolean {
  const lower = pw.toLowerCase();
  for (const seq of SEQUENCES) {
    const both = [seq, [...seq].reverse().join('')];
    for (const s of both) if (s.length >= 8 && lower.length >= 8 && s.includes(lower)) return true;
  }
  return false;
}

export type WeakPasswordReason = 'common' | 'pattern' | 'personal';

/**
 * Returns why a password is too weak, or null. `context` holds the account's email and, where
 * known, its name or company name: a password that is mostly one of these is refused.
 */
export function weakPasswordReason(
  pw: string,
  context: { email?: string; names?: (string | null | undefined)[] } = {},
): WeakPasswordReason | null {
  const lower = pw.toLowerCase();
  if (COMMON.has(lower) || COMMON_BASES.has(base(pw))) return 'common';
  const distinct = new Set(lower).size;
  if (distinct <= 3 || isRepeatedPattern(lower) || isSequence(lower)) return 'pattern';
  const words = [
    context.email?.split('@')[0],
    ...(context.names ?? []).flatMap((n) => (n ? [...n.split(/\s+/), n] : [])),
  ]
    .map((w) => (w ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter((w) => w.length >= 4);
  const stripped = lower.replace(/[^a-z0-9]/g, '');
  for (const w of words) {
    // The personal word makes up more than half of the password.
    if (stripped.includes(w) && w.length * 2 > stripped.length) return 'personal';
  }
  return null;
}
