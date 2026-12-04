import { describe, expect, test } from 'bun:test';

import { dueAtShownOf } from '@/modules/payments/reservationPaymentState';
import type { StoredCharge } from '@adatechnology/payment-module';

const year = new Date('2027-12-05T23:59:00Z');
const hold = new Date('2026-12-05T14:00:00Z');
const charge = (overrides: Partial<StoredCharge>): StoredCharge => ({ purpose: 'deposit', kind: 'pix', dueAt: year, ...overrides } as StoredCharge);

describe('prazo mostrado ao hóspede', () => {
  test('Pix do sinal mostra o prazo da pré-reserva, não a validade de um ano do QR', () => {
    expect(dueAtShownOf(charge({}), hold)).toEqual(hold);
  });
  test('boleto, saldo e caução mantêm o prazo da própria cobrança', () => {
    expect(dueAtShownOf(charge({ kind: 'boleto' }), hold)).toEqual(year);
    expect(dueAtShownOf(charge({ purpose: 'balance' }), hold)).toEqual(year);
    expect(dueAtShownOf(charge({}), null)).toEqual(year);
  });
});
