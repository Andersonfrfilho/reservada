// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { describeCompactBusinessHours, describeScheduleStatus } from '@/modules/bot/shared/businessHoursSummary';

const TIMEZONE = 'America/Sao_Paulo';
const weekdayEntries = [1, 2, 3, 4, 5].flatMap((weekday) => [{ weekday, opensAt: '08:00', closesAt: '12:00' }, { weekday, opensAt: '14:00', closesAt: '18:00' }]);
const entries = [...weekdayEntries, { weekday: 6, opensAt: '08:00', closesAt: '18:00' }];
const base = { timezone: TIMEZONE, entries, exceptions: [] as never[] };

describe('business hours summary', () => {
  test('groups weekdays, shows breaks and the closed day', () => {
    expect(describeCompactBusinessHours({ ...base, now: new Date('2026-12-07T13:00:00Z') })).toBe('Seg a sex: 8h–12h e 14h–18h · Sáb: 8h–18h · Dom: fechado');
  });

  test('lists the next special date', () => {
    const exceptions = [{ date: '2026-12-25', kind: 'closed' as const, label: 'Natal', intervals: [] }];
    expect(describeCompactBusinessHours({ ...base, exceptions, now: new Date('2026-12-15T13:00:00Z') })).toContain('· 25/12 (Natal): fechado');
  });

  test('open now, in the lunch break, and after Saturday', () => {
    expect(describeScheduleStatus({ ...base, now: new Date('2026-12-07T13:00:00Z') })).toBe('Estamos atendendo agora 🟢');
    expect(describeScheduleStatus({ ...base, now: new Date('2026-12-07T16:00:00Z') })).toBe('Agora estamos fora do horário; a equipe volta hoje às 14h 🌙');
    expect(describeScheduleStatus({ ...base, now: new Date('2026-12-06T13:00:00Z') })).toBe('Agora estamos fora do horário; a equipe volta amanhã às 8h 🌙');
    expect(describeScheduleStatus({ ...base, now: new Date('2026-12-05T22:00:00Z') })).toBe('Agora estamos fora do horário; a equipe volta segunda às 8h 🌙');
  });

  test('no hours configured says nothing about the status', () => {
    expect(describeScheduleStatus({ ...base, entries: [], now: new Date() })).toBe('');
  });
});
