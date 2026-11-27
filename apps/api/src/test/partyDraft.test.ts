// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { DEFAULT_PARTY, describePartyDraft, partyTotal, toPartyBody, validateParty, withAdults, withAge, withChildren } from '@/shared/booking/partyDraft';

describe('party counts', () => {
  test('total is adults + children and there is always at least one adult', () => {
    expect(partyTotal({ adults: 2, children: 1, ages: ['6'] })).toBe(3);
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
    expect(validateParty({ party: { adults: 2, children: 1, ages: [''] } }).ages).toBeDefined();
    expect(validateParty({ party: { adults: 2, children: 1, ages: ['18'] } }).ages).toBeDefined();
    expect(validateParty({ party: { adults: 2, children: 2, ages: ['0', '17'] } })).toEqual({});
  });

  test('respects the minimum and maximum of the package over adults + children', () => {
    expect(validateParty({ party: { adults: 1, children: 0, ages: [] }, limits: { minimum: 2 } }).total).toContain('ao menos 2');
    expect(validateParty({ party: { adults: 3, children: 2, ages: ['4', '5'] }, limits: { maximum: 4 } }).total).toContain('até 4');
    expect(validateParty({ party: { adults: 2, children: 2, ages: ['4', '5'] }, limits: { minimum: 2, maximum: 4 } })).toEqual({});
  });
});

describe('describe and body', () => {
  test('"2 adultos · 1 criança (6 anos)" and the request body', () => {
    const party = { adults: 2, children: 1, ages: ['6'] };
    expect(describePartyDraft(party)).toBe('2 adultos · 1 criança (6 anos)');
    expect(describePartyDraft({ adults: 1, children: 0, ages: [] })).toBe('1 adulto');
    expect(toPartyBody(party)).toEqual({ adults: 2, children: 1, childrenAges: [6] });
  });
});
