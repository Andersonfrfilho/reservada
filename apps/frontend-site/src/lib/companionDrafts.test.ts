// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { GuestCompanion } from '../api/types';
import { buildSlotDrafts, createEmptyDraft, draftFromCompanion, toCompanionBodies, validateDrafts, type CompanionDraft } from './companionDrafts';

const VALID_CPF = '529.982.247-25';
const adult = (overrides: Partial<CompanionDraft> = {}): CompanionDraft => ({ ...createEmptyDraft(1), name: 'marta da silva', ...overrides });
const child = (overrides: Partial<CompanionDraft> = {}): CompanionDraft => ({ ...createEmptyDraft(2), name: 'Davi Exemplo', ageGroup: 'child', childAge: '6', ...overrides });

describe('validateDrafts, personal booking', () => {
  test('only the name and the child age matter; no document, no phone', () => {
    expect(validateDrafts({ drafts: [adult(), child()], isCompany: false })).toEqual({});
    expect(validateDrafts({ drafts: [adult({ name: ' A ' }), child({ childAge: '18' })], isCompany: false })).toEqual({
      1: { name: 'Informe o nome.' }, 2: { childAge: 'Informe a idade da criança, de 0 a 17 anos.' },
    });
    expect(validateDrafts({ drafts: [child({ childAge: '' })], isCompany: false })[2]?.childAge).toBeDefined();
  });
});

describe('validateDrafts, company booking', () => {
  test('every companion needs a document, children included; adults need a mobile phone, children do not', () => {
    const errors = validateDrafts({ drafts: [adult(), child()], isCompany: true });
    expect(Object.keys(errors[1] ?? {})).toEqual(['document', 'phone']);
    expect(Object.keys(errors[2] ?? {})).toEqual(['document']);
  });

  test('accepts a valid CPF or an RG of 4 to 20 characters, refuses a wrong CPF, a short RG and a landline', () => {
    expect(validateDrafts({ drafts: [adult({ document: VALID_CPF, phone: '(11) 99999-1234' }), child({ document: 'MG-12.345.678' })], isCompany: true })).toEqual({});
    expect(validateDrafts({ drafts: [adult({ document: '529.982.247-26', phone: '(11) 99999-1234' })], isCompany: true })[1]?.document).toBe('CPF inválido');
    expect(validateDrafts({ drafts: [child({ document: 'AB1' })], isCompany: true })[2]?.document).toBeDefined();
    expect(validateDrafts({ drafts: [adult({ document: VALID_CPF, phone: '(11) 3333-1234' })], isCompany: true })[1]?.phone).toBeDefined();
  });

  test('a stored document counts until the person chooses to replace it', () => {
    const stored = adult({ id: 'abc', storedDocumentMasked: '•••.•••.•47-25', phone: '(11) 99999-1234' });
    expect(validateDrafts({ drafts: [stored], isCompany: true })).toEqual({});
    expect(validateDrafts({ drafts: [{ ...stored, isReplacingDocument: true }], isCompany: true })[1]?.document).toBeDefined();
  });
});

describe('toCompanionBodies', () => {
  test('normalizes the name; sends the document and phone only on a company booking, the phone only for adults', () => {
    const personal = toCompanionBodies({ drafts: [adult({ document: VALID_CPF, phone: '(11) 99999-1234' }), child()], isCompany: false });
    expect(personal[0]).toEqual({ slot: 0, name: 'Marta da Silva', ageGroup: 'adult', childAge: null, dietaryNotes: '', notes: '', gender: null, birthDate: null });
    expect(personal[1]).toMatchObject({ ageGroup: 'child', childAge: 6 });
    const company = toCompanionBodies({ drafts: [adult({ document: VALID_CPF, phone: '(11) 99999-1234' }), child({ document: 'MG-12.345.678' })], isCompany: true });
    expect(company[0]).toMatchObject({ document: VALID_CPF, phone: '(11) 99999-1234' });
    expect(company[1]).toMatchObject({ document: 'MG-12.345.678' });
    expect(company[1]).not.toHaveProperty('phone');
  });

  test('a stored document is kept by sending the id without it', () => {
    const companion: GuestCompanion = { id: 'abc', slot: 0, name: 'Marta da Silva', ageGroup: 'adult', childAge: null, dietaryNotes: '', notes: '', gender: null, birthDate: null, documentKind: 'cpf', documentMasked: '•••.•••.•47-25', phone: '5511999991234', phoneFormatted: '(11) 99999-1234' };
    const draft = draftFromCompanion({ companion, key: 1 });
    expect(draft.phone).toBe('(11) 99999-1234');
    const [body] = toCompanionBodies({ drafts: [draft], isCompany: true });
    expect(body).toMatchObject({ id: 'abc', phone: '(11) 99999-1234' });
    expect(body).not.toHaveProperty('document');
  });
});

describe('slots from the party', () => {
  const party = { adults: 3, children: 2, ages: ['6', ''] };

  test('adults − 1 adult places and one place per child, the age of the child coming from the party', () => {
    const drafts = buildSlotDrafts({ party, current: [] });
    expect(drafts.map((draft) => `${draft.ageGroup}${draft.slot}`)).toEqual(['adult0', 'adult1', 'child0', 'child1']);
    expect(drafts.map((draft) => draft.childAge)).toEqual(['', '', '6', '']);
  });

  test('keeps what was typed when the counts change, and drops the places that are gone', () => {
    const typed = buildSlotDrafts({ party, current: [] }).map((draft) => (draft.slot === 1 && draft.ageGroup === 'adult' ? { ...draft, name: 'Marta da Silva' } : draft));
    const smaller = buildSlotDrafts({ party: { adults: 2, children: 1, ages: ['7'] }, current: typed });
    expect(smaller).toHaveLength(2);
    expect(smaller[1]?.childAge).toBe('7');
    expect(buildSlotDrafts({ party: { adults: 3, children: 0, ages: [] }, current: typed })[1]?.name).toBe('Marta da Silva');
  });

  test('empty places are optional on a personal booking and sent only when filled; a company needs every one', () => {
    const drafts = buildSlotDrafts({ party, current: [] });
    expect(validateDrafts({ drafts, isCompany: false })).toEqual({});
    expect(toCompanionBodies({ drafts, isCompany: false })).toHaveLength(0);
    expect(Object.keys(validateDrafts({ drafts, isCompany: true }))).toHaveLength(4);
    const filled = drafts.map((draft) => (draft.ageGroup === 'child' && draft.slot === 0 ? { ...draft, name: 'Davi Exemplo' } : draft));
    expect(toCompanionBodies({ drafts: filled, isCompany: false })).toMatchObject([{ slot: 0, ageGroup: 'child', childAge: 6, name: 'Davi Exemplo' }]);
  });
});

describe('gender', () => {
  test('is optional: empty is sent as null, a chosen value is kept, and a draft with only a gender is still empty', () => {
    const [withGender, without] = toCompanionBodies({ drafts: [adult({ gender: 'female' }), adult({ gender: '' })], isCompany: false });
    expect(withGender?.gender).toBe('female');
    expect(without?.gender).toBeNull();
    expect(validateDrafts({ drafts: [adult({ name: '', gender: 'male' })], isCompany: false })).toEqual({});
  });
});
