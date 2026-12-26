// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { ProductIntegration } from '@/api/integrationsApi';

import { countDivergences, describeDivergences, describePortalStatus, describePushState } from './integrationsLabels';

const product = (overrides: Partial<ProductIntegration> = {}): ProductIntegration => ({
  packageId: 'p1', name: 'Chalé', room: { id: '1', name: 'Quarto', propertyId: 500_001 }, lastPush: { state: 'ok', at: null }, priceMismatchCount: 0, unpricedArrivalCount: 0,
  portals: { booking_com: { state: 'no_bookings_yet', lastBookingAt: null }, airbnb: { state: 'receiving', lastBookingAt: '2026-03-12T15:00:00.000Z' }, expedia: { state: 'not_linked', lastBookingAt: null }, despegar: { state: 'no_bookings_yet', lastBookingAt: null } },
  ...overrides,
});

describe('portal pills', () => {
  test('receiving is green and names the last booking day', () => {
    const pill = describePortalStatus({ state: 'receiving', lastBookingAt: '2026-03-12T15:00:00.000Z' });
    expect(pill).toMatchObject({ tone: 'green', label: 'Recebendo' });
    expect(pill.tooltip).toContain('Última reserva em 12/03/2026');
  });

  test('no bookings yet is gray and says so', () => {
    expect(describePortalStatus({ state: 'no_bookings_yet', lastBookingAt: null })).toMatchObject({ tone: 'gray', tooltip: 'Sem reservas ainda' });
  });

  test('not linked is amber and says the product is not on Beds24', () => {
    expect(describePortalStatus({ state: 'not_linked', lastBookingAt: null })).toMatchObject({ tone: 'amber', tooltip: 'Produto não ligado à Beds24' });
  });
});

describe('send and divergences', () => {
  test('an error in the last send is red', () => {
    expect(describePushState(product({ lastPush: { state: 'error', at: null } }))).toEqual({ tone: 'red', label: 'Com erro' });
  });

  test('divergences add up and read in plain words', () => {
    const item = product({ priceMismatchCount: 2, unpricedArrivalCount: 1 });
    expect(countDivergences(item)).toBe(3);
    expect(describeDivergences(item)).toBe('2 entradas com preço diferente · 1 entrada fechada sem preço');
    expect(describeDivergences(product())).toBe('Sem divergências');
  });
});
