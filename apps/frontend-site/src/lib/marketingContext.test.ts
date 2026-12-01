// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';

import { publicApi } from '../api/publicApi';

import { ATTRIBUTION_STORAGE_KEY } from './attribution';
import { beginConversion } from './marketingContext';

const local = new Map<string, string>();
const session = new Map<string, string>();
const storageOf = (store: Map<string, string>) => ({ getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) });

beforeEach(() => {
  local.clear();
  session.clear();
  Object.assign(globalThis, { window: { localStorage: storageOf(local), sessionStorage: storageOf(session) }, document: { cookie: '' } });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, 'window');
  Reflect.deleteProperty(globalThis, 'document');
});

describe('beginConversion', () => {
  test('a malformed cookie does not throw', async () => {
    local.set('reservada:cookie-consent', 'accepted');
    Object.assign(globalThis, { document: { cookie: '_fbp=%E0%A4%A; _fbc=fb.1.2.abc' } });
    const result = await beginConversion();
    expect(result.body.metaBrowserId).toBeUndefined();
    expect(result.body.metaClickId).toBe('fb.1.2.abc');
    expect(result.body.adsConsent).toBe(true);
  });

  test('a hanging code lookup does not hold the conversion past the timeout', async () => {
    session.set(ATTRIBUTION_STORAGE_KEY, JSON.stringify({ utm_source: 'google', landingPath: '/' }));
    const original = publicApi.createAttribution;
    publicApi.createAttribution = mock(() => new Promise<{ code: string }>(() => undefined));
    const startedAt = Date.now();
    const result = await beginConversion();
    publicApi.createAttribution = original;
    expect(Date.now() - startedAt).toBeLessThan(2500);
    expect(result.body).toEqual({ marketingEventId: result.eventId });
  });
});
