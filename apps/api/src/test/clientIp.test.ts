// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { parseEnvironment } from '@/config/environment';
import { resolveClientIp, type TrustedProxyHeader } from '@adatechnology/module-http';

const SOCKET = '100.64.0.9';
const resolve = (headers: Record<string, string>, trustedHeader: TrustedProxyHeader): string =>
  resolveClientIp({ headers: new Headers(headers), socketAddress: SOCKET, trustedHeader });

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

  test('production refuses to boot without a trusted proxy header; staging, development and test are unaffected', () => {
    const production = {
      NODE_ENV: 'production', APP_ENV: 'production', DATABASE_URL: 'postgres://u:p@localhost:5442/x', JWT_SECRET: 'x'.repeat(32), PUBLIC_BASE_URL: 'http://a.test',
      PANEL_ORIGIN: 'http://a.test', SITE_ORIGIN: 'http://a.test', WHATSAPP_MODE: 'meta', DEFAULT_TENANT_SLUG: 's',
      META_APP_SECRET: 'secret', META_VERIFY_TOKEN: 'verify', META_ACCESS_TOKEN: 'token', META_PHONE_NUMBER_ID: '1', GUEST_IDENTITY_PEPPER: 'p'.repeat(32), SECRET_ENVELOPE_KEY: Buffer.alloc(32, 1).toString('base64'),
      BUCKET_NAME: 'bucket', BUCKET_ENDPOINT: 'https://storage.example.com', BUCKET_REGION: 'auto', BUCKET_ACCESS_KEY_ID: 'id', BUCKET_SECRET_ACCESS_KEY: 'secret',
    };
    expect(() => parseEnvironment(production)).toThrow(/TRUSTED_PROXY_HEADER/);
    expect(() => parseEnvironment({ ...production, APP_ENV: undefined })).toThrow(/TRUSTED_PROXY_HEADER/);
    expect(parseEnvironment({ ...production, TRUSTED_PROXY_HEADER: 'x-forwarded-for' }).TRUSTED_PROXY_HEADER).toBe('x-forwarded-for');
    expect(parseEnvironment({ ...production, APP_ENV: 'staging' }).TRUSTED_PROXY_HEADER).toBe('none');
    expect(parseEnvironment({ ...production, NODE_ENV: 'development', APP_ENV: undefined }).TRUSTED_PROXY_HEADER).toBe('none');
  });
});

describe('client IP hardening', () => {
  test('a value that is not an address never becomes a key', () => {
    expect(resolve({ 'x-real-ip': 'drop table; --' }, 'x-real-ip')).toBe(SOCKET);
    expect(resolve({ 'x-forwarded-for': '1.1.1.1, <script>' }, 'x-forwarded-for')).toBe(SOCKET);
    expect(resolve({ 'x-real-ip': 'a'.repeat(5000) }, 'x-real-ip')).toBe(SOCKET);
  });

  test('x-forwarded-for with a forged chain still keys on the hop the edge appended', () => {
    expect(resolve({ 'x-forwarded-for': '10.0.0.1, 10.0.0.2, 10.0.0.3, 203.0.113.9' }, 'x-forwarded-for')).toBe('203.0.113.9');
  });

  test('IPv4-mapped IPv6 keys like the IPv4 address', () => {
    expect(resolve({ 'x-real-ip': '::ffff:203.0.113.7' }, 'x-real-ip')).toBe('203.0.113.7');
  });

  test('IPv6 clients share one key per /64, so rotating the host part buys nothing', () => {
    const first = resolve({ 'x-real-ip': '2001:db8:abcd:12::1' }, 'x-real-ip');
    const second = resolve({ 'x-real-ip': '2001:0db8:abcd:0012:ffff:ffff:ffff:ffff' }, 'x-real-ip');
    expect(first).toBe(second);
    expect(first).toBe('2001:0db8:abcd:0012::/64');
    expect(resolve({ 'x-real-ip': '2001:db8:abcd:13::1' }, 'x-real-ip')).not.toBe(first);
  });
});
