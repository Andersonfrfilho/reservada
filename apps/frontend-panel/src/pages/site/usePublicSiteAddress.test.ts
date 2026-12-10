// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { joinSiteAddress } from './usePublicSiteAddress';

describe('joinSiteAddress', () => {
  test('points at the site host, not the panel', () => {
    expect(joinSiteAddress({ baseUrl: 'https://example.test', origin: 'https://example.test', basePath: '/', isLoaded: true }, '/?preview=1')).toBe('https://example.test/?preview=1');
  });

  test('keeps the site base path', () => {
    expect(joinSiteAddress({ baseUrl: 'https://example.test', origin: 'https://example.test', basePath: '/reservas', isLoaded: true }, '/aviso-preview.html')).toBe('https://example.test/reservas/aviso-preview.html');
  });
});
