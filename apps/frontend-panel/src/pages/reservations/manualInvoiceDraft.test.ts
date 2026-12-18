// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { balanceOf, canSubmitManual, createDraftItem, describeInvoiceItem, isDraftValid, lineCents, mapManualErrors, maskUnitInput, validateTakerDocument, toApiItems, totalCents, unitCentsOf, validateItem, type DraftItem } from './manualInvoiceDraft';

const item = (overrides: Partial<DraftItem> = {}): DraftItem => ({ ...createDraftItem({ key: 'a', description: 'Hospedagem', unitCents: 10000 }), ...overrides });

describe('money', () => {
  test('masked reais become whole cents', () => {
    expect(unitCentsOf(item({ unitMasked: 'R$ 1.234,56' }))).toBe(123456);
    expect(unitCentsOf(item({ unitMasked: '' }))).toBe(0);
  });
  test('line and total', () => {
    expect(lineCents(item({ quantity: 3, unitMasked: 'R$ 10,05' }))).toBe(3015);
    expect(totalCents([item({ quantity: 2 }), item({ key: 'b', unitMasked: 'R$ 0,50' })])).toBe(20050);
  });
  test('balance never goes below zero', () => {
    expect(balanceOf({ reservationValueCents: 50000, invoicedCents: 20000 })).toBe(30000);
    expect(balanceOf({ reservationValueCents: 1000, invoicedCents: 5000 })).toBe(0);
  });
});

describe('validation', () => {
  test('description and unit limits', () => {
    expect(validateItem(item({ description: 'a' })).description).toBeDefined();
    expect(validateItem(item({ description: 'x'.repeat(121) })).description).toBeDefined();
    expect(validateItem(item({ unitMasked: '' })).unit).toBeDefined();
    expect(validateItem(item())).toEqual({});
  });
  test('item count and quantity limits', () => {
    expect(isDraftValid([])).toBe(false);
    expect(isDraftValid(Array.from({ length: 20 }, (_, index) => item({ key: String(index) })))).toBe(true);
    expect(isDraftValid(Array.from({ length: 21 }, (_, index) => item({ key: String(index) })))).toBe(false);
    expect(isDraftValid([item({ quantity: 1000 })])).toBe(false);
  });
  test('real notes need confirmation', () => {
    const base = { canIssue: true, items: [item()] };
    expect(canSubmitManual({ ...base, environment: 'homologacao', isRealConfirmed: false })).toBe(true);
    expect(canSubmitManual({ ...base, environment: 'producao', isRealConfirmed: false })).toBe(false);
    expect(canSubmitManual({ ...base, environment: 'producao', isRealConfirmed: true })).toBe(true);
    expect(canSubmitManual({ ...base, canIssue: false, environment: 'homologacao', isRealConfirmed: true })).toBe(false);
  });
});

describe('payload and labels', () => {
  test('api items are trimmed whole cents', () => {
    expect(toApiItems([item({ description: '  Café  ', quantity: 2, unitMasked: 'R$ 10,00' })])).toEqual([{ description: 'Café', quantity: 2, unitCents: 1000 }]);
  });
  test('item line', () => {
    expect(describeInvoiceItem({ description: 'Café da manhã', quantity: 2, unitCents: 1000 }).replace(/\s/gu, ' ')).toBe('2 x Café da manhã (R$ 10,00)');
  });
  test('server errors land on their field', () => {
    expect(mapManualErrors({ takerDocument: 'CPF inválido', 'items.1.unitCents': 'Valor', other: 'x' })).toEqual({ taker: 'CPF inválido', items: { 1: { unit: 'Valor' } }, general: 'x' });
  });
});

describe('client-side limits', () => {
  test('taker document is empty, 11 or 14 digits', () => {
    expect(validateTakerDocument('')).toBeUndefined();
    expect(validateTakerDocument('123.456.789-01')).toBeUndefined();
    expect(validateTakerDocument('12.345.678/0001-95')).toBeUndefined();
    expect(validateTakerDocument('123')).toBeDefined();
    expect(validateTakerDocument('1234567890123')).toBeDefined();
  });
  test('invalid taker document blocks submit', () => {
    const base = { canIssue: true, environment: 'homologacao', isRealConfirmed: false, items: [item()] };
    expect(canSubmitManual({ ...base, takerDocument: '123' })).toBe(false);
    expect(canSubmitManual({ ...base, takerDocument: '' })).toBe(true);
  });
  test('unit value is capped at R$ 1.000.000,00', () => {
    expect(unitCentsOf(item({ unitMasked: maskUnitInput('100000000') }))).toBe(100000000);
    expect(unitCentsOf(item({ unitMasked: maskUnitInput('1000000000') }))).toBe(100000000);
    expect(validateItem(item({ unitMasked: 'R$ 1.000.000,01' })).unit).toBeDefined();
  });
});
