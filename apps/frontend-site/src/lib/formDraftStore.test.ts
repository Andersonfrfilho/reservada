// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { beforeEach, describe, expect, test } from 'bun:test';

import { createEmptyDraft } from './companionDrafts';
import { clearDraft, loadDraft, saveDraft } from './formDraftStore';
import { mergeRestored, restoreCompanionDocuments, stripCompanionDocuments } from './formDraftSecrets';

const storage = new Map<string, string>();

beforeEach(() => {
  storage.clear();
  (globalThis as { window?: unknown }).window = {
    sessionStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => void storage.set(key, value), removeItem: (key: string) => void storage.delete(key) },
  };
});

describe('formDraftStore', () => {
  test('keeps the safe part in sessionStorage and the secret only in memory', () => {
    saveDraft({ key: 'booking:lodging:a', safe: { name: 'Marta' }, secret: { guestCpf: '529.982.247-25' } });
    expect([...storage.values()].join('')).not.toContain('529');
    expect(loadDraft<{ name: string }>('booking:lodging:a')).toEqual({ state: { name: 'Marta' }, secret: { guestCpf: '529.982.247-25' } });
  });

  test('is per key and cleared on demand', () => {
    saveDraft({ key: 'one', safe: { a: 1 }, secret: undefined });
    expect(loadDraft('two')).toBeUndefined();
    clearDraft('one');
    expect(loadDraft('one')).toBeUndefined();
  });

  test('drops a stored text that is not readable', () => {
    storage.set('reservada:draft:broken', '{nope');
    expect(loadDraft('broken')).toBeUndefined();
    expect(storage.has('reservada:draft:broken')).toBe(false);
  });

  test('does not throw when storage is blocked', () => {
    (globalThis as { window?: unknown }).window = { get sessionStorage(): never { throw new Error('blocked'); } };
    expect(() => saveDraft({ key: 'x', safe: {}, secret: undefined })).not.toThrow();
    expect(loadDraft('x')).toBeUndefined();
  });
});

describe('companion documents', () => {
  test('are taken out of the stored drafts and put back from memory', () => {
    const drafts = [{ ...createEmptyDraft(1), name: 'Marta', document: '529.982.247-25' }, createEmptyDraft(2)];
    const { safe, documents } = stripCompanionDocuments(drafts);
    expect(JSON.stringify(safe)).not.toContain('529');
    expect(restoreCompanionDocuments({ drafts: safe, documents })[0]?.document).toBe('529.982.247-25');
    expect(restoreCompanionDocuments({ drafts: safe, documents: undefined })[0]?.document).toBe('');
  });
});

describe('mergeRestored', () => {
  test('the form as it opens wins for the listed fields when they are filled', () => {
    const merged = mergeRestored({ current: { checkIn: '2026-12-01', guestName: '' }, stored: { checkIn: '2026-11-10', guestName: 'Marta' }, preferCurrent: ['checkIn', 'guestName'] });
    expect(merged).toEqual({ checkIn: '2026-12-01', guestName: 'Marta' });
  });
});
