// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { centsToMoney, moneyToCents } from '@/api/expensesApi';

import { monthLabel, monthPeriod, shiftMonth, splitInstallments, statusViewOf } from './expenseLabels';

describe('accounts to pay helpers', () => {
  test('month period, navigation and name', () => {
    expect(monthPeriod('2027-02')).toEqual({ from: '2027-02-01', to: '2027-02-28' });
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(monthLabel('2027-03')).toBe('Março de 2027');
  });

  test('an open bill reads by its due date', () => {
    expect(statusViewOf({ status: 'open', dueDate: '2027-03-09' }, '2027-03-10').label).toBe('Vencida');
    expect(statusViewOf({ status: 'open', dueDate: '2027-03-10' }, '2027-03-10').label).toBe('Vence hoje');
    expect(statusViewOf({ status: 'open', dueDate: '2027-03-11' }, '2027-03-10').label).toBe('A vencer');
    expect(statusViewOf({ status: 'paid', dueDate: '2027-03-01' }, '2027-03-10').label).toBe('Paga');
  });

  test('installments add up to the total and keep the day (or the last day of a short month)', () => {
    const parts = splitInstallments({ totalCents: 100_000, count: 3, firstDueDate: '2027-01-31' });
    expect(parts.map((part) => part.dueDate)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
    expect(parts.reduce((sum, part) => sum + part.amountCents, 0)).toBe(100_000);
    expect(parts[0]?.amountCents).toBe(33_334);
  });

  test('money of the module ↔ cents', () => {
    expect(moneyToCents('1234.5')).toBe(123_450);
    expect(moneyToCents('450.00')).toBe(45_000);
    expect(moneyToCents('-10.25')).toBe(-1025);
    expect(centsToMoney(43_000)).toBe('430.00');
  });
});
