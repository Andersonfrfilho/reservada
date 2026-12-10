// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import type { ConversationsService } from '@/modules/whatsapp/conversations.service';
import { PackageOfferService } from '@/modules/whatsapp/packageOffer/packageOffer.service';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';
import { RealtimeHub } from '@/infra/http/realtimeHub';
import { ReservationsService } from '@/modules/reservations/reservations.service';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const NOW = new Date('2030-06-15T15:00:00Z');
const WEEKDAY_PRICING = { mode: 'weekday', weekdayPrices: [{ weekdays: [0, 1, 2, 3, 4, 5, 6], priceCents: 100_000 }] };
const DAY = '2030-08-05';
// 122 nights: over the pricing cap.
const FAR_OUT = '2030-12-05';

let context: TestContext;
let ownerToken = '';
let tenantId = '';
let freeId = '';
let fixedId = '';
let eventId = '';
let counter = 0;

async function createPackage(params: { readonly name: string; readonly category: 'lodging' | 'event'; readonly details: Record<string, unknown> }): Promise<string> {
  const base = { priceNote: '', includes: '', notes: '', isPaused: false, priceCents: null, capacity: '', position: 0 };
  const id = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId, input: { ...base, name: params.name, category: params.category } })).id;
  const rules = await context.request({ method: 'PUT', path: `/v1/package-rules/${id}`, token: ownerToken, body: { details: params.details, resourceIds: [], holdsCheckoutDay: false } });
  expect(rules.status).toBe(204);
  return id;
}

function quote(body: Record<string, unknown>) {
  counter += 1;
  return context.request({ method: 'POST', path: `/v1/public/${SLUG}/quotes`, ip: `limits-${counter}`, body: { adults: 2, childrenAges: [], ...body } });
}

function reserve(params: { readonly packageId: string; readonly checkIn: string; readonly checkOut: string }) {
  counter += 1;
  return context.request({
    method: 'POST', path: '/v1/reservations', token: ownerToken,
    body: { kind: 'lodging', packageId: params.packageId, guestName: 'Rita Alves', guestEmail: null, guestPhone: `0097788${String(counter).padStart(4, '0')}`, checkIn: params.checkIn, checkOut: params.checkOut, guests: 2, notes: '' },
  });
}

beforeAll(async () => {
  context = await createTestContext({ now: () => NOW });
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG)))[0]?.id ?? '';
  freeId = await createPackage({ name: 'Chalé livre', category: 'lodging', details: { pricing: WEEKDAY_PRICING } });
  fixedId = await createPackage({ name: 'Chalé de duas noites', category: 'lodging', details: { booking: { nights: 2 }, pricing: WEEKDAY_PRICING } });
  eventId = await createPackage({ name: 'Salão da cotação', category: 'event', details: { pricing: WEEKDAY_PRICING } });
}, 60_000);

afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('quote route: same-day and reversed dates', () => {
  test('an event may end the day it starts; a stay may not; a reversed pair is refused for both', async () => {
    const event = await quote({ packageId: eventId, checkIn: DAY, checkOut: DAY });
    expect(event.status).toBe(200);
    expect(dataOf<{ status: string; subtotalCents: number }>(event.body)).toMatchObject({ status: 'priced', subtotalCents: 100_000 });
    expect((await quote({ packageId: freeId, checkIn: DAY, checkOut: DAY })).status).toBe(400);
    expect((await quote({ packageId: freeId, checkIn: DAY, checkOut: '2030-08-01' })).status).toBe(400);
    expect((await quote({ packageId: eventId, checkIn: DAY, checkOut: '2030-08-01' })).status).toBe(400);
  });
});

describe('the pricing cap does not break the robot or the panel', () => {
  const offerFor = (collected: Record<string, unknown>) => new PackageOfferService({
    database, packagesService: new PackagesService(createReservadaCatalogModule(database)), reservationsService: new ReservationsService(database, new ContactsRepository(), new RealtimeHub()),
    conversationsService: { context: async () => collected } as unknown as ConversationsService, siteUrl: 'https://site.exemplo.test/',
  });

  test('a stay past the cap loses only its own estimate; a package that snaps the length keeps its price', async () => {
    const offer = await offerFor({ reservationKind: 'lodging', adults: 2, children: 0, checkIn: DAY, checkOut: FAR_OUT }).build({ tenantId, conversationId: 'x', packageIds: [freeId, fixedId] });
    const byId = new Map(offer.packages.map((item) => [item.id, item]));
    expect(byId.get(freeId)?.estimateCents).toBeUndefined();
    expect(byId.get(fixedId)?.estimateCents).toBe(200_000);
  });

  test('editing a reservation already past the cap keeps its stored price; stretching a normal one past it is refused (400)', async () => {
    const created = await reserve({ packageId: freeId, checkIn: DAY, checkOut: '2030-08-07' });
    expect(created.status).toBe(201);
    const { id } = dataOf<{ id: string }>(created.body);
    await database.update(reservations).set({ checkOut: FAR_OUT, estimatedPriceCents: 12_200_000 }).where(eq(reservations.id, id));
    const edited = await context.request({ method: 'PATCH', path: `/v1/reservations/${id}`, token: ownerToken, body: { notes: 'Mesa de apoio', checkOut: '2030-12-06' } });
    expect(edited.status).toBe(200);
    const [row] = await database.select().from(reservations).where(eq(reservations.id, id));
    expect(row).toMatchObject({ notes: 'Mesa de apoio', checkOut: '2030-12-06', estimatedPriceCents: 12_200_000 });

    const normal = dataOf<{ id: string }>((await reserve({ packageId: freeId, checkIn: '2031-02-03', checkOut: '2031-02-05' })).body).id;
    const stretched = await context.request({ method: 'PATCH', path: `/v1/reservations/${normal}`, token: ownerToken, body: { checkOut: '2031-06-05' } });
    expect(stretched.status).toBe(400);
    expect((await database.select().from(reservations).where(eq(reservations.id, normal)))[0]?.checkOut).toBe('2031-02-05');
  });

  test('shortening an over-cap reservation back within the cap reprices it', async () => {
    const created = dataOf<{ id: string }>((await reserve({ packageId: freeId, checkIn: '2031-03-03', checkOut: '2031-03-05' })).body).id;
    await database.update(reservations).set({ checkOut: '2031-08-05', estimatedPriceCents: 1 }).where(eq(reservations.id, created));
    const shortened = await context.request({ method: 'PATCH', path: `/v1/reservations/${created}`, token: ownerToken, body: { checkOut: '2031-03-06' } });
    expect(shortened.status).toBe(200);
    expect((await database.select().from(reservations).where(eq(reservations.id, created)))[0]?.estimatedPriceCents).toBe(300_000);
  });
});
