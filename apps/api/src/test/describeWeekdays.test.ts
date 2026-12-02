// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { describeWeekdays } from '@/shared/booking/packageBookingRules';

describe('describeWeekdays', () => {
  test('lists days in calendar order starting Monday, with "e" before the last', () => {
    expect(describeWeekdays([0, 5, 6])).toBe('sex, sáb e dom');
    expect(describeWeekdays([6, 0, 2])).toBe('ter, sáb e dom');
  });

  test('a run reads "a", two days read "x e y", all days or none read "todos os dias"', () => {
    expect(describeWeekdays([1, 2, 3, 4])).toBe('segunda a quinta');
    expect(describeWeekdays([5, 6])).toBe('sexta e sábado');
    expect(describeWeekdays([0, 5])).toBe('sexta e domingo');
    expect(describeWeekdays([])).toBe('todos os dias');
  });
});
