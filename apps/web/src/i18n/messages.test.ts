import { NOTIFICATION_TYPES } from '@app/contracts';
import { describe, expect, it } from 'vitest';
import { DIRECTION, LOCALES, catalogueKeys, formatDubaiTime, isLocale } from './messages';

const HAS_KEY = (k: string) => (catalogueKeys('en') as readonly string[]).includes(k);

describe('i18n catalogue', () => {
  it('has identical keys for every locale', () => {
    const [first, ...rest] = LOCALES.map((l) => catalogueKeys(l));
    for (const keys of rest) expect(keys).toEqual(first);
  });

  it('has a screen text for every notification type', () => {
    expect(NOTIFICATION_TYPES.filter((type) => !HAS_KEY(`notif.type.${type}`))).toEqual([]);
  });

  it('uses RTL for Arabic only', () => {
    expect(DIRECTION.ar).toBe('rtl');
    expect(DIRECTION.en).toBe('ltr');
  });

  it('rejects unknown locales', () => {
    expect(isLocale('en')).toBe(true);
    expect(isLocale('fr')).toBe(false);
  });

  it('formats UTC instants in Asia/Dubai (UTC+4)', () => {
    expect(formatDubaiTime('2026-01-01T20:30:00Z', 'en')).toMatch(/00:30|12:30/);
  });
});
