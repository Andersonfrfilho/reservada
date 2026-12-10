// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { barcodeFromLine, interleaved2of5 } from './boletoBarcode';
import { detectCardBrand, formatCardNumber, formatExpiry, isExpiryValid, isLuhnValid, maxDigitsOf } from './cardBrand';
import { cardFaceOf, issuerOf } from './cardIssuer';

describe('card number', () => {
  test('network by range, Elo and Hipercard before Visa and Mastercard', () => {
    expect(detectCardBrand('4111111111111111')).toBe('visa');
    expect(detectCardBrand('5555555555554444')).toBe('mastercard');
    expect(detectCardBrand('2221000000000009')).toBe('mastercard');
    expect(detectCardBrand('378282246310005')).toBe('amex');
    expect(detectCardBrand('6362970000457013')).toBe('elo');
    expect(detectCardBrand('5067000000000000')).toBe('elo');
    expect(detectCardBrand('4389350000000000')).toBe('elo');
    expect(detectCardBrand('6062825624254001')).toBe('hipercard');
    expect(detectCardBrand('9')).toBeUndefined();
  });
  test('grouping, expiry and the check digit', () => {
    expect(formatCardNumber('5162306219378829')).toBe('5162 3062 1937 8829');
    expect(formatCardNumber('378282246310005')).toBe('3782 822463 10005');
    expect(formatExpiry('3')).toBe('03');
    expect(formatExpiry('1229')).toBe('12/29');
    expect(isExpiryValid('12/29', new Date(2026, 11, 5))).toBe(true);
    expect(isExpiryValid('11/26', new Date(2026, 11, 5))).toBe(false);
    expect(isExpiryValid('13/29', new Date(2026, 11, 5))).toBe(false);
    expect(isLuhnValid('4111111111111111')).toBe(true);
    expect(isLuhnValid('4111111111111112')).toBe(false);
  });
  test('the issuing bank only from the local table; unknown = the network colors', () => {
    expect(issuerOf('5162301234567890')?.name).toBe('Nubank');
    expect(issuerOf('4111111111111111')).toBeUndefined();
    expect(cardFaceOf({ brand: 'visa', issuer: undefined }).colors[0]).toBe('#1a1f71');
    expect(cardFaceOf({ brand: undefined, issuer: undefined }).colors[0]).toBe('#3d4a52');
  });
});

describe('boleto bar code', () => {
  test('rebuilt from the line and drawn in Interleaved 2 of 5', () => {
    const line = '34191.79001 01043.510047 91020.150008 5 99990000100000';
    const code = barcodeFromLine(line);
    expect(code).toBe('34195999900001000001790001043510049102015000');
    expect(code).toHaveLength(44);
    const drawn = interleaved2of5(code ?? '');
    expect(drawn?.bars).toHaveLength(2 + 22 * 5 + 2);
    expect(drawn?.width).toBe(4 + 22 * 18 + 5);
    expect(barcodeFromLine('123')).toBeUndefined();
  });
});

describe('how many digits each network accepts', () => {
  test('16 for Visa, Mastercard, Elo and Hipercard; 15 for Amex; 14 for Diners; open only while the network is unknown', () => {
    expect([maxDigitsOf('visa'), maxDigitsOf('mastercard'), maxDigitsOf('elo'), maxDigitsOf('hipercard')]).toEqual([16, 16, 16, 16]);
    expect(maxDigitsOf('amex')).toBe(15);
    expect(maxDigitsOf('diners')).toBe(14);
    expect(maxDigitsOf(undefined)).toBe(19);
  });
});
