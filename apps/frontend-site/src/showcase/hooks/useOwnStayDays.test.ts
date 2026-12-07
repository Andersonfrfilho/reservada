// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { GuestReservation } from '../../api/types';
import { ownStayDaysOf } from './useOwnStayDays';

function reservation(overrides: Partial<GuestReservation>): GuestReservation {
  return { code: 'RES-1', kind: 'lodging', status: 'confirmed', checkIn: '2027-01-08', checkOut: '2027-01-10', ...overrides } as GuestReservation;
}

describe('ownStayDaysOf', () => {
  test('covers the nights and leaves the departure day free', () => {
    expect([...ownStayDaysOf([reservation({})])]).toEqual(['2027-01-08', '2027-01-09']);
  });
  test('ignores cancelled, refused and table bookings', () => {
    expect(ownStayDaysOf([reservation({ status: 'cancelled' }), reservation({ status: 'refused' }), reservation({ kind: 'restaurant' })]).size).toBe(0);
  });
  test('a single-day event marks its day', () => {
    expect([...ownStayDaysOf([reservation({ kind: 'event', checkOut: null })])]).toEqual(['2027-01-08']);
  });
  test('open requests count too', () => {
    expect(ownStayDaysOf([reservation({ status: 'awaiting_payment' })]).size).toBe(2);
  });
});
