// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterEach, describe, expect, test } from 'bun:test';

import { captureGoogleReturn, clearGoogleReturn, peekGoogleReturn } from './googleReturn';

type FakeWindow = { location: { href: string }; history: { state: unknown; replaceState: (state: unknown, title: string, url: string) => void } };

function fakeAddress(href: string): string[] {
  const replaced: string[] = [];
  (globalThis as unknown as { window: FakeWindow }).window = { location: { href }, history: { state: { key: 1 }, replaceState: (_state, _title, url) => { replaced.push(url); } } };
  return replaced;
}

afterEach(() => { clearGoogleReturn(); delete (globalThis as { window?: unknown }).window; });

describe('captureGoogleReturn', () => {
  test('reads ok, drops the parameter and keeps the rest of the address', () => {
    const replaced = fakeAddress('https://site.test/conta?google=ok&aba=historias#x');
    captureGoogleReturn();
    expect(peekGoogleReturn()).toBe('ok');
    expect(replaced).toEqual(['/conta?aba=historias#x']);
  });
  test('anything else is an error', () => {
    fakeAddress('https://site.test/conta?google=erro');
    captureGoogleReturn();
    expect(peekGoogleReturn()).toBe('error');
  });
  test('no parameter changes nothing', () => {
    const replaced = fakeAddress('https://site.test/conta');
    captureGoogleReturn();
    expect(peekGoogleReturn()).toBeUndefined();
    expect(replaced).toEqual([]);
  });
});
