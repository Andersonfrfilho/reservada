// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { toInternalPath } from './internalLink';

const ORIGIN = 'https://exemplo.test';

describe('toInternalPath', () => {
  test('relative and same-origin links become routes', () => {
    expect(toInternalPath({ url: '/#disponibilidade', origin: ORIGIN, basename: '/' })).toBe('/#disponibilidade');
    expect(toInternalPath({ url: `${ORIGIN}/cardapio?x=1`, origin: ORIGIN, basename: '/' })).toBe('/cardapio?x=1');
  });
  test('the old /reservas prefix and the router base are removed', () => {
    expect(toInternalPath({ url: `${ORIGIN}/reservas/#disponibilidade`, origin: ORIGIN, basename: '/' })).toBe('/#disponibilidade');
    expect(toInternalPath({ url: '/site/produtos', origin: ORIGIN, basename: '/site' })).toBe('/produtos');
  });
  test('other sites and broken urls stay normal links', () => {
    expect(toInternalPath({ url: 'https://outro.test/', origin: ORIGIN, basename: '/' })).toBeUndefined();
    expect(toInternalPath({ url: 'http://[', origin: ORIGIN, basename: '/' })).toBeUndefined();
  });
});
