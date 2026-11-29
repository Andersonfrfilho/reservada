// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { validateVisitRequest, type VisitFormValues } from './visitRequestValidation';

const VALID: VisitFormValues = {
  guestName: 'Rita Alves', guestPhone: '(00) 99775-0101', eventDate: '2027-03-20', guests: '80', occasionKind: 'wedding', occasionNote: '', visitDate: '', visitTime: '',
  message: '', acceptsPrivacy: true,
};

describe('validateVisitRequest', () => {
  test('accepts a complete request with the optional visit left empty', () => {
    expect(validateVisitRequest({ values: VALID, today: '2026-11-29', blockedDays: new Set() })).toEqual({});
  });

  test('refuses an occupied or past event date, a missing consent and an "other" occasion without text', () => {
    const errors = validateVisitRequest({ values: { ...VALID, occasionKind: 'other', acceptsPrivacy: false }, today: '2026-11-29', blockedDays: new Set() });
    expect(errors.occasionNote).toBeDefined();
    expect(errors.acceptsPrivacy).toBeDefined();
    expect(validateVisitRequest({ values: VALID, today: '2026-11-29', blockedDays: new Set(['2027-03-20']) }).eventDate).toContain('ocupada');
    expect(validateVisitRequest({ values: { ...VALID, eventDate: '2026-01-01' }, today: '2026-11-29', blockedDays: new Set() }).eventDate).toContain('passado');
  });
});
