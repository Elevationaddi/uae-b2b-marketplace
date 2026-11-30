import { describe, expect, it } from 'vitest';
import { clientIpFrom } from './client-ip';

describe('SEC-05 client IP header', () => {
  it('uses Express trust-proxy value when no header is configured', () => {
    expect(clientIpFrom({ 'x-real-ip': '198.51.100.7' }, undefined, '10.0.0.1')).toBe('10.0.0.1');
  });
  it('takes the first valid IP of the configured header', () => {
    expect(clientIpFrom({ 'x-real-ip': '198.51.100.7' }, 'x-real-ip', '10.0.0.1')).toBe(
      '198.51.100.7',
    );
    expect(
      clientIpFrom(
        { 'x-vercel-forwarded-for': '2001:db8::1, 10.0.0.2' },
        'X-Vercel-Forwarded-For',
        '10.0.0.1',
      ),
    ).toBe('2001:db8::1');
  });
  it('falls back when the header is missing or malformed', () => {
    expect(clientIpFrom({}, 'x-real-ip', '10.0.0.1')).toBe('10.0.0.1');
    expect(clientIpFrom({ 'x-real-ip': 'not-an-ip' }, 'x-real-ip', '10.0.0.1')).toBe('10.0.0.1');
    expect(clientIpFrom({ 'x-real-ip': "1.2.3.4'; DROP" }, 'x-real-ip', '10.0.0.1')).toBe(
      '10.0.0.1',
    );
  });
});
