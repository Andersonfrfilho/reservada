// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import type { TimelineBlockRow, TimelineReservationRow } from '@/api/reservationTimelineApi';

import { blockToItem, reservationIdOfItem, reservationToItem, statusOfReservation, timelineToItems, TIMELINE_STATUS } from './timelineMapping';

const BASE: TimelineReservationRow = {
  reservationId: 'r1', resourceId: 'u1', code: 'AB12CD', guestName: 'Rita Alves', status: 'confirmed', channel: 'site',
  externalSource: null, start: '2036-12-10', end: '2036-12-12', holdExpiresAt: null,
};

describe('reservation to bar', () => {
  test('status: hold, confirmed and portal', () => {
    expect(statusOfReservation({ status: 'awaiting_payment', channel: 'site' })).toBe(TIMELINE_STATUS.HOLD);
    expect(statusOfReservation({ status: 'awaiting_payment', channel: 'ota' })).toBe(TIMELINE_STATUS.HOLD);
    expect(statusOfReservation({ status: 'confirmed', channel: 'whatsapp' })).toBe(TIMELINE_STATUS.CONFIRMED);
    expect(statusOfReservation({ status: 'confirmed', channel: 'ota' })).toBe(TIMELINE_STATUS.PORTAL);
  });

  test('a hold carries the countdown and is tentative; a confirmed one has neither', () => {
    const hold = reservationToItem({ ...BASE, status: 'awaiting_payment', holdExpiresAt: '2036-12-01T15:00:00.000Z' });
    expect(hold).toMatchObject({ status: 'hold', countdownUntil: '2036-12-01T15:00:00.000Z', isTentative: true, id: 'r1:u1', label: 'AB12CD' });
    const confirmed = reservationToItem(BASE);
    expect(confirmed.countdownUntil).toBeUndefined();
    expect(confirmed.isTentative).toBeUndefined();
  });

  test('the tooltip names the guest, the nights (last night, not the exclusive end) and the situation', () => {
    expect(reservationToItem(BASE).tooltip).toBe('AB12CD · Rita Alves · 10/12 a 11/12 · Reserva confirmada');
    expect(reservationToItem({ ...BASE, end: '2036-12-11' }).tooltip).toContain('· 10/12 ·');
    expect(reservationToItem({ ...BASE, channel: 'ota', externalSource: 'portal-teste' }).tooltip).toContain('Reserva de portal (portal-teste)');
  });

  test('a block becomes a blocked bar without a reservation id; items keep the reservation id recoverable', () => {
    const block: TimelineBlockRow = { id: 'b1:u1', resourceId: 'u1', label: 'Manutenção', start: '2036-12-18', end: '2036-12-20' };
    expect(blockToItem(block)).toMatchObject({ status: 'blocked', id: 'block:b1:u1', label: 'Manutenção' });
    expect(reservationIdOfItem('block:b1:u1')).toBeUndefined();
    expect(reservationIdOfItem('r1:u1')).toBe('r1');
  });

  test('items put reservations before blocks', () => {
    const items = timelineToItems({
      resources: [], reservations: [BASE], markers: [],
      blocks: [{ id: 'b1:u1', resourceId: 'u1', label: 'Manutenção', start: '2036-12-18', end: '2036-12-20' }],
    });
    expect(items.map((item) => item.status)).toEqual(['confirmed', 'blocked']);
  });
});
