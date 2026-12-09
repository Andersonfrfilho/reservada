// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { describeMarkupExample, formatBasisPointsAsPercent, grossUpCents, highestCommission, parsePercentToBasisPoints } from './channelPricingMath';

describe('grossUpCents', () => {
  test('0% keeps the price; 18% on R$ 1.050,00 is R$ 1.280,49', () => {
    expect(grossUpCents({ priceCents: 105_000, basisPoints: 0 })).toBe(105_000);
    expect(grossUpCents({ priceCents: 105_000, basisPoints: 1800 })).toBe(128_049);
  });
});

describe('parsePercentToBasisPoints', () => {
  test('accepts whole and decimal percentages with comma or dot', () => {
    expect(parsePercentToBasisPoints('18')).toBe(1800);
    expect(parsePercentToBasisPoints('18,5')).toBe(1850);
    expect(parsePercentToBasisPoints('18.25')).toBe(1825);
    expect(parsePercentToBasisPoints(' 0 ')).toBe(0);
  });

  test('rejects empty, negative, text and too many decimals', () => {
    for (const text of ['', '-1', 'abc', '1,234', '100', '18%']) expect(parsePercentToBasisPoints(text)).toBeUndefined();
  });
});

describe('formatBasisPointsAsPercent', () => {
  test('whole, fractional and empty', () => {
    expect(formatBasisPointsAsPercent(1800)).toBe('18');
    expect(formatBasisPointsAsPercent(1850)).toBe('18,5');
    expect(formatBasisPointsAsPercent(1825)).toBe('18,25');
    expect(formatBasisPointsAsPercent(null)).toBe('');
  });
});

describe('describeMarkupExample', () => {
  test('18% example matches the copy shown in the panel', () => {
    expect(describeMarkupExample(1800).replace(/ /g, ' ')).toBe('Diária no site R$ 1.050,00 → nos portais R$ 1.280,49; depois de 18% de comissão o estabelecimento recebe R$ 1.050,00.');
  });
});

describe('highestCommission', () => {
  test('the largest filled value, ignoring empty ones', () => {
    expect(highestCommission([{ percentBasisPoints: 1600 }, { percentBasisPoints: null }, { percentBasisPoints: 1800 }])).toBe(1800);
    expect(highestCommission([{ percentBasisPoints: null }])).toBeNull();
  });
});
