// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { describeWeekendStay } from '@/shared/booking/packageBookingRules';
import { bookingRulesSchema } from '@/modules/catalog/packageDetails.schema';
import { stripMarkdownLinks } from '@/shared/text/stripMarkdownLinks';

const rules = (overrides: Record<string, unknown>) => bookingRulesSchema.parse({ startWeekdays: [5], nights: 2, checkInTime: '10:00', checkOutTime: '18:00', ...overrides });

describe('weekend stay line', () => {
  test('a Friday-to-Sunday stay reads the same on every package, with its own hours', () => {
    expect(describeWeekendStay(rules({}))).toBe('Fim de semana · sexta 10h a domingo 18h');
    expect(describeWeekendStay(rules({ checkInTime: '14:00', checkOutTime: '11:00' }))).toBe('Fim de semana · sexta 14h a domingo 11h');
  });

  test('other shapes get no weekend line', () => {
    expect(describeWeekendStay(rules({ nights: 1 }))).toBe('');
    expect(describeWeekendStay(rules({ startWeekdays: [4] }))).toBe('');
    expect(describeWeekendStay(rules({ startWeekdays: [] }))).toBe('');
  });
});

describe('links inside package notes', () => {
  test('the bot keeps only the label of a link to the site', () => {
    expect(stripMarkdownLinks('Conheça opções na [aba Eventos](/#eventos).')).toBe('Conheça opções na aba Eventos.');
    expect(stripMarkdownLinks('Veja o [casamento](/?pacote=casamento-completo#eventos) e o [cardápio](/cardapio).')).toBe('Veja o casamento e o cardápio.');
    expect(stripMarkdownLinks('Sem link.')).toBe('Sem link.');
  });
});
