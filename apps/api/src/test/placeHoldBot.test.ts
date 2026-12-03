// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { parsePackageDetails } from '@/modules/catalog/packageDetails.schema';
import { PackagesService } from '@/modules/catalog/packages.service';

import { bodiesOf, createChatOpener } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken = '';
let packageId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009952' });

async function reserveThroughTheBot(): Promise<string> {
  const chat = openChat();
  await chat.text('oi');
  await chat.tap('lodging_packages', 'list');
  await chat.text('11/12');
  await chat.text('12/12');
  await chat.tap('2', 'list');
  await chat.tap('0', 'list');
  await chat.tap(packageId, 'list');
  await chat.tap('reserve');
  await chat.tap('casal', 'list');
  await chat.tap('profile');
  await chat.tap('skip');
  await chat.tap('skip');
  await chat.tap('no');
  return bodiesOf(await chat.tap('confirm'));
}

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId: tenant?.id ?? '', input: {
    category: 'lodging', name: 'Chalé do robô com sinal', priceCents: 210_000, priceNote: 'fim de semana', includes: 'Café da manhã', capacity: 'até 4 pessoas',
    notes: '', position: 98, isPaused: false,
    details: parsePackageDetails({
      booking: { startWeekdays: [5], nights: 2, checkInTime: '14:00', checkOutTime: '11:00', maxGuests: 4 },
      pricing: { mode: 'profile', profiles: [{ key: 'casal', label: 'Casal', priceCents: 210_000 }] },
    }),
  } })).id;
}, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('bot channel', () => {
  test('without paid pre-reservation the robot records the usual pending request', async () => {
    const answer = await reserveThroughTheBot();
    expect(answer).toContain('Seu pedido de reserva foi anotado');
    const [row] = await database.select().from(reservations).where(eq(reservations.packageId, packageId));
    expect(row).toMatchObject({ status: 'pending', channel: 'whatsapp', holdExpiresAt: null, paymentTotalCents: null });
    await database.delete(reservations).where(eq(reservations.packageId, packageId));
  });

  test('with it on, the same step holds the dates: deadline of the WhatsApp channel, quoted terms, one timer', async () => {
    const enabled = await context.request({ method: 'PUT', path: '/v1/company/booking-rules', token: ownerToken, body: { isPrepaidBookingEnabled: true } });
    expect(enabled.status).toBe(200);
    const answer = await reserveThroughTheBot();
    expect(answer).toContain('as datas ficam reservadas para você até 07/12 12:00');
    expect(answer).toContain('Sinal: *R$ 2.100,00* (valor total: R$ 2.100,00)');
    const [row] = await database.select().from(reservations).where(eq(reservations.packageId, packageId));
    expect(row).toMatchObject({ status: 'awaiting_payment', channel: 'whatsapp', paymentTotalCents: 210_000, depositCents: 210_000, balanceCents: 0, paymentMethod: 'pix' });
    expect(row?.holdExpiresAt?.toISOString()).toBe('2026-12-07T15:00:00.000Z');
    const jobs = await context.application.reservationJobs.queue.listByReference({ type: 'reservation', id: row?.id ?? '' });
    expect(jobs.map((job) => [job.kind, job.status])).toEqual([['expire_hold', 'pending']]);
  });
});
