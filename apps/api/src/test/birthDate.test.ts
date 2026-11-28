// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import {
  ageOn, birthDateFromMask, birthDateProblem, birthdayTiming, checkMinimumAge, childAgeMismatch, formatBirthDate, maskBirthDate, parseIsoDate,
} from '@/shared/booking/birthday';
import { evaluateOrderEligibility, readOrderEligibility, describeOrderEligibility, toOrderEligibilityAttributes } from '@/shared/booking/orderEligibility';
import { resolveBirthDate } from '@/shared/booking/welcome';
import { DEFAULT_ZODIAC_SUGGESTIONS, ZODIAC_SIGNS, zodiacSignOf } from '@/shared/booking/zodiac';

describe('zodiac sign (tropical dates)', () => {
  test.each([
    ['1990-03-20', 'pisces'], ['1990-03-21', 'aries'], ['1990-04-19', 'aries'], ['1990-04-20', 'taurus'], ['1990-05-20', 'taurus'], ['1990-05-21', 'gemini'],
    ['1990-06-20', 'gemini'], ['1990-06-21', 'cancer'], ['1990-07-22', 'cancer'], ['1990-07-23', 'leo'], ['1990-08-22', 'leo'], ['1990-08-23', 'virgo'],
    ['1990-09-22', 'virgo'], ['1990-09-23', 'libra'], ['1990-10-22', 'libra'], ['1990-10-23', 'scorpio'], ['1990-11-21', 'scorpio'], ['1990-11-22', 'sagittarius'],
    ['1990-12-21', 'sagittarius'], ['1990-12-22', 'capricorn'], ['1990-12-31', 'capricorn'], ['1990-01-01', 'capricorn'], ['1990-01-19', 'capricorn'],
    ['1990-01-20', 'aquarius'], ['1990-02-18', 'aquarius'], ['1990-02-19', 'pisces'], ['2000-02-29', 'pisces'],
  ])('%s is %s', (birthDate, sign) => {
    expect(zodiacSignOf(birthDate) as string).toBe(sign);
  });

  test('no date, no sign; every sign has a default suggestion', () => {
    expect(zodiacSignOf(null)).toBeUndefined();
    expect(zodiacSignOf('lixo')).toBeUndefined();
    expect(ZODIAC_SIGNS.every((sign) => DEFAULT_ZODIAC_SUGGESTIONS[sign].length > 10)).toBe(true);
  });
});

describe('birth date validation', () => {
  test('real calendar dates only, Feb 29 on leap years', () => {
    expect(parseIsoDate('2000-02-29')).toBeDefined();
    expect(parseIsoDate('2001-02-29')).toBeUndefined();
    expect(parseIsoDate('1990-13-01')).toBeUndefined();
    expect(parseIsoDate('1990-04-31')).toBeUndefined();
  });

  test('not in the future, not older than 120 years', () => {
    expect(birthDateProblem({ birthDate: '2026-11-27', today: '2026-11-27' })).toBeUndefined();
    expect(birthDateProblem({ birthDate: '2026-11-28', today: '2026-11-27' })).toContain('futuro');
    expect(birthDateProblem({ birthDate: '1906-11-27', today: '2026-11-27' })).toBeUndefined();
    expect(birthDateProblem({ birthDate: '1905-11-27', today: '2026-11-27' })).toContain('120');
    expect(birthDateProblem({ birthDate: '1990-02-30', today: '2026-11-27' })).toContain('inválida');
  });

  test('resolveBirthDate: empty is null, bad is a 400', () => {
    expect(resolveBirthDate({ value: '' })).toBeNull();
    expect(resolveBirthDate({ value: undefined })).toBeNull();
    expect(resolveBirthDate({ value: '1990-03-14', today: '2026-11-27' })).toBe('1990-03-14');
    expect(() => resolveBirthDate({ value: '2999-01-01', today: '2026-11-27' })).toThrow();
    expect(() => resolveBirthDate({ value: '14/03/1990' })).toThrow();
  });

  test('the DD/MM/AAAA mask goes to ISO only when complete and real', () => {
    expect(maskBirthDate('14031990')).toBe('14/03/1990');
    expect(maskBirthDate('1403')).toBe('14/03');
    expect(birthDateFromMask('14/03/1990')).toBe('1990-03-14');
    expect(birthDateFromMask('31/02/1990')).toBe('');
    expect(birthDateFromMask('14/03/19')).toBe('');
    expect(formatBirthDate('1990-03-14')).toBe('14/03/1990');
  });
});

describe('age and minimum age', () => {
  test('the age changes on the birthday itself', () => {
    expect(ageOn('2008-11-27', '2026-11-26')).toBe(17);
    expect(ageOn('2008-11-27', '2026-11-27')).toBe(18);
    expect(ageOn('2008-02-29', '2026-02-28')).toBe(17);
    expect(ageOn('2008-02-29', '2026-03-01')).toBe(18);
  });

  test('18 on the day, 17 the day before, missing date asks for it', () => {
    expect(checkMinimumAge({ minimumAge: 18, birthDate: '2008-11-27', onDate: '2026-11-27' })).toBe('ok');
    expect(checkMinimumAge({ minimumAge: 18, birthDate: '2008-11-27', onDate: '2026-11-26' })).toBe('too-young');
    expect(checkMinimumAge({ minimumAge: 18, birthDate: null, onDate: '2026-11-27' })).toBe('birth-date-missing');
    expect(checkMinimumAge({ minimumAge: undefined, birthDate: null, onDate: '2026-11-27' })).toBe('ok');
  });

  test('a child companion is flagged only beyond one year of difference', () => {
    expect(childAgeMismatch({ birthDate: '2020-06-01', childAge: 6, checkIn: '2026-11-27' })).toBe(false);
    expect(childAgeMismatch({ birthDate: '2020-06-01', childAge: 7, checkIn: '2026-11-27' })).toBe(false);
    expect(childAgeMismatch({ birthDate: '2020-06-01', childAge: 8, checkIn: '2026-11-27' })).toBe(true);
  });
});

describe('birthday during the stay', () => {
  test('inside the stay, on its first and last day', () => {
    expect(birthdayTiming({ birthDate: '1990-03-14', checkIn: '2027-03-12', checkOut: '2027-03-16' })?.kind).toBe('during');
    expect(birthdayTiming({ birthDate: '1990-03-12', checkIn: '2027-03-12', checkOut: '2027-03-16' })?.kind).toBe('during');
    expect(birthdayTiming({ birthDate: '1990-03-16', checkIn: '2027-03-12', checkOut: '2027-03-16' })?.kind).toBe('during');
  });

  test('a stay that wraps the year', () => {
    expect(birthdayTiming({ birthDate: '1990-01-02', checkIn: '2026-12-30', checkOut: '2027-01-03' })?.kind).toBe('during');
    expect(birthdayTiming({ birthDate: '1990-12-31', checkIn: '2026-12-30', checkOut: '2027-01-03' })?.kind).toBe('during');
  });

  test('near (7 days) and far; a table booking is one day', () => {
    expect(birthdayTiming({ birthDate: '1990-03-20', checkIn: '2027-03-12', checkOut: '2027-03-16' })).toEqual({ kind: 'near', daysFromStay: 4 });
    expect(birthdayTiming({ birthDate: '1990-03-09', checkIn: '2027-03-12', checkOut: '2027-03-16' })).toEqual({ kind: 'near', daysFromStay: 3 });
    expect(birthdayTiming({ birthDate: '1990-06-01', checkIn: '2027-03-12', checkOut: '2027-03-16' })).toBeUndefined();
    expect(birthdayTiming({ birthDate: '1990-03-12', checkIn: '2027-03-12', checkOut: null })?.kind).toBe('during');
  });

  test('Feb 29 is celebrated on Feb 28 in a common year', () => {
    expect(birthdayTiming({ birthDate: '2000-02-29', checkIn: '2027-02-27', checkOut: '2027-03-01' })?.kind).toBe('during');
    expect(birthdayTiming({ birthDate: '2000-02-29', checkIn: '2028-02-28', checkOut: '2028-02-28' })).toEqual({ kind: 'near', daysFromStay: 1 });
  });
});

describe('who may order a product', () => {
  test('reads the SDK shape and the flat keys of the generic attributes editor', () => {
    expect(readOrderEligibility({ orderEligibility: { minimumAge: 18, audience: 'staying_guests' } })).toEqual({ minimumAge: 18, audience: 'staying_guests' });
    expect(readOrderEligibility({ minimumAge: '18' })).toEqual({ minimumAge: 18, audience: 'everyone' });
    expect(readOrderEligibility({ minimumAge: 40 })).toEqual({ minimumAge: undefined, audience: 'everyone' });
    expect(readOrderEligibility(undefined)).toEqual({ minimumAge: undefined, audience: 'everyone' });
  });

  test('audience and age verdicts', () => {
    const adults = { minimumAge: 18, audience: 'everyone' } as const;
    expect(evaluateOrderEligibility({ eligibility: adults, birthDate: '1990-01-01', onDate: '2026-11-27', hasActiveStay: false })).toBe('ok');
    expect(evaluateOrderEligibility({ eligibility: adults, birthDate: null, onDate: '2026-11-27', hasActiveStay: false })).toBe('birth-date-missing');
    expect(evaluateOrderEligibility({ eligibility: adults, birthDate: '2010-01-01', onDate: '2026-11-27', hasActiveStay: false })).toBe('too-young');
    const guests = { minimumAge: undefined, audience: 'staying_guests' } as const;
    expect(evaluateOrderEligibility({ eligibility: guests, birthDate: null, onDate: '2026-11-27', hasActiveStay: false })).toBe('staying-guests-only');
    expect(evaluateOrderEligibility({ eligibility: guests, birthDate: null, onDate: '2026-11-27', hasActiveStay: true })).toBe('ok');
  });

  test('describes the rule and round-trips to attributes', () => {
    expect(describeOrderEligibility({ minimumAge: 18, audience: 'staying_guests' })).toBe('Só para maiores de 18 · Só para hóspedes');
    expect(describeOrderEligibility({ minimumAge: undefined, audience: 'everyone' })).toBeUndefined();
    expect(toOrderEligibilityAttributes({ minimumAge: undefined, audience: 'everyone' })).toEqual({});
    expect(readOrderEligibility(toOrderEligibilityAttributes({ minimumAge: 21, audience: 'everyone' }))).toEqual({ minimumAge: 21, audience: 'everyone' });
  });
});
