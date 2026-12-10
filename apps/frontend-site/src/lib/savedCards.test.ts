// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { SavedCard } from '../api/publicApi';
import { preselectedCardOf, savedCardExpiryOf, savedCardLabelOf } from './savedCards';

const card = (overrides: Partial<SavedCard>): SavedCard => ({ id: 'a', brand: 'visa', last4: '4242', expiryMonth: 7, expiryYear: 2030, isDefault: false, isExpired: false, ...overrides });

describe('saved cards on the site', () => {
  test('the default card comes selected; an expired default gives way to one that still works', () => {
    expect(preselectedCardOf([card({ id: 'a' }), card({ id: 'b', isDefault: true })])?.id).toBe('b');
    expect(preselectedCardOf([card({ id: 'a', isDefault: true, isExpired: true }), card({ id: 'b' })])?.id).toBe('b');
    expect(preselectedCardOf([card({ isExpired: true })])).toBeUndefined();
    expect(preselectedCardOf([])).toBeUndefined();
  });

  test('labels and expiry', () => {
    expect(savedCardLabelOf({ brand: 'mastercard' })).toBe('Mastercard');
    expect(savedCardLabelOf({ brand: 'jcb' })).toBe('JCB');
    expect(savedCardLabelOf({ brand: 'other' })).toBe('Cartão');
    expect(savedCardExpiryOf({ expiryMonth: 7, expiryYear: 2030 })).toEqual({ month: '07', year: '30' });
    expect(savedCardExpiryOf({ expiryMonth: 0, expiryYear: 0 })).toBeUndefined();
  });
});
