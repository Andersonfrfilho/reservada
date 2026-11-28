// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { PublicBusinessHours } from '../api/types';
import { listTimePeriods } from './tableHours';

const HOURS: PublicBusinessHours = { weekly: [{ weekday: 1, intervals: [{ opensAt: '11:00', closesAt: '15:00' }] }], days: [] };
const MONDAY = new Date(2026, 11, 7, 8, 0);
const configured = [{ label: 'Almoço', times: ['11:00', '12:00', '15:00'] }, { label: 'Jantar', times: ['19:00'], weekdays: [5] }];

describe('table time periods', () => {
  test('keeps the configured times even after closing, on the weekday', () => {
    expect(listTimePeriods({ hours: HOURS, date: MONDAY, now: new Date(2026, 11, 1), configured })).toEqual([{ label: 'Almoço', times: ['11:00', '12:00', '15:00'] }]);
  });

  test('a closed day has no periods', () => {
    expect(listTimePeriods({ hours: HOURS, date: new Date(2026, 11, 8), now: new Date(2026, 11, 1), configured })).toEqual([]);
  });

  test('drops times already past today', () => {
    expect(listTimePeriods({ hours: HOURS, date: MONDAY, now: new Date(2026, 11, 7, 11, 30), configured })).toEqual([{ label: 'Almoço', times: ['12:00', '15:00'] }]);
  });

  test('without configured periods it offers every half hour in one unnamed period', () => {
    const [period] = listTimePeriods({ hours: HOURS, date: MONDAY, now: new Date(2026, 11, 1), configured: undefined });
    expect(period?.label).toBe('');
    expect(period?.times).toEqual(['11:00', '11:30', '12:00', '12:30', '13:00', '13:30', '14:00', '14:30']);
  });
});
