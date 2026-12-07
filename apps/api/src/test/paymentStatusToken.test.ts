import { describe, expect, test } from 'bun:test';

import { buildPaymentStatusToken, isValidPaymentStatusToken, PAYMENT_STATUS_TOKEN_TTL_SECONDS } from '@/modules/payments/paymentStatusToken';

const secret = 'x'.repeat(40);
describe('token do status do pagamento', () => {
  test('vale só para a reserva e o segredo que o emitiram', () => {
    const token = buildPaymentStatusToken({ secret, reservationId: 'res-1' });
    expect(isValidPaymentStatusToken({ secret, reservationId: 'res-1', token })).toBe(true);
    expect(isValidPaymentStatusToken({ secret, reservationId: 'res-2', token })).toBe(false);
    expect(isValidPaymentStatusToken({ secret: 'y'.repeat(40), reservationId: 'res-1', token })).toBe(false);
    expect(isValidPaymentStatusToken({ secret, reservationId: 'res-1', token: 'lixo' })).toBe(false);
  });
  test('expira', () => {
    const now = new Date('2026-12-04T12:00:00Z');
    const token = buildPaymentStatusToken({ secret, reservationId: 'res-1', now });
    const later = new Date(now.getTime() + (PAYMENT_STATUS_TOKEN_TTL_SECONDS + 5) * 1000);
    expect(isValidPaymentStatusToken({ secret, reservationId: 'res-1', token, now: later })).toBe(false);
  });
});
