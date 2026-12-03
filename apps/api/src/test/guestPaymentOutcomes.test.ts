// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { Database } from '@/infra/database/connection';
import { loadGuestPaymentOutcomes } from '@/modules/payments/guestPaymentOutcomes';
import type { ReservationRow } from '@/modules/reservations/reservation.types';

type FoundCharge = { readonly reference: string; readonly status: string };

function rowOf(params: { readonly id: string; readonly status: string; readonly paymentMethod: string | null }): ReservationRow {
  return { ...params, tenantId: 'tenant-1' } as unknown as ReservationRow;
}

// A stand-in for the query builder: counts how many queries the list makes and answers (or fails) the select.
function fakeDatabase(params: { readonly found?: readonly FoundCharge[]; readonly isFailing?: boolean; readonly calls: { count: number } }): Database {
  const where = async (): Promise<readonly FoundCharge[]> => {
    params.calls.count += 1;
    if (params.isFailing === true) throw new Error('connection reset');
    return params.found ?? [];
  };
  return { select: () => ({ from: () => ({ where }) }) } as unknown as Database;
}

describe('loadGuestPaymentOutcomes: the guest list reads every charge in one query', () => {
  const rows = [
    rowOf({ id: 'a', status: 'confirmed', paymentMethod: 'pix' }),
    rowOf({ id: 'b', status: 'payment_confirming', paymentMethod: 'card' }),
    rowOf({ id: 'c', status: 'confirmed', paymentMethod: 'pix' }),
    rowOf({ id: 'd', status: 'pending', paymentMethod: null }),
  ];

  test('one query for the whole list, and each reservation gets its own outcome', async () => {
    const calls = { count: 0 };
    const found = [{ reference: 'reservation:a', status: 'approved' }, { reference: 'reservation:b', status: 'refunded' }, { reference: 'reservation:b', status: 'pending' }];
    const outcomes = await loadGuestPaymentOutcomes({ database: fakeDatabase({ found, calls }), rows });
    expect(calls.count).toBe(1);
    expect(outcomes.get('a')).toBe('received');
    expect(outcomes.get('b')).toBe('issue');
    expect(outcomes.get('c')).toBeNull();
    expect(outcomes.has('d')).toBe(false);
  });

  test('a list without a prepaid hold makes no query', async () => {
    const calls = { count: 0 };
    await loadGuestPaymentOutcomes({ database: fakeDatabase({ calls }), rows: rows.slice(3) });
    expect(calls.count).toBe(0);
  });

  test('a failed read is unknown, never "nothing was paid"', async () => {
    const calls = { count: 0 };
    const outcomes = await loadGuestPaymentOutcomes({ database: fakeDatabase({ isFailing: true, calls }), rows });
    expect(outcomes.get('a')).toBe('unknown');
    expect(outcomes.get('c')).toBe('unknown');
  });
});
