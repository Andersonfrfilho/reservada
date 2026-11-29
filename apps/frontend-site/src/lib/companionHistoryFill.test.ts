// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { createEmptyDraft, type CompanionDraft } from './companionDrafts';
import { fillNextSlot, listHistoryChips } from './companionHistoryFill';

const adultSlot = (slot: number, overrides: Partial<CompanionDraft> = {}): CompanionDraft => ({ ...createEmptyDraft(slot + 1, slot), ...overrides });
const childSlot = (slot: number, overrides: Partial<CompanionDraft> = {}): CompanionDraft => ({ ...createEmptyDraft(1001 + slot, slot), ageGroup: 'child', ...overrides });
const TODAY = '2026-11-29';

describe('listHistoryChips', () => {
  const history = [
    { name: 'Marta Exemplo', ageGroup: 'adult' as const },
    { name: 'Davi Exemplo', ageGroup: 'child' as const },
    { name: 'Joana Exemplo', ageGroup: 'adult' as const },
  ];

  test('hides who is already on the form, ignoring accents and case', () => {
    const drafts = [adultSlot(0, { name: 'marta exemplo' }), adultSlot(1), childSlot(0)];
    expect(listHistoryChips({ history, drafts }).map((entry) => entry.name)).toEqual(['Davi Exemplo', 'Joana Exemplo']);
  });

  test('offers nobody for a group with no free place (no children on the form, adults all taken)', () => {
    expect(listHistoryChips({ history, drafts: [adultSlot(0, { name: 'Ana' })] })).toEqual([]);
    expect(listHistoryChips({ history, drafts: [adultSlot(0)] }).map((entry) => entry.name)).toEqual(['Marta Exemplo', 'Joana Exemplo']);
  });
});

describe('fillNextSlot', () => {
  test('fills the first free place of the same group with name, gender, birth date and diet only', () => {
    const drafts = [adultSlot(0, { name: 'Ana' }), adultSlot(1, { document: '123' }), adultSlot(2), childSlot(0)];
    const fill = fillNextSlot({ drafts, entry: { name: 'Joana Exemplo', ageGroup: 'adult', gender: 'female', birthDate: '1990-05-02', dietaryRestriction: 'Vegana' }, today: TODAY });
    expect(fill?.drafts[2]).toMatchObject({ name: 'Joana Exemplo', gender: 'female', birthDate: '1990-05-02', dietaryNotes: 'Vegana', document: '', phone: '' });
    expect(fill?.drafts[1]?.name).toBe('');
    expect(fill?.childAge).toBeUndefined();
  });

  test('a child goes to a child place and brings the age their birth date gives', () => {
    const drafts = [adultSlot(0), childSlot(0, { name: 'Leo' }), childSlot(1)];
    const fill = fillNextSlot({ drafts, entry: { name: 'Davi Exemplo', ageGroup: 'child', birthDate: '2020-11-30' }, today: TODAY });
    expect(fill?.drafts[2]).toMatchObject({ name: 'Davi Exemplo', ageGroup: 'child', birthDate: '2020-11-30' });
    expect(fill?.drafts[0]?.name).toBe('');
    expect(fill?.childAge).toEqual({ slot: 1, years: 5 });
  });

  test('no age when the birth date is unknown or gives a grown-up, and nothing when no place is free', () => {
    const drafts = [childSlot(0)];
    expect(fillNextSlot({ drafts, entry: { name: 'Davi Exemplo', ageGroup: 'child' }, today: TODAY })?.childAge).toBeUndefined();
    expect(fillNextSlot({ drafts, entry: { name: 'Davi Exemplo', ageGroup: 'child', birthDate: '2000-01-01' }, today: TODAY })?.childAge).toBeUndefined();
    expect(fillNextSlot({ drafts, entry: { name: 'Marta Exemplo', ageGroup: 'adult' }, today: TODAY })).toBeUndefined();
  });
});
