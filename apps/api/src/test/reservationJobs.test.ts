// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { randomUUID } from 'node:crypto';

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { buildJobExhaustedNotice } from '@/modules/notification/staffNotificationEvents';
import type { NotifyStaffParams } from '@/modules/notification/staffNotifier';
import { CLOSING_SURVIVOR_JOB_KINDS, RESERVATION_JOB_KIND } from '@/modules/shared/jobs/reservationJob.constant';
import { createReservationJobQueue } from '@/modules/shared/jobs/reservationJobQueue';

import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const HOUR_MILLISECONDS = 3_600_000;
const KINDS = Object.values(RESERVATION_JOB_KIND);
// A closed reservation keeps `cancel_charge` (born with the closing, takes the charge off the provider) and the NFS-e jobs (money already received still gets its note).
const STATUSES_AFTER_CLOSING = KINDS.map((kind) => (CLOSING_SURVIVOR_JOB_KINDS.includes(kind) ? 'pending' : 'cancelled')).sort();

let context: TestContext;
let ownerToken = '';
let ownerId = '';
let tenantId = '';
let packageId = '';
let counter = 0;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
  ownerId = (await context.application.services.staffUsersService.list(tenantId))[0]?.id ?? '';
  const input = { category: 'lodging', priceCents: 40_000, priceNote: '', includes: '', capacity: '4', notes: '', position: 0, isPaused: false } as const;
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId, input: { ...input, name: 'Chalé Jobs' } })).id;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

async function insertPendingReservation(): Promise<string> {
  counter += 1;
  const day = String(counter).padStart(2, '0');
  const [row] = await database.insert(reservations).values({
    tenantId, code: `J${randomUUID().slice(0, 8)}`, channel: 'site', kind: 'lodging', packageId, guestName: 'Rita Alves',
    guestPhone: `00977${String(counter).padStart(6, '0')}`, checkIn: `2034-06-${day}`, checkOut: `2034-06-${day}`, guests: 2, adults: 2, status: 'pending',
  }).returning({ id: reservations.id });
  return row?.id ?? '';
}

async function scheduleAllKinds(reservationId: string): Promise<void> {
  const { scheduler } = context.application.reservationJobs;
  const runAt = new Date(Date.now() + HOUR_MILLISECONDS);
  for (const kind of Object.values(RESERVATION_JOB_KIND)) await scheduler.schedule({ kind, tenantId, reservationId, runAt });
}

async function jobStatuses(reservationId: string): Promise<string[]> {
  const jobs = await context.application.reservationJobs.queue.listByReference({ type: 'reservation', id: reservationId });
  // The queue lists a reference's jobs in no fixed order: sorted, the comparison checks the statuses, not the order they came back in.
  return jobs.map((job) => job.status).sort();
}

describe('reservation timers on the SDK job queue (Postgres)', () => {
  test('scheduling twice with the same key keeps one job in the job_queue schema', async () => {
    const reservationId = await insertPendingReservation();
    await scheduleAllKinds(reservationId);
    await scheduleAllKinds(reservationId);
    expect(await jobStatuses(reservationId)).toEqual(Array(KINDS.length).fill('pending'));
  });

  test.each(['cancelled', 'refused'] as const)('%s through the panel route cancels the pending timers', async (status) => {
    const reservationId = await insertPendingReservation();
    await scheduleAllKinds(reservationId);
    const response = await context.request({ method: 'POST', path: `/v1/reservations/${reservationId}/status`, token: ownerToken, body: { status, note: '' } });
    expect(response.status).toBe(200);
    expect(await jobStatuses(reservationId)).toEqual(STATUSES_AFTER_CLOSING);
  });

  test('expired cancels the pending timers too, and leaves other reservations alone', async () => {
    const reservationId = await insertPendingReservation();
    const otherId = await insertPendingReservation();
    await scheduleAllKinds(reservationId);
    await scheduleAllKinds(otherId);
    await context.application.services.reservationsService.setStatus({ tenantId, reservationId, status: 'expired', note: '', actorId: ownerId, ip: '127.0.0.1' });
    expect(await jobStatuses(reservationId)).toEqual(STATUSES_AFTER_CLOSING);
    expect(await jobStatuses(otherId)).toEqual(Array(KINDS.length).fill('pending'));
  });

  test('a status that keeps the reservation alive does not touch its timers', async () => {
    const reservationId = await insertPendingReservation();
    await scheduleAllKinds(reservationId);
    await context.application.services.reservationsService.setStatus({ tenantId, reservationId, status: 'confirmed', note: '', actorId: ownerId, ip: '127.0.0.1' });
    expect(await jobStatuses(reservationId)).toEqual(Array(KINDS.length).fill('pending'));
  });

  test('a failure after the timers are cancelled rolls back the status and the cancellation together', async () => {
    const reservationId = await insertPendingReservation();
    await scheduleAllKinds(reservationId);
    const service = context.application.services.reservationsService;
    const realScheduler = service.jobScheduler;
    service.jobScheduler = {
      schedule: (params, options) => (realScheduler as NonNullable<typeof realScheduler>).schedule(params, options),
      shiftCheckInDerived: (params, options) => (realScheduler as NonNullable<typeof realScheduler>).shiftCheckInDerived(params, options),
      cancelPending: async (params, options) => {
        await (realScheduler as NonNullable<typeof realScheduler>).cancelPending(params, options);
        throw new Error('forced failure after cancelPending');
      },
    };
    try {
      await expect(service.setStatus({ tenantId, reservationId, status: 'cancelled', note: '', actorId: ownerId, ip: '127.0.0.1' })).rejects.toThrow('forced failure');
    } finally {
      service.jobScheduler = realScheduler as NonNullable<typeof realScheduler>;
    }
    const [row] = await database.select({ status: reservations.status }).from(reservations).where(eq(reservations.id, reservationId));
    expect(row?.status).toBe('pending');
    expect(await jobStatuses(reservationId)).toEqual(Array(KINDS.length).fill('pending'));
  });

  test('a rollback of the host transaction leaves no timer behind', async () => {
    const reservationId = await insertPendingReservation();
    const { scheduler } = context.application.reservationJobs;
    await database.transaction(async (transaction) => {
      await scheduler.schedule({ kind: RESERVATION_JOB_KIND.EXPIRE_HOLD, tenantId, reservationId, runAt: new Date(Date.now() + HOUR_MILLISECONDS) }, { transaction });
      transaction.rollback();
    }).catch(() => undefined);
    expect(await jobStatuses(reservationId)).toEqual([]);
  });

  test('a kind without a handler ends failed and alerts the team, with ids only', async () => {
    const reservationId = await insertPendingReservation();
    const notices: NotifyStaffParams[] = [];
    const jobs = createReservationJobQueue({ database, notifyStaff: async (notice) => { notices.push(notice); } });
    await jobs.scheduler.schedule({ kind: RESERVATION_JOB_KIND.CHARGE_BALANCE, tenantId, reservationId, runAt: new Date(Date.now() - 1_000) });
    await jobs.worker.runOnce();
    expect(await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.id, reservationId))).toHaveLength(1);
    const [job] = await jobs.queue.listByReference({ type: 'reservation', id: reservationId });
    expect(job?.status).toBe('failed');
    expect(notices).toHaveLength(1);
    expect(notices[0]).toEqual(buildJobExhaustedNotice({ tenantId, jobId: job?.id ?? '' }));
    expect(JSON.stringify(notices[0])).not.toContain('Rita');
  });
});
