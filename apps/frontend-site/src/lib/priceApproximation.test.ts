// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { buildPriceApproximation } from './priceApproximation';

const snapshot = { base: 'BRL', rates: { USD: { rate: 5.32, date: '2026-11-28', source: 'bcb-ptax' }, EUR: { rate: 6.2, date: '2026-11-28', source: 'frankfurter' }, CNY: { rate: 0.75, date: '2026-11-28', source: 'fake' } } };

describe('buildPriceApproximation', () => {
  test('English shows dollars with the rate used', () => {
    const result = buildPriceApproximation({ cents: 210000, locale: 'en', snapshot });
    expect(result?.text).toBe('≈ $395');
    expect(result?.tooltip).toMatchObject({ oneUnit: '$1', rate: 'R$5.32', date: 'Nov 28, 2026', sourceKey: 'common.price.sources.bcbPtax' });
  });

  test('Spanish shows euros and Chinese yuan', () => {
    expect(buildPriceApproximation({ cents: 210000, locale: 'es', snapshot })?.text).toContain('€');
    expect(buildPriceApproximation({ cents: 210000, locale: 'zh-CN', snapshot })?.text).toContain('¥');
  });

  test('Portuguese, a missing rate or a foreign base show nothing', () => {
    expect(buildPriceApproximation({ cents: 210000, locale: 'pt-BR', snapshot })).toBeUndefined();
    expect(buildPriceApproximation({ cents: 210000, locale: 'en', snapshot: undefined })).toBeUndefined();
    expect(buildPriceApproximation({ cents: 210000, locale: 'en', snapshot: { base: 'BRL', rates: {} } })).toBeUndefined();
    expect(buildPriceApproximation({ cents: 210000, locale: 'en', snapshot: { ...snapshot, base: 'USD' } })).toBeUndefined();
  });

  test('a price that rounds to zero shows nothing', () => {
    expect(buildPriceApproximation({ cents: 100, locale: 'en', snapshot })).toBeUndefined();
  });
});
