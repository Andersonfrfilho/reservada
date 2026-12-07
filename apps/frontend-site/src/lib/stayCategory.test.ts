// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { GuestOrder, GuestReservation } from '../api/types';
import { countByCategory, groupByCategory, looseOrdersOf } from './stayCategory';

const stay = (code: string, kind: GuestReservation['kind']): GuestReservation => ({ code, kind }) as GuestReservation;
const order = (code: string, reservationCode: string | null): GuestOrder => ({ code, reservationCode }) as GuestOrder;

describe('stayCategory', () => {
  test('groups in a fixed order and drops empty groups', () => {
    const groups = groupByCategory([stay('C', 'event'), stay('A', 'lodging'), stay('B', 'restaurant'), stay('D', 'lodging')]);
    expect(groups.map((group) => group.id)).toEqual(['lodging', 'restaurant', 'event']);
    expect(groups[0]?.items.map((item) => item.code)).toEqual(['A', 'D']);
    expect(groupByCategory([stay('B', 'restaurant')]).map((group) => group.id)).toEqual(['restaurant']);
    expect(groupByCategory([])).toEqual([]);
  });
  test('counts each category, with the loose orders as their own', () => {
    expect(countByCategory([stay('A', 'lodging'), stay('B', 'restaurant'), stay('C', 'restaurant')], 2)).toEqual({ lodging: 1, restaurant: 2, event: 0, orders: 2 });
  });
  test('orders of a listed stay stay inside it; the rest are loose', () => {
    const loose = looseOrdersOf([order('P1', 'A'), order('P2', null), order('P3', 'Z')], [stay('A', 'lodging')]);
    expect(loose.map((entry) => entry.code)).toEqual(['P2', 'P3']);
  });
});
