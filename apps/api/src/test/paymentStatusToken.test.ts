import { describe, expect, test } from 'bun:test';

import { buildPaymentLinkToken, buildPaymentStatusToken, isValidPaymentStatusToken, PAYMENT_LINK_MAXIMUM_TTL_SECONDS, PAYMENT_STATUS_TOKEN_TTL_SECONDS } from '@/modules/payments/paymentStatusToken';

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

describe('token do link de pagamento', () => {
  const now = new Date('2026-12-04T12:00:00Z');
  test('vale até o prazo da reserva e só para ela', () => {
    const holdExpiresAt = new Date('2026-12-06T12:00:00Z');
    const token = buildPaymentLinkToken({ secret, reservationId: 'res-1', holdExpiresAt, now }) ?? '';
    expect(token.split('.')[0]).toBe(String(holdExpiresAt.getTime() / 1000));
    expect(isValidPaymentStatusToken({ secret, reservationId: 'res-1', token, now: new Date('2026-12-06T11:59:00Z') })).toBe(true);
    expect(isValidPaymentStatusToken({ secret, reservationId: 'res-1', token, now: new Date('2026-12-06T12:00:05Z') })).toBe(false);
    expect(isValidPaymentStatusToken({ secret, reservationId: 'res-2', token, now })).toBe(false);
  });
  test('nunca passa de duas semanas e não existe sem prazo futuro', () => {
    const far = buildPaymentLinkToken({ secret, reservationId: 'res-1', holdExpiresAt: new Date('2027-06-01T00:00:00Z'), now }) ?? '';
    expect(Number(far.split('.')[0])).toBe(now.getTime() / 1000 + PAYMENT_LINK_MAXIMUM_TTL_SECONDS);
    expect(buildPaymentLinkToken({ secret, reservationId: 'res-1', holdExpiresAt: new Date('2026-12-04T11:00:00Z'), now })).toBeUndefined();
  });
});
