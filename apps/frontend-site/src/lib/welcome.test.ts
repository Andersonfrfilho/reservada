// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { EMPTY_WELCOME, toWelcomeBody, validateWelcome, welcomeFromBody } from './welcome';

describe('welcome draft', () => {
  test('nothing filled is nothing sent', () => {
    expect(toWelcomeBody(EMPTY_WELCOME)).toEqual({ bookerGender: null, bookerBirthDate: null, occasionKind: null, occasionNote: null, occasionDate: null, lovesNote: null, addonIds: [] });
  });

  test('honeymoon has no note, a note or date without an occasion is dropped, texts are trimmed', () => {
    expect(toWelcomeBody({ ...EMPTY_WELCOME, occasionKind: 'honeymoon', occasionNote: 'x' }).occasionNote).toBeNull();
    expect(toWelcomeBody({ ...EMPTY_WELCOME, occasionNote: 'Ana', occasionDate: '2031-12-12' })).toMatchObject({ occasionNote: null, occasionDate: null });
    expect(toWelcomeBody({ ...EMPTY_WELCOME, occasionKind: 'birthday', occasionNote: ' Ana ', lovesNote: ' vinho ' })).toMatchObject({ occasionNote: 'Ana', lovesNote: 'vinho' });
  });

  test('"Outro" needs the text; the limits are 120 and 200', () => {
    expect(validateWelcome({ ...EMPTY_WELCOME, occasionKind: 'other' }).occasionNote).toBeDefined();
    expect(validateWelcome({ ...EMPTY_WELCOME, occasionKind: 'other', occasionNote: 'x'.repeat(121) }).occasionNote).toBeDefined();
    expect(validateWelcome({ ...EMPTY_WELCOME, lovesNote: 'x'.repeat(201) }).lovesNote).toBeDefined();
    expect(validateWelcome({ ...EMPTY_WELCOME, occasionKind: 'other', occasionNote: 'bodas' })).toEqual({});
  });

  test('addon ids travel with the draft; none is the empty list', () => {
    expect(toWelcomeBody({ ...EMPTY_WELCOME, addonIds: ['a', 'b'] }).addonIds).toEqual(['a', 'b']);
    expect(toWelcomeBody(EMPTY_WELCOME).addonIds).toEqual([]);
  });

  test('proposal asks no note', () => {
    expect(toWelcomeBody({ ...EMPTY_WELCOME, occasionKind: 'proposal', occasionNote: 'x' }).occasionNote).toBeNull();
  });

  test('rebuilds the draft from what the server holds', () => {
    expect(welcomeFromBody({ bookerGender: 'male', occasionKind: 'birthday', occasionNote: 'Ana', occasionDate: null, lovesNote: null })).toEqual({
      bookerGender: 'male', bookerBirthDate: '', occasionKind: 'birthday', occasionNote: 'Ana', occasionDate: '', lovesNote: '', addonIds: [],
    });
    expect(welcomeFromBody({ addonIds: ['a'] }).addonIds).toEqual(['a']);
  });

  test('the booker birth date is sent as an ISO date and refused when it is not a real day', () => {
    expect(toWelcomeBody({ ...EMPTY_WELCOME, bookerBirthDate: '1990-03-14' }).bookerBirthDate).toBe('1990-03-14');
    expect(validateWelcome({ ...EMPTY_WELCOME, bookerBirthDate: '1990-02-30' }).bookerBirthDate).toBeDefined();
    expect(validateWelcome({ ...EMPTY_WELCOME, bookerBirthDate: '1990-03-14' }).bookerBirthDate).toBeUndefined();
  });
});
