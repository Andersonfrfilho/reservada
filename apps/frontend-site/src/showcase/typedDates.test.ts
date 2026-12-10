// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';
import { NO_BLOCKED_DAYS } from './bookedNights';
import type { StartRule } from './packageCalendar';
import { applyTypedDate, maskTypedDate, nearestValidDate, parseTypedDate, type TypedDateContext } from './typedDates';

const TODAY = new Date(2026, 11, 4);
const BASE: TypedDateContext = { range: { checkIn: undefined, checkOut: undefined }, today: TODAY, blocked: NO_BLOCKED_DAYS, isInclusive: false, isSingleDate: false, isDayClosed: undefined, startRule: undefined };
// Weekend package: only Fridays start, ending on Sunday; 17/12 and before are closed.
const WEEKEND: StartRule = {
  isAllowed: (date) => date.getDay() === 5,
  endFor: (start) => (start.getDay() === 5 ? new Date(start.getFullYear(), start.getMonth(), start.getDate() + 2) : undefined),
  isEndAllowed: () => true,
  refusalOf: (start) => (start.getDay() === 5 ? (start < new Date(2026, 11, 17) ? 'Fechado até 16/12' : undefined) : 'Entrada só sexta'),
  isAlwaysFixed: true, isClosed: () => false, describeDay: () => undefined, noticesFor: () => [], summary: '',
};

describe('typed dates', () => {
  test('the mask adds slashes as digits come', () => {
    expect(maskTypedDate('1')).toBe('1');
    expect(maskTypedDate('0112')).toBe('01/12');
    expect(maskTypedDate('01122026')).toBe('01/12/2026');
    expect(maskTypedDate('01/12/2026999')).toBe('01/12/2026');
  });

  test('only real dates parse', () => {
    expect(parseTypedDate('18/12/2026')?.getDate()).toBe(18);
    expect(parseTypedDate('31/02/2027')).toBeUndefined();
    expect(parseTypedDate('18/12/26')).toBeUndefined();
  });

  test('a past date is refused with its reason', () => {
    expect(applyTypedDate({ edge: 'in', text: '01/12/2026', context: BASE }).error).toContain('passou');
  });

  test('a start the package does not take is refused with the package reason', () => {
    expect(applyTypedDate({ edge: 'in', text: '19/12/2026', context: { ...BASE, startRule: WEEKEND } }).error).toBe('Entrada só sexta');
    expect(applyTypedDate({ edge: 'in', text: '11/12/2026', context: { ...BASE, startRule: WEEKEND } }).error).toBe('Fechado até 16/12');
  });

  test('an allowed start of a fixed package fills the end', () => {
    const outcome = applyTypedDate({ edge: 'in', text: '18/12/2026', context: { ...BASE, startRule: WEEKEND } });
    expect(outcome.range?.checkOut?.getDate()).toBe(20);
  });

  test('a free-length end needs a start and must come after it', () => {
    expect(applyTypedDate({ edge: 'out', text: '20/12/2026', context: BASE }).error).toContain('entrada');
    const withStart = { ...BASE, range: { checkIn: new Date(2026, 11, 18), checkOut: undefined } };
    expect(applyTypedDate({ edge: 'out', text: '17/12/2026', context: withStart }).error).toContain('depois');
    expect(applyTypedDate({ edge: 'out', text: '20/12/2026', context: withStart }).range?.checkOut?.getDate()).toBe(20);
  });

  test('a held day in the period is refused', () => {
    const blocked = new Set(['2026-12-19']);
    const context = { ...BASE, blocked, range: { checkIn: new Date(2026, 11, 18), checkOut: undefined } };
    expect(applyTypedDate({ edge: 'out', text: '21/12/2026', context }).error).toContain('ocupados');
  });

  test('the closest valid date wins, later days first on a tie, and never before today', () => {
    const friday = (date: Date) => date.getDay() === 5;
    // 13/01/2027 is a Wednesday: Fridays 15/01 (+2) and 08/01 (-5) are valid; the closest is 15/01.
    expect(nearestValidDate({ from: new Date(2027, 0, 13), today: TODAY, isOk: friday })?.getDate()).toBe(15);
    // Saturday: Friday before (-1) and Friday after (+6): the closest is the one before.
    expect(nearestValidDate({ from: new Date(2026, 11, 19), today: TODAY, isOk: friday })?.getDate()).toBe(18);
    // Nothing valid before today is offered.
    expect(nearestValidDate({ from: new Date(2026, 11, 5), today: new Date(2026, 11, 5), isOk: (date) => date.getDate() === 4 })).toBeUndefined();
  });
});
