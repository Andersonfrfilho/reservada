import { describe, expect, it } from 'bun:test';

import { maskTakerDocument } from './takerDocumentMask';

describe('maskTakerDocument', () => {
  it('formats a CPF while typing', () => {
    expect(maskTakerDocument('123')).toBe('123');
    expect(maskTakerDocument('1234')).toBe('123.4');
    expect(maskTakerDocument('12345678901')).toBe('123.456.789-01');
  });
  it('switches to CNPJ after 11 characters and caps at 14', () => {
    expect(maskTakerDocument('123456789012')).toBe('12.345.678/9012');
    expect(maskTakerDocument('12345678901234567')).toBe('12.345.678/9012-34');
  });
  it('accepts an already formatted value', () => {
    expect(maskTakerDocument('123.456.789-01')).toBe('123.456.789-01');
  });
});
