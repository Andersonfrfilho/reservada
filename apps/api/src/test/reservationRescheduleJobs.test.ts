// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { addDaysToIso, readLocalClock } from '@/shared/time/dates';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, openGuestSession, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const TODAY = readLocalClock({ now: new Date(), timezone: 'America/Sao_Paulo' }).date;
const inDays = (days: number): string => addDaysToIso({ isoDate: TODAY, days });
const DAY_MILLISECONDS = 86_400_000;

let context: TestContext;
let tenantId = '';
let packageId = '';

beforeAll(async () => {
  context = await createTestContext();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
  const input = { category: 'lodging' as const, priceCents: 45_000, priceNote: '', includes: '', capacity: '6', notes: '', position: 0, isPaused: false };
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId, input: { ...input, name: 'Chalé troca com timers' } })).id;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('the guest moving the dates moves the timers measured from the check-in', () => {
  test('balance due date, charge and reminder follow the new check-in; the expiry timer stays', async () => {
    const phone = '00999914001';
    const cpf = buildValidCpf(940);
    const booking = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: 'resched-jobs-1',
      body: { kind: 'lodging', packageId, guestName: 'Hóspede Fictício', guestPhone: phone, guestEmail: null, checkIn: inDays(820), checkOut: inDays(822), guests: 2, notes: '', guestCpf: cpf, acceptsPrivacy: true },
    });
    expect(booking.status).toBe(201);
    const code = dataOf<{ code: string }>(booking.body).code;
    const [row] = await database.select().from(reservations).where(eq(reservations.code, code));
    const reservationId = row?.id ?? '';
    const balanceDueOn = inDays(813);
    await database.update(reservations).set({ status: 'confirmed', paymentTotalCents: 90_000, depositCents: 45_000, balanceCents: 45_000, balanceDueOn, paymentMethod: 'pix' }).where(eq(reservations.id, reservationId));
    const { scheduler, queue } = context.application.reservationJobs;
    const dueAt = new Date(`${balanceDueOn}T03:00:00Z`);
    const reminderAt = new Date(dueAt.getTime() - 3 * DAY_MILLISECONDS);
    await scheduler.schedule({ kind: 'charge_balance', tenantId, reservationId, runAt: dueAt });
    await scheduler.schedule({ kind: 'remind_balance', tenantId, reservationId, runAt: reminderAt });
    await scheduler.schedule({ kind: 'expire_hold', tenantId, reservationId, runAt: dueAt, suffix: 'first-hold' });

    const cookie = await openGuestSession({ context, slug: SLUG, phone, cpf, ip: 'resched-jobs-2' });
    const moved = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/guests/me/reservations/${code}/reschedule`, headers: { cookie }, ip: 'resched-jobs-3',
      body: { checkIn: inDays(825), checkOut: inDays(827) },
    });
    expect(moved.status).toBe(200);

    const [after] = await database.select().from(reservations).where(eq(reservations.id, reservationId));
    expect(after).toMatchObject({ checkIn: inDays(825), balanceDueOn: inDays(818) });
    const nextRun = new Map((await queue.listByReference({ type: 'reservation', id: reservationId })).map((job) => [job.kind, job.nextRunAt.getTime()]));
    expect(nextRun.get('charge_balance')).toBe(dueAt.getTime() + 5 * DAY_MILLISECONDS);
    expect(nextRun.get('remind_balance')).toBe(reminderAt.getTime() + 5 * DAY_MILLISECONDS);
    expect(nextRun.get('expire_hold')).toBe(dueAt.getTime());
  });
});
