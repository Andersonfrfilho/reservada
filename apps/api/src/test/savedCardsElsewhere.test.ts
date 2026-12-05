// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { CardPaymentService } from '@/modules/payments/cardPayment/cardPayment.service';

type Dependencies = ConstructorParameters<typeof CardPaymentService>[0];

const SAVED = [{ id: 'card-1', brand: 'visa', last4: '4242', expiryMonth: 12, expiryYear: 2030, isDefault: true, isExpired: false }];

function serviceWith(isCardElsewhere: boolean | undefined): { readonly service: CardPaymentService; readonly calls: () => number } {
  let listed = 0;
  const savedCards = { listCards: async () => { listed += 1; return SAVED; } } as unknown as Dependencies['savedCards'];
  const service = new CardPaymentService({
    database: {} as Dependencies['database'],
    charges: {} as Dependencies['charges'],
    savedCards,
    loadProviderConfig: async () => undefined,
    isCardElsewhere: isCardElsewhere === undefined ? undefined : async () => isCardElsewhere,
  });
  return { service, calls: () => listed };
}

describe('cards saved with Asaas when the company charges cards through Stripe', () => {
  test('are not offered: the list is empty and the saved cards are not even read', async () => {
    const { service, calls } = serviceWith(true);
    expect(await service.listCards({ tenantId: 't', guestAccountId: 'g' })).toEqual([]);
    expect(calls()).toBe(0);
  });

  test('stay listed while cards go through Asaas', async () => {
    for (const elsewhere of [false, undefined]) {
      const { service } = serviceWith(elsewhere);
      expect(await service.listCards({ tenantId: 't', guestAccountId: 'g' })).toHaveLength(1);
    }
  });
});
