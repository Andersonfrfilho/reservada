// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { formatBrazilianDate, isoToBrazilian, listPeriodQuickPicks, maskDateInput, parseBrazilianDate } from '../../../frontend-panel/src/ui/dateRange/periodHelpers';

describe('panel period filter helpers', () => {
  test('the mask shapes digits as dd/mm/aaaa while typing and drops everything else', () => {
    expect(maskDateInput('1')).toBe('1');
    expect(maskDateInput('123')).toBe('12/3');
    expect(maskDateInput('12/')).toBe('12');
    expect(maskDateInput('1203')).toBe('12/03');
    expect(maskDateInput('120320')).toBe('12/03/20');
    expect(maskDateInput('12a03b2026999')).toBe('12/03/2026');
    expect(maskDateInput('2026-03-12')).toBe('12/03/2026');
    expect(maskDateInput('')).toBe('');
  });

  test('only real calendar days parse', () => {
    expect(formatBrazilianDate(parseBrazilianDate('29/02/2028') as Date)).toBe('29/02/2028');
    expect(parseBrazilianDate('29/02/2027')).toBeUndefined();
    expect(parseBrazilianDate('31/04/2026')).toBeUndefined();
    expect(parseBrazilianDate('00/01/2026')).toBeUndefined();
    expect(parseBrazilianDate('10/13/2026')).toBeUndefined();
    expect(parseBrazilianDate('10/10/0026')).toBeUndefined();
    expect(parseBrazilianDate('10/10/26')).toBeUndefined();
    expect(isoToBrazilian('2026-03-07')).toBe('07/03/2026');
    expect(isoToBrazilian('')).toBe('');
  });

  test('quick picks cover today, the last 7 days, this month and last month', () => {
    const picks = Object.fromEntries(listPeriodQuickPicks().map((pick) => [pick.id, pick]));
    const now = new Date();
    expect(picks['today']?.from.getTime()).toBe(picks['today']?.to.getTime());
    expect(Math.round(((picks['last-7-days']?.to.getTime() ?? 0) - (picks['last-7-days']?.from.getTime() ?? 0)) / 86_400_000)).toBe(6);
    expect(picks['this-month']?.from.getDate()).toBe(1);
    expect(picks['this-month']?.to.getMonth()).toBe(now.getMonth());
    expect(picks['last-month']?.from.getDate()).toBe(1);
    expect((picks['last-month']?.to.getTime() ?? 0) + 86_400_000).toBe(picks['this-month']?.from.getTime() ?? 0);
  });
});
