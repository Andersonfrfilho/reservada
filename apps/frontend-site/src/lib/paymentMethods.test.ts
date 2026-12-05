// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, it } from 'bun:test';

import type { StayQuoteView } from '../api/types';
import { effectivePaymentMethod, offeredPaymentMethods } from './paymentMethods';

const priced = (paymentMethods: readonly ('pix' | 'card' | 'boleto')[]): StayQuoteView => ({ status: 'priced', paymentMethods } as unknown as StayQuoteView);

describe('payment methods of the site form', () => {
  it('offers only what the quote offers, without boleto for a signed-in guest', () => {
    expect(offeredPaymentMethods({ quote: priced(['pix', 'card', 'boleto']), isBoletoAllowed: false })).toEqual(['pix', 'card']);
    expect(offeredPaymentMethods({ quote: undefined, isBoletoAllowed: true })).toEqual([]);
  });

  it('keeps the choice while offered and falls back to the first offered one otherwise', () => {
    expect(effectivePaymentMethod({ chosen: 'card', offered: ['pix', 'card'] })).toBe('card');
    expect(effectivePaymentMethod({ chosen: 'card', offered: ['pix'] })).toBe('pix');
    expect(effectivePaymentMethod({ chosen: '', offered: ['pix', 'card'] })).toBe('pix');
    expect(effectivePaymentMethod({ chosen: 'boleto', offered: [] })).toBeUndefined();
  });
});
