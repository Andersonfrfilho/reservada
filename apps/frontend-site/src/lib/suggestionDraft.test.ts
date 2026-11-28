// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { createEmptyDraft } from './companionDrafts';
import { buildSuggestionDraft } from './suggestionDraft';
import { EMPTY_WELCOME } from './welcome';

const BASE = {
  kind: 'lodging', packageId: '', checkIn: '2031-03-12', checkOut: '2031-03-15', party: { adults: 2, children: 1, ages: ['6'], months: [''], cribs: [false] }, welcome: EMPTY_WELCOME, companions: [],
} as const;

describe('buildSuggestionDraft', () => {
  test('waits for an arrival day', () => {
    expect(buildSuggestionDraft({ ...BASE, checkIn: '' })).toBeUndefined();
  });

  test('turns blanks into null and keeps only what was informed', () => {
    const companion = { ...createEmptyDraft(1), birthDate: '1990-03-14', gender: 'female' as const };
    const draft = buildSuggestionDraft({ ...BASE, welcome: { ...EMPTY_WELCOME, bookerBirthDate: '1996-01-02', occasionKind: 'birthday' }, companions: [companion, createEmptyDraft(2)] });
    expect(draft).toMatchObject({ packageId: null, checkOut: '2031-03-15', adults: 2, children: 1, childrenAges: [6], occasionKind: 'birthday' });
    expect(draft?.booker).toEqual({ birthDate: '1996-01-02', gender: null });
    expect(draft?.companions).toEqual([{ birthDate: '1990-03-14', gender: 'female' }, { birthDate: null, gender: null }]);
  });

  test('ignores a half-typed birth date and an invalid age', () => {
    const draft = buildSuggestionDraft({ ...BASE, party: { ...BASE.party, ages: ['x'] }, welcome: { ...EMPTY_WELCOME, bookerBirthDate: '1996-01' } });
    expect(draft?.childrenAges).toEqual([]);
    expect(draft?.booker.birthDate).toBeNull();
  });
});
