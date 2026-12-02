// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { isYearOnlyAnswer, splitDateRange } from '@/shared/time/dateRangeText';

describe('two dates in one answer', () => {
  test.each([
    ['23/12\n26/12', '23/12', '26/12'],
    ['23/12/2026\n26/12/2026', '23/12/2026', '26/12/2026'],
    ['23/12 - 26/12', '23/12', '26/12'], ['23/12-26/12', '23/12', '26/12'], ['23/12 – 26/12', '23/12', '26/12'],
    ['de 23/12 a 26/12', '23/12', '26/12'], ['do dia 23/12 ao dia 26/12', '23/12', '26/12'], ['23/12 até 26/12', '23/12', '26/12'], ['23/12 e 26/12', '23/12', '26/12'],
    ['23 a 26/12', '23/12', '26/12'], ['23-26/12', '23/12', '26/12'], ['dia 23 a 26 de dezembro', '23/12', '26/12'],
    ['23 de dezembro a 26 de dezembro', '23/12', '26/12'], ['23 de dezembro de 2026 a 26 de dezembro de 2026', '23/12/2026', '26/12/2026'],
    ['23/12/2026 a 26/12', '23/12/2026', '26/12/2026'], ['23/12 a 26/12/2026', '23/12/2026', '26/12/2026'],
    ['30/12/2026 a 02/01', '30/12/2026', '02/01/2027'], ['30/12 a 02/01/2027', '30/12/2026', '02/01/2027'],
  ])('pt: %j', (text, checkIn, checkOut) => {
    expect(splitDateRange(text)).toEqual({ checkIn, checkOut });
  });

  test.each([
    ['23/12 to 26/12', '23/12', '26/12'], ['from 23/12 to 26/12', '23/12', '26/12'], ['23/12 until 26/12/2026', '23/12/2026', '26/12/2026'],
    ['December 23 to December 26', '23/12', '26/12'], ['Dec 23 - Dec 26', '23/12', '26/12'], ['23rd to 26th Dec', '23/12', '26/12'], ['23/12 and 26/12', '23/12', '26/12'],
  ])('en: %j', (text, checkIn, checkOut) => {
    expect(splitDateRange(text)).toEqual({ checkIn, checkOut });
  });

  test.each([
    ['del 23/12 al 26/12', '23/12', '26/12'], ['23/12 hasta 26/12', '23/12', '26/12'], ['del 23 al 26 de diciembre', '23/12', '26/12'],
    ['23 de diciembre al 26 de diciembre', '23/12', '26/12'], ['23/12 y 26/12', '23/12', '26/12'],
  ])('es: %j', (text, checkIn, checkOut) => {
    expect(splitDateRange(text)).toEqual({ checkIn, checkOut });
  });

  test.each([
    ['12月23日到12月26日', '23/12', '26/12'], ['2026年12月23日至2026年12月26日', '23/12/2026', '26/12/2026'], ['23/12到26/12', '23/12', '26/12'], ['12月23日\n12月26日', '23/12', '26/12'],
  ])('zh: %j', (text, checkIn, checkOut) => {
    expect(splitDateRange(text)).toEqual({ checkIn, checkOut });
  });

  test.each(['23/12', '23/12/2026', '23-12-2026', '23-12', '23 de dezembro', '23/12 26/12 28/12', 'quero reservar de 23/12 a 26/12 para duas pessoas', '32/12 a 33/12', '23 a 26', 'hoje', ''])(
    'not a range: %j', (text) => { expect(splitDateRange(text)).toBeUndefined(); },
  );
});

describe('a year answered alone', () => {
  test.each(['2026', 'De 2026', 'de 2026', 'em 2026', 'in 2026', 'del 2026', '2026年'])('%j is a year', (text) => { expect(isYearOnlyAnswer(text)).toBe(true); });
  test.each(['23/12', '12', '23/12/2026', 'dezembro de 2026', '2026 pessoas?'])('%j is not', (text) => { expect(isYearOnlyAnswer(text)).toBe(false); });
});
