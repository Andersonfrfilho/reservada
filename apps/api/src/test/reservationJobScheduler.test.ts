// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';
import type { JobHandler } from '@adatechnology/job-queue-contracts';
import { createFakeClock, createInMemoryJobQueue } from '@adatechnology/job-queue-module/testing';

import { CLOSING_SURVIVOR_JOB_KINDS, RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import { buildReservationJobKey, createReservationJobScheduler } from '@/modules/shared/jobs/reservationJobScheduler';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const RESERVATION_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_RESERVATION_ID = '33333333-3333-4333-8333-333333333333';
const HOUR_MILLISECONDS = 3_600_000;

function build(handlers: Record<string, JobHandler> = {}) {
  const clock = createFakeClock(new Date('2034-01-10T12:00:00Z'));
  const queue = createInMemoryJobQueue({ clock, handlers });
  return { clock, queue, scheduler: createReservationJobScheduler(queue) };
}

describe('reservation job scheduler', () => {
  test('schedules by reservation reference with a deterministic key and ids only in the payload', async () => {
    const { clock, queue, scheduler } = build();
    await scheduler.schedule({ kind: RESERVATION_JOB_KIND.EXPIRE_HOLD, tenantId: TENANT_ID, reservationId: RESERVATION_ID, runAt: new Date(clock.now().getTime() + HOUR_MILLISECONDS) });
    const [job] = queue.all();
    expect(job?.reference).toEqual({ type: 'reservation', id: RESERVATION_ID });
    expect(job?.idempotencyKey).toBe(`expire_hold:${RESERVATION_ID}`);
    expect(job?.ownerRef).toBe(TENANT_ID);
    expect(job?.payload).toEqual({ tenantId: TENANT_ID, reservationId: RESERVATION_ID });
  });

  test('the suffix tells apart jobs of one kind; the same key never creates a second job', async () => {
    const { clock, queue, scheduler } = build();
    const runAt = new Date(clock.now().getTime() + HOUR_MILLISECONDS);
    const base = { tenantId: TENANT_ID, reservationId: RESERVATION_ID, runAt };
    await scheduler.schedule({ ...base, kind: RESERVATION_JOB_KIND.POST_SALE, suffix: 'checkin' });
    await scheduler.schedule({ ...base, kind: RESERVATION_JOB_KIND.POST_SALE, suffix: 'checkin' });
    await scheduler.schedule({ ...base, kind: RESERVATION_JOB_KIND.POST_SALE, suffix: 'checkout' });
    expect(queue.all().map((job) => job.idempotencyKey).sort()).toEqual([`post_sale:${RESERVATION_ID}:checkin`, `post_sale:${RESERVATION_ID}:checkout`]);
    expect(buildReservationJobKey({ kind: RESERVATION_JOB_KIND.CHARGE_BALANCE, reservationId: RESERVATION_ID })).toBe(`charge_balance:${RESERVATION_ID}`);
  });

  test('cancelling the reservation cancels every pending kind of that reservation and nothing else', async () => {
    const { clock, queue, scheduler } = build();
    const runAt = new Date(clock.now().getTime() + HOUR_MILLISECONDS);
    for (const kind of Object.values(RESERVATION_JOB_KIND)) await scheduler.schedule({ kind, tenantId: TENANT_ID, reservationId: RESERVATION_ID, runAt });
    await scheduler.schedule({ kind: RESERVATION_JOB_KIND.EXPIRE_HOLD, tenantId: TENANT_ID, reservationId: OTHER_RESERVATION_ID, runAt });
    // `cancel_charge` is born with the closing and survives it (it takes the charge off the provider); the NFS-e jobs survive too (received money still gets its note).
    expect(await scheduler.cancelPending({ reservationId: RESERVATION_ID })).toBe(Object.values(RESERVATION_JOB_KIND).length - CLOSING_SURVIVOR_JOB_KINDS.length);
    const closed = queue.all().filter((job) => job.reference.id === RESERVATION_ID);
    expect(closed.filter((job) => !CLOSING_SURVIVOR_JOB_KINDS.includes(job.kind as never)).every((job) => job.status === 'cancelled')).toBe(true);
    expect(closed.filter((job) => CLOSING_SURVIVOR_JOB_KINDS.includes(job.kind as never)).every((job) => job.status === 'pending')).toBe(true);
    const statusByReservation = queue.all().map((job) => `${job.reference.id}:${job.status}`);
    expect(statusByReservation).toContain(`${OTHER_RESERVATION_ID}:pending`);
  });

  test('shifting moves only the pending timers measured from the check-in, of that reservation, by the same days', async () => {
    const { clock, queue, scheduler } = build();
    const runAt = new Date(clock.now().getTime() + HOUR_MILLISECONDS);
    for (const kind of Object.values(RESERVATION_JOB_KIND)) await scheduler.schedule({ kind, tenantId: TENANT_ID, reservationId: RESERVATION_ID, runAt });
    await scheduler.schedule({ kind: RESERVATION_JOB_KIND.CHARGE_BALANCE, tenantId: TENANT_ID, reservationId: OTHER_RESERVATION_ID, runAt });
    expect(await scheduler.shiftCheckInDerived({ reservationId: RESERVATION_ID, days: 3 })).toBe(2);
    expect(await scheduler.shiftCheckInDerived({ reservationId: RESERVATION_ID, days: 0 })).toBe(0);
    const moved = new Map(queue.all().filter((job) => job.reference.id === RESERVATION_ID).map((job) => [job.kind, job.nextRunAt.getTime() - runAt.getTime()]));
    expect(moved.get('charge_balance')).toBe(3 * 86_400_000);
    expect(moved.get('remind_balance')).toBe(3 * 86_400_000);
    expect(moved.get('expire_hold')).toBe(0);
    expect(moved.get('post_sale')).toBe(0);
    expect(queue.all().find((job) => job.reference.id === OTHER_RESERVATION_ID)?.nextRunAt.getTime()).toBe(runAt.getTime());
  });

  test('a shifted timer never lands in the past', async () => {
    const { queue, scheduler } = build();
    const runAt = new Date(Date.now() + HOUR_MILLISECONDS);
    await scheduler.schedule({ kind: RESERVATION_JOB_KIND.CHARGE_BALANCE, tenantId: TENANT_ID, reservationId: RESERVATION_ID, runAt });
    const before = Date.now();
    expect(await scheduler.shiftCheckInDerived({ reservationId: RESERVATION_ID, days: -3 })).toBe(1);
    expect(queue.all()[0]?.nextRunAt.getTime()).toBeGreaterThanOrEqual(before);
  });

  test('cancelPending can keep some kinds alive', async () => {
    const { queue, scheduler } = build();
    const runAt = new Date(Date.now() + HOUR_MILLISECONDS);
    for (const kind of [RESERVATION_JOB_KIND.EXPIRE_HOLD, RESERVATION_JOB_KIND.CHARGE_BALANCE]) await scheduler.schedule({ kind, tenantId: TENANT_ID, reservationId: RESERVATION_ID, runAt });
    expect(await scheduler.cancelPending({ reservationId: RESERVATION_ID, keepKinds: [RESERVATION_JOB_KIND.EXPIRE_HOLD] })).toBe(1);
    expect(queue.all().map((job) => [job.kind, job.status])).toEqual([['expire_hold', 'pending'], ['charge_balance', 'cancelled']]);
  });

  test('a cancelled timer never runs when its time comes', async () => {
    const calls: string[] = [];
    const { clock, queue, scheduler } = build({ [RESERVATION_JOB_KIND.EXPIRE_HOLD]: async ({ job }) => { calls.push(job.reference.id); } });
    await scheduler.schedule({ kind: RESERVATION_JOB_KIND.EXPIRE_HOLD, tenantId: TENANT_ID, reservationId: RESERVATION_ID, runAt: new Date(clock.now().getTime() + HOUR_MILLISECONDS) });
    await scheduler.schedule({ kind: RESERVATION_JOB_KIND.EXPIRE_HOLD, tenantId: TENANT_ID, reservationId: OTHER_RESERVATION_ID, runAt: new Date(clock.now().getTime() + HOUR_MILLISECONDS) });
    await scheduler.cancelPending({ reservationId: RESERVATION_ID });
    clock.advanceMilliseconds(2 * HOUR_MILLISECONDS);
    await queue.runDue();
    expect(calls).toEqual([OTHER_RESERVATION_ID]);
  });
});
