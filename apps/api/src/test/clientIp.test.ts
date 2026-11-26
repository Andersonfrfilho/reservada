// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { parseEnvironment } from '@/config/environment';
import { resolveClientIp, type TrustedProxyHeader } from '@/infra/http/clientIp';

const SOCKET = '100.64.0.9';
const resolve = (headers: Record<string, string>, trustedHeader: TrustedProxyHeader): string =>
  resolveClientIp({ request: new Request('http://x/', { headers }), socketAddress: SOCKET, trustedHeader });

describe('client IP behind the edge', () => {
  test('none (default): forged headers never change the key', () => {
    expect(resolve({ 'x-real-ip': '1.1.1.1', 'x-forwarded-for': '2.2.2.2' }, 'none')).toBe(SOCKET);
  });

  test('x-real-ip: a forged x-forwarded-for does not change the key', () => {
    expect(resolve({ 'x-real-ip': '203.0.113.7' }, 'x-real-ip')).toBe('203.0.113.7');
    expect(resolve({ 'x-real-ip': '203.0.113.7', 'x-forwarded-for': '6.6.6.6' }, 'x-real-ip')).toBe('203.0.113.7');
  });

  test('x-forwarded-for: the last hop wins, a forged first hop does not', () => {
    expect(resolve({ 'x-forwarded-for': '6.6.6.6, 203.0.113.7' }, 'x-forwarded-for')).toBe('203.0.113.7');
    expect(resolve({ 'x-forwarded-for': '9.9.9.9, 6.6.6.6, 203.0.113.7', 'x-real-ip': '1.1.1.1' }, 'x-forwarded-for')).toBe('203.0.113.7');
  });

  test('a missing trusted header falls back to the socket', () => {
    expect(resolve({ 'x-forwarded-for': '6.6.6.6' }, 'x-real-ip')).toBe(SOCKET);
  });

  test('the schema defaults to none and refuses unknown values', () => {
    const base = {
      NODE_ENV: 'test', DATABASE_URL: 'postgres://u:p@localhost:5442/x', JWT_SECRET: 'x'.repeat(32), PUBLIC_BASE_URL: 'http://a.test',
      PANEL_ORIGIN: 'http://a.test', SITE_ORIGIN: 'http://a.test', WHATSAPP_MODE: 'simulator', DEFAULT_TENANT_SLUG: 's',
    };
    expect(parseEnvironment(base).TRUSTED_PROXY_HEADER).toBe('none');
    expect(() => parseEnvironment({ ...base, TRUSTED_PROXY_HEADER: 'forwarded' })).toThrow();
  });
});
