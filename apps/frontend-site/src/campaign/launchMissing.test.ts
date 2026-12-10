// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { findLaunchMissing } from './launchMissing';

const FULL = { name: 'Maria Teste', phone: '(11) 98765-4321', email: 'maria@exemplo.com', acceptsPrivacy: true };

describe('what the launch discount still needs from the booking form', () => {
  test('nothing when the WhatsApp and the e-mail are filled', () => {
    expect(findLaunchMissing({ contact: FULL, percent: 20 })).toBeUndefined();
  });

  test('only the e-mail, marked on the e-mail field that reads optional', () => {
    expect(findLaunchMissing({ contact: { ...FULL, email: '' }, percent: 20 })).toEqual({
      message: 'Preencha o e-mail acima para aplicar o desconto: o código vai para ele.',
      fields: { email: 'Informe o e-mail para ganhar os 20% de desconto.' },
    });
  });

  test('only the WhatsApp', () => {
    expect(findLaunchMissing({ contact: { ...FULL, phone: '(11) 9876' }, percent: 20 })).toEqual({
      message: 'Preencha o WhatsApp acima para aplicar o desconto.',
      fields: { phone: 'Informe o WhatsApp com DDD para ganhar os 20% de desconto.' },
    });
  });

  test('both, with both fields marked', () => {
    const missing = findLaunchMissing({ contact: { ...FULL, phone: '', email: '' }, percent: 20 });
    expect(missing?.message).toBe('Preencha o WhatsApp e o e-mail acima para aplicar o desconto.');
    expect(Object.keys(missing?.fields ?? {})).toEqual(['phone', 'email']);
  });
});
