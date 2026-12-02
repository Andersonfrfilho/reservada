// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { appendWhatsAppText, buildWhatsAppText } from './whatsappText';

describe('WhatsApp prefilled text', () => {
  test('without a code the message is left as it was (or absent)', () => {
    expect(buildWhatsAppText({})).toBeUndefined();
    expect(buildWhatsAppText({ message: 'Olá! Quero saber do restaurante.' })).toBe('Olá! Quero saber do restaurante.');
  });

  test('with a code the text ends with it, using a default greeting when there is no message', () => {
    expect(buildWhatsAppText({ code: 'AB12CD' })).toMatch(/\(.*AB12CD\)$|（.*AB12CD）$/);
    expect(buildWhatsAppText({ message: 'Oi', code: 'AB12CD' })?.startsWith('Oi ')).toBe(true);
  });

  test('the text is appended as an encoded query parameter', () => {
    expect(appendWhatsAppText('https://wa.me/5500999990000', 'Olá (cód. AB12CD)')).toBe('https://wa.me/5500999990000?text=Ol%C3%A1%20(c%C3%B3d.%20AB12CD)');
    expect(appendWhatsAppText('https://wa.me/5500999990000', undefined)).toBe('https://wa.me/5500999990000');
  });
});
