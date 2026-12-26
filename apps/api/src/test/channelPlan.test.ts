// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createFakeClock, createInMemoryJobQueue } from '@adatechnology/job-queue-module/testing';
import { describe, expect, test } from 'bun:test';

import { createChannelPushScheduler } from '@/modules/channels/channelPushScheduler';
import { nextPushWindow, planBookingSync, type KnownChannelBooking } from '@adatechnology/channel-sync-module';

import { portalBooking } from './fakeChannelPort';

const TENANT_ID = '00000000-0000-4000-8000-000000000001';
const CONNECTION_ID = '22222222-2222-4222-8222-222222222222';
const KNOWN: KnownChannelBooking = { externalBookingId: 'A', status: 'active', checkIn: '2037-03-04', checkOut: '2037-03-07', externalRoomId: '1001' };

describe('planBookingSync', () => {
  test('unknown confirmed creates; the same input after applying it creates nothing', () => {
    const booking = portalBooking({ externalBookingId: 'A' });
    expect(planBookingSync({ external: [booking], known: [] }).map((action) => action.kind)).toEqual(['create']);
    expect(planBookingSync({ external: [booking], known: [KNOWN] }).map((action) => action.kind)).toEqual(['ignore']);
  });

  test('moved dates or room update; cancelled cancels once; blocked, pending and locally cancelled never create', () => {
    expect(planBookingSync({ external: [portalBooking({ externalBookingId: 'A', checkOut: '2037-03-08' })], known: [KNOWN] })[0]?.kind).toBe('update');
    const cancelled = portalBooking({ externalBookingId: 'A', status: 'cancelled' });
    expect(planBookingSync({ external: [cancelled], known: [KNOWN] })[0]?.kind).toBe('cancel');
    expect(planBookingSync({ external: [cancelled], known: [{ ...KNOWN, status: 'cancelled' }] })[0]).toMatchObject({ kind: 'ignore', reason: 'already_cancelled' });
    expect(planBookingSync({ external: [portalBooking({ externalBookingId: 'B', status: 'blocked' }), portalBooking({ externalBookingId: 'C', status: 'pending' })], known: [] }).map((action) => action.kind)).toEqual(['ignore', 'ignore']);
    expect(planBookingSync({ external: [portalBooking({ externalBookingId: 'A' })], known: [{ ...KNOWN, status: 'cancelled' }] })[0]).toMatchObject({ kind: 'ignore', reason: 'cancelled_locally' });
  });
});

describe('push coalescing', () => {
  test('every change of one minute shares one bucket and the job runs when it closes', () => {
    const first = nextPushWindow({ now: new Date('2037-01-01T10:00:05Z'), windowSeconds: 60 });
    expect(nextPushWindow({ now: new Date('2037-01-01T10:00:59Z'), windowSeconds: 60 }).bucket).toBe(first.bucket);
    expect(nextPushWindow({ now: new Date('2037-01-01T10:01:00Z'), windowSeconds: 60 }).bucket).toBe(first.bucket + 1);
    expect(first.runAt.toISOString()).toBe('2037-01-01T10:01:00.000Z');
  });

  test('two requests in the same minute make ONE job; the next minute makes another', async () => {
    const queue = createInMemoryJobQueue({ clock: createFakeClock(new Date('2037-01-01T10:00:00Z')), handlers: {} });
    const scheduler = createChannelPushScheduler(queue);
    await scheduler.schedulePush({ tenantId: TENANT_ID, connectionId: CONNECTION_ID, now: new Date('2037-01-01T10:00:05Z') });
    await scheduler.schedulePush({ tenantId: TENANT_ID, connectionId: CONNECTION_ID, now: new Date('2037-01-01T10:00:50Z') });
    expect(queue.all()).toHaveLength(1);
    expect(queue.all()[0]).toMatchObject({ kind: 'channel_push', ownerRef: TENANT_ID });
    await scheduler.schedulePush({ tenantId: TENANT_ID, connectionId: CONNECTION_ID, now: new Date('2037-01-01T10:01:10Z') });
    expect(queue.all()).toHaveLength(2);
    // Another property of the same company, in the same minute, has its own job.
    await scheduler.schedulePush({ tenantId: TENANT_ID, connectionId: '33333333-3333-4333-8333-333333333333', now: new Date('2037-01-01T10:01:10Z') });
    expect(queue.all()).toHaveLength(3);
  });
});
