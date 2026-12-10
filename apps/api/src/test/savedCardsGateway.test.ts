// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { CardPaymentService } from '@/modules/payments/cardPayment/cardPayment.service';

// Only the listing is exercised: no database, no provider.
const listed: Array<Record<string, unknown>> = [];
const savedCards = { listCards: async (scope: Record<string, unknown>) => { listed.push(scope); return []; } };
const serviceOf = (active: string | undefined) => new CardPaymentService({ savedCards, ...(active ? { cardProviderOf: async () => active } : {}) } as never);
const scope = { tenantId: 'tenant-1', guestAccountId: 'guest-1' };

describe('saved cards follow the gateway that takes the card today', () => {
  test('without a named gateway only the current one is listed', async () => {
    listed.length = 0;
    await serviceOf('asaas').listCards(scope);
    expect(listed[0]).toMatchObject({ provider: 'asaas' });
  });

  test('a named gateway wins (the form asks for the one it can charge)', async () => {
    listed.length = 0;
    await serviceOf('asaas').listCards({ ...scope, provider: 'stripe' });
    expect(listed[0]).toMatchObject({ provider: 'stripe' });
  });

  test('with nothing known, every card is listed as before', async () => {
    listed.length = 0;
    await serviceOf(undefined).listCards(scope);
    expect('provider' in (listed[0] ?? {})).toBe(false);
  });
});
