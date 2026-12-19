// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { choiceFor, modeOf, toggleChoice, withCommonChoice } from './commonPhotoChoice';

describe('common photo choice', () => {
  test('reads the mode from the flag and the list', () => {
    expect(modeOf({ includes: false, ids: ['a'] })).toBe('none');
    expect(modeOf({ includes: true, ids: undefined })).toBe('all');
    expect(modeOf({ includes: true, ids: [] })).toBe('pick');
  });
  test('each mode writes the flag and list it means; "pick" starts with every photo marked', () => {
    expect(choiceFor({ mode: 'none', photoIds: ['a'] })).toEqual({ includes: false, ids: undefined });
    expect(choiceFor({ mode: 'all', photoIds: ['a'] })).toEqual({ includes: true, ids: undefined });
    expect(choiceFor({ mode: 'pick', photoIds: ['a', 'b'] })).toEqual({ includes: true, ids: ['a', 'b'] });
  });
  test('marking and unmarking keeps the library order and forgets photos that were removed', () => {
    expect(toggleChoice({ photoIds: ['a', 'b', 'c'], selected: ['c', 'gone'], toggled: ['a'], isOn: true })).toEqual(['a', 'c']);
    expect(toggleChoice({ photoIds: ['a', 'b', 'c'], selected: ['a', 'c'], toggled: ['a', 'b'], isOn: false })).toEqual(['c']);
  });

  test('writes the choice into the content and leaves the list out when it means all or none', () => {
    const content = { tagLabel: 'x', includesCommonPhotos: false, commonPhotoIds: ['old'] };
    expect(withCommonChoice(content, { includes: true, ids: ['a'] })).toEqual({ tagLabel: 'x', includesCommonPhotos: true, commonPhotoIds: ['a'] });
    expect(withCommonChoice(content, { includes: true, ids: undefined })).toEqual({ tagLabel: 'x', includesCommonPhotos: true });
    expect('commonPhotoIds' in withCommonChoice(content, { includes: false, ids: undefined })).toBe(false);
  });
});
