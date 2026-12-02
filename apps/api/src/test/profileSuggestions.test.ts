// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import {
  matchSuggestionRule, matchSuggestionRules, partyShapesOf, describeConditions, countConditions, SUGGESTION_ACTION,
  type SuggestionProfile, type SuggestionRule,
} from '@/shared/booking/profileSuggestions';

const BASE: SuggestionProfile = {
  kind: 'lodging', packageId: 'package-1', checkIn: '2031-03-12', checkOut: '2031-03-15', adults: 2, children: 0, childrenAges: [], occasionKind: null,
  booker: { birthDate: '1996-03-14', gender: null }, companions: [],
};

function rule(overrides: Partial<SuggestionRule>): SuggestionRule {
  return { id: 'rule', name: 'Regra', conditions: {}, actionKind: SUGGESTION_ACTION.NOTE, actionRef: null, note: 'texto', showToGuest: false, priority: 0, isActive: true, ...overrides };
}

describe('party shapes', () => {
  test('couple, group, children and baby', () => {
    expect(partyShapesOf({ adults: 2, children: 0, childrenAges: [] })).toEqual(['couple']);
    expect(partyShapesOf({ adults: 3, children: 0, childrenAges: [] })).toEqual(['group']);
    expect(partyShapesOf({ adults: 2, children: 1, childrenAges: [6] })).toEqual(['with_children']);
    expect(partyShapesOf({ adults: 2, children: 2, childrenAges: [1, 8] })).toEqual(['with_children', 'with_baby']);
    expect(partyShapesOf({ adults: 1, children: 0, childrenAges: [] })).toEqual([]);
  });
});

describe('matching', () => {
  test('no condition matches everything with no reason', () => {
    expect(matchSuggestionRule(rule({}), BASE)).toEqual({ matched: true, reasons: [] });
    expect(countConditions({})).toBe(0);
  });

  test('booker age range is computed on the check-in day and is inclusive', () => {
    const conditions = { age: { subject: 'booker', min: 34, max: 40 } } as const;
    expect(matchSuggestionRule(rule({ conditions }), BASE).matched).toBe(true);
    expect(matchSuggestionRule(rule({ conditions }), BASE).reasons).toEqual(['34 anos']);
    expect(matchSuggestionRule(rule({ conditions: { age: { subject: 'booker', min: 35 } } }), BASE).matched).toBe(false);
    expect(matchSuggestionRule(rule({ conditions: { age: { subject: 'booker', max: 33 } } }), BASE).matched).toBe(false);
  });

  test('a missing birth date never matches an age or sign condition', () => {
    const profile = { ...BASE, booker: { birthDate: null, gender: null } };
    expect(matchSuggestionRule(rule({ conditions: { age: { subject: 'booker', min: 0 } } }), profile).matched).toBe(false);
    expect(matchSuggestionRule(rule({ conditions: { signs: ['pisces'] } }), profile).matched).toBe(false);
  });

  test('any companion age', () => {
    const profile = { ...BASE, companions: [{ birthDate: '2015-01-01', gender: null }, { birthDate: null, gender: null }] };
    expect(matchSuggestionRule(rule({ conditions: { age: { subject: 'any_companion', min: 10, max: 17 } } }), profile).reasons).toEqual(['acompanhante de 16 anos']);
    expect(matchSuggestionRule(rule({ conditions: { age: { subject: 'any_companion', min: 30 } } }), profile).matched).toBe(false);
    expect(matchSuggestionRule(rule({ conditions: { age: { subject: 'any_companion', min: 10 } } }), BASE).matched).toBe(false);
  });

  test('birthday during the stay counts the booker and the companions', () => {
    const conditions = { birthdayDuringStay: true };
    expect(matchSuggestionRule(rule({ conditions }), BASE)).toEqual({ matched: true, reasons: ['aniversário na estadia'] });
    expect(matchSuggestionRule(rule({ conditions }), { ...BASE, checkIn: '2031-06-01', checkOut: '2031-06-03' }).matched).toBe(false);
    const viaCompanion = { ...BASE, booker: { birthDate: null, gender: null }, companions: [{ birthDate: '2000-03-13', gender: null }] };
    expect(matchSuggestionRule(rule({ conditions }), viaCompanion).matched).toBe(true);
  });

  test('sign of anyone in the reservation', () => {
    expect(matchSuggestionRule(rule({ conditions: { signs: ['pisces', 'aries'] } }), BASE).reasons).toEqual(['signo de Peixes']);
    expect(matchSuggestionRule(rule({ conditions: { signs: ['leo'] } }), BASE).matched).toBe(false);
  });

  test('gender only matches when informed', () => {
    const conditions = { genders: ['female'] } as const;
    expect(matchSuggestionRule(rule({ conditions }), BASE).matched).toBe(false);
    expect(matchSuggestionRule(rule({ conditions }), { ...BASE, booker: { birthDate: null, gender: 'female' } }).matched).toBe(true);
    expect(matchSuggestionRule(rule({ conditions }), { ...BASE, booker: { birthDate: null, gender: 'male' } }).matched).toBe(false);
  });

  test('occasion, shape, kind, package and month', () => {
    expect(matchSuggestionRule(rule({ conditions: { occasionKinds: ['birthday'] } }), BASE).matched).toBe(false);
    expect(matchSuggestionRule(rule({ conditions: { occasionKinds: ['birthday'] } }), { ...BASE, occasionKind: 'birthday' }).matched).toBe(true);
    expect(matchSuggestionRule(rule({ conditions: { partyShapes: ['couple'] } }), BASE).reasons).toEqual(['casal']);
    expect(matchSuggestionRule(rule({ conditions: { partyShapes: ['with_baby'] } }), BASE).matched).toBe(false);
    expect(matchSuggestionRule(rule({ conditions: { kinds: ['event'] } }), BASE).matched).toBe(false);
    expect(matchSuggestionRule(rule({ conditions: { packageIds: ['package-1'] } }), BASE).matched).toBe(true);
    expect(matchSuggestionRule(rule({ conditions: { packageIds: ['other'] } }), BASE).matched).toBe(false);
    expect(matchSuggestionRule(rule({ conditions: { packageIds: ['package-1'] } }), { ...BASE, packageId: null }).matched).toBe(false);
    expect(matchSuggestionRule(rule({ conditions: { months: [3, 4] } }), BASE).matched).toBe(true);
    expect(matchSuggestionRule(rule({ conditions: { months: [7] } }), BASE).matched).toBe(false);
  });

  test('conditions are ANDed', () => {
    const conditions = { partyShapes: ['couple'], birthdayDuringStay: true, months: [3] } as const;
    expect(matchSuggestionRule(rule({ conditions }), BASE).reasons).toEqual(['aniversário na estadia', 'casal', 'época do ano']);
    expect(matchSuggestionRule(rule({ conditions: { ...conditions, months: [8] } }), BASE).matched).toBe(false);
  });
});

describe('matching a list', () => {
  const rules = [
    rule({ id: 'b', name: 'Beta', priority: 2 }), rule({ id: 'a', name: 'Alfa', priority: 1, showToGuest: true }),
    rule({ id: 'off', name: 'Inativa', priority: 0, isActive: false }), rule({ id: 'no', name: 'Nunca', conditions: { months: [12] } }),
  ];

  test('inactive and non-matching rules are dropped; priority orders the rest', () => {
    expect(matchSuggestionRules({ rules, profile: BASE }).map((item) => item.rule.id)).toEqual(['a', 'b']);
  });

  test('guest view keeps only rules the owner allowed', () => {
    expect(matchSuggestionRules({ rules, profile: BASE, onlyGuestVisible: true }).map((item) => item.rule.id)).toEqual(['a']);
  });
});

describe('describeConditions', () => {
  test('summarises in one line', () => {
    expect(describeConditions({})).toBe('Qualquer reserva');
    expect(describeConditions({ age: { subject: 'booker', min: 30, max: 40 }, birthdayDuringStay: true, partyShapes: ['couple'] })).toBe('30 a 40 anos · aniversário na estadia · casal');
  });
});
