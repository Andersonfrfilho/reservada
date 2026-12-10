// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { describeHistoryChanges, describeHistoryOrigin } from './historyChanges';

describe('history of a payment refunded or contested at the provider', () => {
  const metadata = { origin: 'stripe', eventId: 'evt_1', amountCents: 80000, changes: [{ field: 'payment', from: 'approved', to: 'refunded' }] };

  test('reads the payment status change and the amount in words', () => {
    const lines = describeHistoryChanges({ metadata, kind: 'lodging' });
    expect(lines[0]).toBe('Pagamento: Aprovado → Estornado');
    expect(lines[1]).toMatch(/^Valor: R\$\s?800,00$/);
  });

  test('a chargeback says so', () => {
    const lines = describeHistoryChanges({ metadata: { ...metadata, changes: [{ field: 'payment', from: 'approved', to: 'chargeback' }] }, kind: 'lodging' });
    expect(lines[0]).toBe('Pagamento: Aprovado → Contestado (chargeback)');
  });

  test('the origin is the provider, not a bare "Sistema"; old Asaas entries keep their name', () => {
    expect(describeHistoryOrigin({ metadata, actorName: null })).toBe('pela Stripe');
    expect(describeHistoryOrigin({ metadata: { ...metadata, origin: 'asaas' }, actorName: null })).toBe('pelo Asaas');
  });
});
