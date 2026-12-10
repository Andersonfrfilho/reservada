// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import type { GuestOrder, GuestReservation } from '../api/types';

export type CategoryId = 'lodging' | 'restaurant' | 'event' | 'orders';

export const CATEGORY_IDS: readonly CategoryId[] = ['lodging', 'restaurant', 'event', 'orders'];
const RESERVATION_CATEGORIES = ['lodging', 'restaurant', 'event'] as const;

// Orders that belong to a stay on the list show inside its card; the others (dishes ordered alone) form their own group.
export function looseOrdersOf(orders: readonly GuestOrder[], items: readonly GuestReservation[]): readonly GuestOrder[] {
  const listed = new Set(items.map((item) => item.code));
  return orders.filter((order) => order.reservationCode === null || !listed.has(order.reservationCode));
}

export function countByCategory(items: readonly GuestReservation[], looseOrderCount: number): Record<CategoryId, number> {
  return {
    lodging: items.filter((item) => item.kind === 'lodging').length,
    restaurant: items.filter((item) => item.kind === 'restaurant').length,
    event: items.filter((item) => item.kind === 'event').length,
    orders: looseOrderCount,
  };
}

// Reservations grouped in a fixed order (stays, tables, events); empty groups are left out.
export function groupByCategory(items: readonly GuestReservation[]): readonly { readonly id: CategoryId; readonly items: readonly GuestReservation[] }[] {
  return RESERVATION_CATEGORIES.map((id) => ({ id, items: items.filter((item) => item.kind === id) })).filter((group) => group.items.length > 0);
}
