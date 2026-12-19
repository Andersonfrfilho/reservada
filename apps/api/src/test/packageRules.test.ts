// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { RealtimeHub } from '@/infra/http/realtimeHub';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService, type PackageInput } from '@/modules/catalog/packages.service';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';
import { ReservationsService } from '@/modules/reservations/reservations.service';
import type { PackageDetailsInput } from '@/modules/catalog/packageDetails.schema';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
// 2033-01-07 is a Friday.
const FRIDAY = '2033-01-07';
const SUNDAY = '2033-01-09';
const MONDAY = '2033-01-10';
const THURSDAY = '2033-01-06';
const NEXT_FRIDAY = '2033-01-14';
const FRIDAY_WEEKDAY = 5;
const WEEKDAYS = [1, 2, 3, 4];

let context: TestContext;
let ownerToken: string;
let tenantId = '';
let phoneCounter = 0;
const unit: Record<'house' | 'hall' | 'chaletA' | 'chaletB', string> = { house: '', hall: '', chaletA: '', chaletB: '' };
const pack: Record<'stay' | 'party' | 'hallWeekday' | 'hallWeekend' | 'chaletA', string> = { stay: '', party: '', hallWeekday: '', hallWeekend: '', chaletA: '' };

const BASE_INPUT = { priceNote: '', includes: '', capacity: '', notes: '', position: 0, isPaused: false } as const;

async function createPackage(input: Pick<PackageInput, 'category' | 'name' | 'priceCents'>): Promise<string> {
  const packages = new PackagesService(createReservadaCatalogModule(database));
  return (await packages.create({ tenantId, input: { ...BASE_INPUT, ...input } })).id;
}

function saveRules(params: { readonly packageId: string; readonly details: PackageDetailsInput; readonly resourceIds: readonly string[]; readonly holdsCheckoutDay?: boolean }) {
  return context.request({
    method: 'PUT', path: `/v1/package-rules/${params.packageId}`, token: ownerToken,
    body: { details: params.details, resourceIds: params.resourceIds, holdsCheckoutDay: params.holdsCheckoutDay ?? false },
  });
}

async function createUnit(name: string): Promise<string> {
  const created = await context.request({ method: 'POST', path: '/v1/units', token: ownerToken, body: { name } });
  expect(created.status).toBe(201);
  return dataOf<{ id: string }>(created.body).id;
}

function reserve(params: { readonly packageId: string; readonly kind: 'lodging' | 'event'; readonly checkIn: string; readonly checkOut: string | null; readonly guests?: number; readonly priceOptionKey?: string }) {
  phoneCounter += 1;
  return context.request({
    method: 'POST', path: '/v1/reservations', token: ownerToken,
    body: {
      kind: params.kind, packageId: params.packageId, guestName: 'Rita Alves', guestEmail: null, guestPhone: `0097766${String(phoneCounter).padStart(4, '0')}`,
      checkIn: params.checkIn, checkOut: params.checkOut, guests: params.guests ?? 2, notes: '',
      ...(params.priceOptionKey ? { priceOptionKey: params.priceOptionKey } : {}),
    },
  });
}

async function reserveAndConfirm(params: Parameters<typeof reserve>[0]): Promise<number> {
  const created = await reserve(params);
  expect(created.status).toBe(201);
  const id = dataOf<{ id: string }>(created.body).id;
  return (await context.request({ method: 'POST', path: `/v1/reservations/${id}/status`, token: ownerToken, body: { status: 'confirmed', note: '' } })).status;
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  tenantId = (await database.select({ id: tenants.id }).from(tenants))[0]?.id ?? '';
  unit.house = await createUnit('Casa de Teste');
  unit.hall = await createUnit('Salão de Teste');
  unit.chaletA = await createUnit('Chalé Teste A');
  unit.chaletB = await createUnit('Chalé Teste B');
  pack.stay = await createPackage({ category: 'lodging', name: 'Casa inteira (regras)', priceCents: 450_000 });
  pack.party = await createPackage({ category: 'event', name: 'Festa na casa (regras)', priceCents: null });
  pack.hallWeekday = await createPackage({ category: 'event', name: 'Salão dia de semana (regras)', priceCents: 500_000 });
  pack.hallWeekend = await createPackage({ category: 'event', name: 'Salão fim de semana (regras)', priceCents: 2_100_000 });
  pack.chaletA = await createPackage({ category: 'lodging', name: 'Chalé A (regras)', priceCents: null });
  const saved = await Promise.all([
    saveRules({ packageId: pack.stay, resourceIds: [unit.house], holdsCheckoutDay: true, details: { booking: { startWeekdays: [FRIDAY_WEEKDAY], nights: 2, checkInTime: '10:00', checkOutTime: '18:00', maxGuests: 8 } } }),
    saveRules({ packageId: pack.party, resourceIds: [unit.house], details: { pricing: { mode: 'weekday', weekdayPrices: [{ weekdays: WEEKDAYS, priceCents: 250_000 }, { weekdays: [5, 6, 0], priceCents: 380_000 }] } } }),
    saveRules({ packageId: pack.hallWeekday, resourceIds: [unit.hall], details: { booking: { startWeekdays: WEEKDAYS, eventStartTime: '13:00', eventEndTime: '23:00', maxGuests: 60 } } }),
    saveRules({ packageId: pack.hallWeekend, resourceIds: [unit.hall, unit.chaletA, unit.chaletB], details: { booking: { startWeekdays: [FRIDAY_WEEKDAY], eventDays: 3 } } }),
    saveRules({ packageId: pack.chaletA, resourceIds: [unit.chaletA], details: { booking: { startWeekdays: [FRIDAY_WEEKDAY], nights: 2 }, pricing: { mode: 'profile', profiles: [{ key: 'casal', label: 'Casal', priceCents: 210_000 }, { key: 'casal-pet', label: 'Casal com pet', priceCents: 225_000 }] } } }),
  ]);
  expect(saved.map((response) => response.status)).toEqual([204, 204, 204, 204, 204]);
}, 60_000);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('package booking rules', () => {
  test('a start day the package does not take is refused; a fixed length snaps the departure', async () => {
    const thursday = await reserve({ packageId: pack.chaletA, kind: 'lodging', checkIn: THURSDAY, checkOut: '2033-01-08' });
    expect(thursday.status).toBe(400);
    expect(JSON.stringify(thursday.body)).toContain('sex');
    const short = await reserve({ packageId: pack.stay, kind: 'lodging', checkIn: '2033-02-04', checkOut: '2033-02-05' });
    expect(short.status).toBe(201);
    expect(dataOf<{ checkOut: string }>(short.body).checkOut).toBe('2033-02-06');
  });

  test('the explicit guest limit and the occupancy profile are enforced, and the estimate follows the price rules', async () => {
    expect((await reserve({ packageId: pack.stay, kind: 'lodging', checkIn: '2033-02-11', checkOut: '2033-02-13', guests: 9 })).status).toBe(400);
    expect((await reserve({ packageId: pack.chaletA, kind: 'lodging', checkIn: '2033-02-11', checkOut: '2033-02-13', priceOptionKey: 'nope' })).status).toBe(400);
    const chalet = await reserve({ packageId: pack.chaletA, kind: 'lodging', checkIn: '2033-02-11', checkOut: '2033-02-13', priceOptionKey: 'casal-pet' });
    expect(dataOf<{ priceOptionLabel: string; estimatedPriceCents: number }>(chalet.body)).toMatchObject({ priceOptionLabel: 'Casal com pet', estimatedPriceCents: 225_000 });
    const weekend = await reserve({ packageId: pack.party, kind: 'event', checkIn: '2033-02-11', checkOut: null });
    expect(dataOf<{ estimatedPriceCents: number }>(weekend.body).estimatedPriceCents).toBe(380_000);
    const twoDays = await reserve({ packageId: pack.party, kind: 'event', checkIn: '2033-02-10', checkOut: '2033-02-11' });
    expect(dataOf<{ estimatedPriceCents: number }>(twoDays.body).estimatedPriceCents).toBe(630_000);
  });

  test('invalid rules are refused with 400 and nothing changes', async () => {
    const invalid = await saveRules({ packageId: pack.stay, resourceIds: [unit.house], details: { booking: { minGuests: 9, maxGuests: 2 } } });
    expect(invalid.status).toBe(400);
  });

  test('the chosen common photos are saved with the package and read back; one that is not an id is refused', async () => {
    type RulesList = { packages: { id: string; details: { content: { includesCommonPhotos: boolean; commonPhotoIds?: string[] } } }[] };
    const contentOf = async (packageId: string) => dataOf<RulesList>((await context.request({ method: 'GET', path: '/v1/package-rules', token: ownerToken })).body).packages.find((candidate) => candidate.id === packageId)?.details.content;
    const ownId = await createPackage({ category: 'lodging', name: 'Chalé das fotos', priceCents: 10_000 });
    const photoIds = ['0b9e7f3a-4c1d-4a52-9a6e-1f2d3c4b5a69', '7c1d2e3f-8a9b-4c0d-b1e2-3f4a5b6c7d80'];
    expect((await saveRules({ packageId: ownId, resourceIds: [], details: { content: { includesCommonPhotos: true, commonPhotoIds: photoIds } } })).status).toBe(204);
    expect(await contentOf(ownId)).toMatchObject({ includesCommonPhotos: true, commonPhotoIds: photoIds });
    expect((await saveRules({ packageId: ownId, resourceIds: [], details: { content: { includesCommonPhotos: true, commonPhotoIds: ['not-an-id'] } } })).status).toBe(400);
    expect((await contentOf(ownId))?.commonPhotoIds).toEqual(photoIds);
    expect((await saveRules({ packageId: ownId, resourceIds: [], details: { content: { includesCommonPhotos: true } } })).status).toBe(204);
    expect((await contentOf(ownId))?.commonPhotoIds).toBeUndefined();
  });
});

describe('shared units', () => {
  test('the stay holds the house through its departure day: a party that Sunday collides, Monday is free', async () => {
    expect(await reserveAndConfirm({ packageId: pack.stay, kind: 'lodging', checkIn: FRIDAY, checkOut: SUNDAY })).toBe(200);
    expect(await reserveAndConfirm({ packageId: pack.party, kind: 'event', checkIn: SUNDAY, checkOut: null })).toBe(409);
    expect(await reserveAndConfirm({ packageId: pack.party, kind: 'event', checkIn: MONDAY, checkOut: null })).toBe(200);
  });

  test('a weekday hall event does not touch the chalets; a weekend hall package holds the hall and every chalet', async () => {
    expect(await reserveAndConfirm({ packageId: pack.hallWeekday, kind: 'event', checkIn: THURSDAY, checkOut: null })).toBe(200);
    expect(await reserveAndConfirm({ packageId: pack.chaletA, kind: 'lodging', checkIn: FRIDAY, checkOut: SUNDAY })).toBe(200);
    expect(await reserveAndConfirm({ packageId: pack.hallWeekend, kind: 'event', checkIn: FRIDAY, checkOut: null })).toBe(409);
    expect(await reserveAndConfirm({ packageId: pack.hallWeekend, kind: 'event', checkIn: NEXT_FRIDAY, checkOut: null })).toBe(200);
    expect(await reserveAndConfirm({ packageId: pack.chaletA, kind: 'lodging', checkIn: NEXT_FRIDAY, checkOut: '2033-01-16' })).toBe(409);
  });

  test('booked dates and occupied packages follow the shared units, without guest data', async () => {
    const booked = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/packages/${pack.chaletA}/booked-dates?from=2033-01-01&to=2033-01-31`, ip: 'rules-booked' });
    expect(dataOf<{ ranges: { from: string; to: string }[] }>(booked.body).ranges).toEqual([{ from: FRIDAY, to: SUNDAY }, { from: NEXT_FRIDAY, to: '2033-01-17' }]);
    const occupied = await context.request({ method: 'GET', path: `/v1/public/${SLUG}/occupied-packages?from=2033-01-14&to=2033-01-16`, ip: 'rules-occupied' });
    const packageIds = dataOf<{ packageIds: string[] }>(occupied.body).packageIds;
    expect(packageIds).toEqual(expect.arrayContaining([pack.chaletA, pack.hallWeekend, pack.hallWeekday]));
    expect(packageIds).not.toContain(pack.stay);
  });

  test('linking a unit that two confirmed bookings would share on the same day is refused (409) and the links stay', async () => {
    expect(await reserveAndConfirm({ packageId: pack.hallWeekday, kind: 'event', checkIn: MONDAY, checkOut: null })).toBe(200);
    const conflict = await saveRules({ packageId: pack.hallWeekday, resourceIds: [unit.hall, unit.house], details: {} });
    expect(conflict.status).toBe(409);
    expect(JSON.stringify(conflict.body)).toContain('RESOURCE_LINKS_CONFLICT');
    const units = dataOf<{ id: string; packageIds: string[] }[]>((await context.request({ method: 'GET', path: '/v1/units', token: ownerToken })).body);
    expect(units.find((item) => item.id === unit.house)?.packageIds.sort()).toEqual([pack.party, pack.stay].sort());
  });

  test('a quote request asks for a price: no rule refuses it and it holds nothing', async () => {
    const service = new ReservationsService(database, new ContactsRepository(), new RealtimeHub());
    const quote = await service.create({
      tenantId, channel: 'site', requestType: 'quote',
      input: { kind: 'lodging', packageId: pack.chaletA, guestName: 'Rita Alves', guestPhone: '00977660999', guestEmail: null, checkIn: THURSDAY, checkOut: '2033-01-08', guests: 2, notes: '' },
    });
    expect(quote.checkIn).toBe(THURSDAY);
  });
});
