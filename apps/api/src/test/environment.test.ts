// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { isSimulatorAvailable, parseEnvironment } from '@/config/environment';

const BASE = {
  DATABASE_URL: 'postgres://user:password@localhost:5442/reservada_test',
  JWT_SECRET: 'x'.repeat(32),
  GUEST_IDENTITY_PEPPER: 'p'.repeat(32),
  SECRET_ENVELOPE_KEY: Buffer.alloc(32, 7).toString('base64'),
  PUBLIC_BASE_URL: 'https://reservada.example.com',
  PANEL_ORIGIN: 'https://reservada.example.com',
  TRUSTED_PROXY_HEADER: 'x-real-ip',
  SITE_ORIGIN: 'https://reservada.example.com',
  WHATSAPP_MODE: 'meta',
  META_APP_SECRET: 'secret',
  META_VERIFY_TOKEN: 'verify',
  META_ACCESS_TOKEN: 'token',
  META_PHONE_NUMBER_ID: '123',
  DEFAULT_TENANT_SLUG: 'exemplo',
  BUCKET_NAME: 'reservada-test',
  BUCKET_ENDPOINT: 'https://storage.example.com',
  BUCKET_REGION: 'auto',
  BUCKET_ACCESS_KEY_ID: 'access-key-id',
  BUCKET_SECRET_ACCESS_KEY: 'secret-access-key',
};

describe('L2 APP_ENV against NODE_ENV', () => {
  test('a production runtime accepts APP_ENV absent, "staging" or "production"', () => {
    expect(parseEnvironment({ ...BASE, NODE_ENV: 'production' }).NODE_ENV).toBe('production');
    expect(parseEnvironment({ ...BASE, NODE_ENV: 'production', APP_ENV: 'production' }).APP_ENV).toBe('production');
    expect(parseEnvironment({ ...BASE, NODE_ENV: 'production', APP_ENV: 'staging' }).APP_ENV).toBe('staging');
  });

  test('a production runtime refuses APP_ENV=development or test', () => {
    expect(() => parseEnvironment({ ...BASE, NODE_ENV: 'production', APP_ENV: 'development' })).toThrow('APP_ENV');
    expect(() => parseEnvironment({ ...BASE, NODE_ENV: 'production', APP_ENV: 'test' })).toThrow('APP_ENV');
  });

  test('production refuses the simulator; staging on the production image allows it', () => {
    expect(() => parseEnvironment({ ...BASE, NODE_ENV: 'production', WHATSAPP_MODE: 'simulator' })).toThrow('WHATSAPP_MODE');
    expect(parseEnvironment({ ...BASE, NODE_ENV: 'production', APP_ENV: 'staging', WHATSAPP_MODE: 'simulator' }).WHATSAPP_MODE).toBe('simulator');
  });

  test('the test simulator beside the real channel: on outside production, switchable, never in production', () => {
    const staging = { ...BASE, NODE_ENV: 'production', APP_ENV: 'staging' };
    expect(isSimulatorAvailable(parseEnvironment(staging))).toBe(true);
    expect(isSimulatorAvailable(parseEnvironment({ ...staging, SIMULATOR_ENABLED: 'false' }))).toBe(false);
    expect(isSimulatorAvailable(parseEnvironment({ ...BASE, NODE_ENV: 'production', SIMULATOR_ENABLED: 'true' }))).toBe(false);
    expect(isSimulatorAvailable(parseEnvironment({ ...BASE, NODE_ENV: 'production', APP_ENV: 'production', SIMULATOR_ENABLED: 'true' }))).toBe(false);
    expect(() => parseEnvironment({ ...staging, SIMULATOR_ENABLED: 'maybe' })).toThrow('SIMULATOR_ENABLED');
  });

  test('outside production APP_ENV=staging is fine', () => {
    expect(parseEnvironment({ ...BASE, NODE_ENV: 'development', APP_ENV: 'staging' }).APP_ENV).toBe('staging');
  });
});

describe('SITE_BASE_PATH', () => {
  test('defaults to the root and accepts a single clean prefix', () => {
    expect(parseEnvironment({ ...BASE, NODE_ENV: 'development' }).SITE_BASE_PATH).toBe('/');
    expect(parseEnvironment({ ...BASE, NODE_ENV: 'development', SITE_BASE_PATH: '/reservas' }).SITE_BASE_PATH).toBe('/reservas');
  });

  test('refuses a missing leading slash, a trailing slash and ..', () => {
    for (const invalid of ['reservas', '/reservas/', '/a/../b', '']) {
      expect(() => parseEnvironment({ ...BASE, NODE_ENV: 'development', SITE_BASE_PATH: invalid })).toThrow('SITE_BASE_PATH');
    }
  });
});

describe('SECRET_ENVELOPE_KEY', () => {
  test('is required outside test and must decode to 32 bytes', () => {
    const { SECRET_ENVELOPE_KEY: _removed, ...withoutKey } = BASE;
    expect(() => parseEnvironment({ ...withoutKey, NODE_ENV: 'production' })).toThrow('SECRET_ENVELOPE_KEY');
    expect(() => parseEnvironment({ ...BASE, NODE_ENV: 'production', SECRET_ENVELOPE_KEY: 'curta' })).toThrow('SECRET_ENVELOPE_KEY');
    expect(parseEnvironment({ ...withoutKey, NODE_ENV: 'test' }).NODE_ENV).toBe('test');
  });
});

describe('EXCHANGE_RATES_PROVIDER', () => {
  test('defaults to the Banco Central provider and accepts none', () => {
    expect(parseEnvironment({ ...BASE, NODE_ENV: 'test' }).EXCHANGE_RATES_PROVIDER).toBe('bcb');
    expect(parseEnvironment({ ...BASE, NODE_ENV: 'test', EXCHANGE_RATES_PROVIDER: 'none' }).EXCHANGE_RATES_PROVIDER).toBe('none');
  });

  test('the fake provider is refused in production, allowed in staging', () => {
    expect(() => parseEnvironment({ ...BASE, NODE_ENV: 'production', APP_ENV: 'production', EXCHANGE_RATES_PROVIDER: 'fake' })).toThrow();
    expect(() => parseEnvironment({ ...BASE, NODE_ENV: 'production', EXCHANGE_RATES_PROVIDER: 'fake' })).toThrow();
    expect(parseEnvironment({ ...BASE, NODE_ENV: 'production', APP_ENV: 'staging', EXCHANGE_RATES_PROVIDER: 'fake' }).EXCHANGE_RATES_PROVIDER).toBe('fake');
  });

  test('an unknown provider is refused', () => {
    expect(() => parseEnvironment({ ...BASE, NODE_ENV: 'test', EXCHANGE_RATES_PROVIDER: 'x' })).toThrow();
  });
});
