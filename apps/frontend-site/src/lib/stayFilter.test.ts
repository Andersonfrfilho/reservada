// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { GuestReservation } from '../api/types';
import { countByFilter, isoDateAliases, matchesFilter, matchesQuery, normalizeSearch } from './stayFilter';

const item = (status: GuestReservation['status']): GuestReservation => ({ status }) as GuestReservation;

describe('stayFilter', () => {
  test('normalizes accents, case and spaces', () => {
    expect(normalizeSearch('  Mesa  no RESTAURANTÉ ')).toBe('mesa no restaurante');
  });
  test('filters by status group', () => {
    expect(matchesFilter('confirmed', 'upcoming')).toBe(true);
    expect(matchesFilter('awaiting_payment', 'awaiting')).toBe(true);
    expect(matchesFilter('confirmed', 'awaiting')).toBe(false);
    expect(matchesFilter('cancelled', 'history')).toBe(true);
    expect(matchesFilter('cancelled', 'upcoming')).toBe(false);
    expect(matchesFilter('cancelled', 'all')).toBe(true);
  });
  test('counts each group', () => {
    expect(countByFilter([item('confirmed'), item('awaiting_payment'), item('expired')])).toEqual({ all: 3, upcoming: 2, awaiting: 1, history: 1 });
  });
  test('every word must match, ignoring accents', () => {
    expect(matchesQuery('RES-AB12 Casa do Lago Confirmada', 'lago confirmada')).toBe(true);
    expect(matchesQuery('RES-AB12 Casa do Lago', 'res-ab12 mesa')).toBe(false);
    expect(matchesQuery('Pedido de hospedagem', '')).toBe(true);
  });
  test('dates answer to the day/month the guest types', () => {
    expect(matchesQuery(isoDateAliases('2026-12-15'), '15/12')).toBe(true);
    expect(isoDateAliases(null)).toBe('');
  });
});
