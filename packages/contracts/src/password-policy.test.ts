import { describe, expect, it } from 'vitest';
import { password } from './common';
import { weakPasswordReason } from './password-policy';

describe('SEC-13 weak password check (offline)', () => {
  it.each([
    ['Password1234', 'common'],
    ['P@ssw0rd2026!', 'common'],
    ['qwertyuiop12', 'common'],
    ['Welcome@2026', 'common'],
    ['aaaaaaaaaaaa', 'pattern'],
    ['abcabcabcabc', 'pattern'],
    ['121212121212', 'pattern'],
    ['abcdefghijklm', 'pattern'],
    ['0987654321098', 'pattern'],
  ])('refuses %s (%s)', (pw, reason) => {
    expect(weakPasswordReason(pw)).toBe(reason);
    expect(password.safeParse(pw).success).toBe(false);
  });

  it('refuses a password made mostly of the email name or company name', () => {
    expect(weakPasswordReason('ahmed.buyer2026', { email: 'ahmed.buyer@example.test' })).toBe(
      'personal',
    );
    expect(weakPasswordReason('GulfSteelTrading1', { names: ['Gulf Steel Trading'] })).toBe(
      'personal',
    );
    expect(weakPasswordReason('gulfsteel2026', { names: ['GulfSteel'] })).toBe('personal');
  });

  it('accepts long, unrelated passphrases', () => {
    for (const pw of ['correct-lamp-river-7', 'Desert falcon at dawn 42', 'k8#Lm2!pQz9vR'])
      expect(weakPasswordReason(pw, { email: 'owner@example.test' })).toBeNull();
    expect(password.safeParse('Desert falcon at dawn 42').success).toBe(true);
  });

  it('still reports length first', () => {
    const r = password.safeParse('short');
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message)).toEqual(['min']);
  });
});
