// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterEach, beforeEach, describe, expect, test } from 'bun:test';

import { ATTRIBUTION_STORAGE_KEY, captureAttribution, parseAttributionParams, readCapturedAttribution } from './attribution';

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  Object.assign(globalThis, {
    window: { sessionStorage: { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) } },
  });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'window');
});

describe('attribution capture', () => {
  test('keeps only the known ad identifiers and the landing path', () => {
    const parsed = parseAttributionParams({ search: '?utm_source=google&utm_campaign=verao&gclid=Cj0K&email=a@b.c&token=segredo', pathname: '/pacotes' });
    expect(parsed).toEqual({ utm_source: 'google', utm_campaign: 'verao', gclid: 'Cj0K', landingPath: '/pacotes' });
  });

  test('a visit without tracked parameters captures nothing', () => {
    expect(parseAttributionParams({ search: '?foo=bar', pathname: '/' })).toBeUndefined();
    captureAttribution({ search: '', pathname: '/' });
    expect(store.size).toBe(0);
  });

  test('values are trimmed, stripped of control characters and capped at 200 characters', () => {
    const parsed = parseAttributionParams({ search: `?utm_term=${encodeURIComponent(` a\u0007b${'x'.repeat(300)}`)}`, pathname: '/' });
    expect(parsed?.utm_term?.length).toBe(200);
    expect(parsed?.utm_term?.startsWith('ab')).toBe(true);
  });

  test('the first touch of the session wins', () => {
    captureAttribution({ search: '?utm_source=meta&fbclid=AAA', pathname: '/' });
    captureAttribution({ search: '?utm_source=google', pathname: '/outra' });
    expect(readCapturedAttribution()).toEqual({ utm_source: 'meta', fbclid: 'AAA', landingPath: '/' });
    expect(store.has(ATTRIBUTION_STORAGE_KEY)).toBe(true);
  });
});
