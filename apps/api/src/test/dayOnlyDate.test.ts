// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { completeDayOnlyDeparture } from '@/shared/time/dayOnlyDate';

describe('departure typed as just the day', () => {
  test('takes the arrival month, or the next one when the day is not after the arrival', () => {
    expect(completeDayOnlyDeparture({ text: '27', checkIn: '2026-12-25' })).toBe('27/12/2026');
    expect(completeDayOnlyDeparture({ text: 'dia 27', checkIn: '2026-12-25' })).toBe('27/12/2026');
    expect(completeDayOnlyDeparture({ text: '3', checkIn: '2026-12-28' })).toBe('03/01/2027');
    expect(completeDayOnlyDeparture({ text: '5', checkIn: '25/11/2026' })).toBe('05/12/2026');
  });
  test('leaves anything else alone', () => {
    expect(completeDayOnlyDeparture({ text: '27/12', checkIn: '2026-12-25' })).toBeUndefined();
    expect(completeDayOnlyDeparture({ text: '31', checkIn: '2026-11-30' })).toBeUndefined();
    expect(completeDayOnlyDeparture({ text: '27', checkIn: 'x' })).toBeUndefined();
    expect(completeDayOnlyDeparture({ text: '0', checkIn: '2026-12-25' })).toBeUndefined();
  });
});
