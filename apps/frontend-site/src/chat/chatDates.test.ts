// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { datesMessageOf } from './chatDates';

describe('the dates the calendar sends to the robot', () => {
  test('a range goes as "dd/mm/yyyy a dd/mm/yyyy" and one day alone as the day', () => {
    expect(datesMessageOf({ checkIn: new Date(2026, 11, 18), checkOut: new Date(2026, 11, 20) })).toBe('18/12/2026 a 20/12/2026');
    expect(datesMessageOf({ checkIn: new Date(2026, 0, 5), checkOut: undefined })).toBe('05/01/2026');
  });
});
