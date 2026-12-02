// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { DEFAULT_PARTY, babiesOf, cribsOf, describePartyDraft, partyFromReservation, partyTotal, toPartyBody, validateParty, withAdults, withAge, withChildren, withCrib, withMonths, type PartyDraft } from '@/shared/booking/partyDraft';

function draftOf(adults: number, children: number, ages: string[]): PartyDraft {
  return { adults, children, ages, months: ages.map(() => ''), cribs: ages.map(() => false) };
}

describe('party counts', () => {
  test('total is adults + children and there is always at least one adult', () => {
    expect(partyTotal(draftOf(2, 1, ['6']))).toBe(3);
    expect(withAdults({ party: DEFAULT_PARTY, adults: 0 }).adults).toBe(1);
  });

  test('growing adds children without an age, shrinking keeps the ages of the first ones', () => {
    const two = withChildren({ party: withAge({ party: withChildren({ party: DEFAULT_PARTY, children: 1 }), index: 0, age: '6' }), children: 2 });
    expect(two.ages).toEqual(['6', '']);
    expect(withChildren({ party: two, children: 1 }).ages).toEqual(['6']);
    expect(withChildren({ party: two, children: 0 }).ages).toEqual([]);
  });
});

describe('validateParty', () => {
  test('a child without age is refused; an age from 0 to 17 is accepted', () => {
    expect(validateParty({ party: draftOf(2, 1, ['']) }).ages).toBeDefined();
    expect(validateParty({ party: draftOf(2, 1, ['18']) }).ages).toBeDefined();
    expect(validateParty({ party: draftOf(2, 2, ['0', '17']) })).toEqual({});
  });

  test('respects the minimum and maximum of the package over adults + children', () => {
    expect(validateParty({ party: draftOf(1, 0, []), limits: { minimum: 2 } }).total).toContain('ao menos 2');
    expect(validateParty({ party: draftOf(3, 2, ['4', '5']), limits: { maximum: 4 } }).total).toContain('até 4');
    expect(validateParty({ party: draftOf(2, 2, ['4', '5']), limits: { minimum: 2, maximum: 4 } })).toEqual({});
  });
});

describe('describe and body', () => {
  test('"2 adultos · 1 criança (6 anos)" and the request body', () => {
    const party = draftOf(2, 1, ['6']);
    expect(describePartyDraft(party)).toBe('2 adultos · 1 criança (6 anos)');
    expect(describePartyDraft(draftOf(1, 0, []))).toBe('1 adulto');
    expect(toPartyBody(party)).toEqual({ adults: 2, children: 1, childrenAges: [6], childrenMonths: [null], cribsNeeded: 0 });
  });
});

describe('babies in the form', () => {
  const baby = (months: string, isCrib: boolean): PartyDraft => withCrib({ party: withMonths({ party: withAge({ party: withChildren({ party: DEFAULT_PARTY, children: 1 }), index: 0, age: '0' }), index: 0, months }), index: 0, isNeeded: isCrib });

  test('age 0-2 is a baby; months and the crib are in the body and in the text', () => {
    const party = baby('8', true);
    expect(babiesOf(party)).toBe(1);
    expect(cribsOf(party)).toBe(1);
    expect(describePartyDraft(party)).toBe('2 adultos · 1 bebê (8 meses) · berço: sim');
    expect(toPartyBody(party)).toMatchObject({ childrenAges: [0], childrenMonths: [8], cribsNeeded: 1 });
  });

  test('moving the age to 5 drops the months and the crib', () => {
    const grown = withAge({ party: baby('8', true), index: 0, age: '5' });
    expect(cribsOf(grown)).toBe(0);
    expect(toPartyBody(grown)).toMatchObject({ childrenAges: [5], childrenMonths: [null], cribsNeeded: 0 });
    expect(describePartyDraft(grown)).toBe('2 adultos · 1 criança (5 anos)');
  });

  test('months need an age under 1 year; age 2 is still a baby but has no months', () => {
    const two = withAge({ party: baby('8', true), index: 0, age: '2' });
    expect(toPartyBody(two).childrenMonths).toEqual([null]);
    expect(cribsOf(two)).toBe(1);
  });

  test('rebuilds the form from a stored reservation', () => {
    const party = partyFromReservation({ adults: 2, children: 2, childrenAges: [6, 0], childrenMonths: [null, 8], cribsNeeded: 1 });
    expect(party).toMatchObject({ ages: ['6', '0'], months: ['', '8'], cribs: [false, true] });
  });
});
