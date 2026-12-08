// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import sharp from 'sharp';

import { database } from '@/infra/database/connection';
import { tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { parsePackageDetails } from '@/modules/catalog/packageDetails.schema';
import { PackagesService } from '@/modules/catalog/packages.service';
import { ProductImagesStore } from '@/modules/catalog/productImages';

import { bodiesOf, createChatOpener, optionIdsOf } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type SentMessage, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const FRIDAY = '2026-12-11';
const SUNDAY = '2026-12-13';

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken = '';
let wholeHouseId = '';
let strictHouseId = '';
let plainId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009971' });
const lastOf = (messages: readonly SentMessage[]): SentMessage | undefined => messages.at(-1);

async function createLodging(params: { readonly tenantId: string; readonly name: string; readonly position: number; readonly photoUrl?: string; readonly allowsSmallerParty: boolean }): Promise<string> {
  return (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId: params.tenantId, input: {
    category: 'lodging', name: params.name, priceCents: 500_000, priceNote: '', includes: '', capacity: 'de 6 a 12 pessoas', notes: '', position: params.position, isPaused: false,
    ...(params.photoUrl ? { photoUrl: params.photoUrl } : {}),
    details: parsePackageDetails({ booking: { startWeekdays: [5], nights: 2, minGuests: 6, maxGuests: 12, allowsSmallerParty: params.allowsSmallerParty } }),
  } })).id;
}

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  const tenantId = tenant?.id ?? '';
  const cover = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 30, g: 120, b: 90 } } }).jpeg().toBuffer();
  const { url } = await new ProductImagesStore(database).save({ tenantId, bytes: cover });
  wholeHouseId = await createLodging({ tenantId, name: 'Recanto inteiro', position: 90, photoUrl: url, allowsSmallerParty: true });
  strictHouseId = await createLodging({ tenantId, name: 'Casa só para grupo', position: 91, allowsSmallerParty: false });
  plainId = await createLodging({ tenantId, name: 'Casa sem foto', position: 92, allowsSmallerParty: true });
}, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

// Hospedagem lists every package first; the party size is asked only after one is chosen.
async function askPackagesFor(chat: ReturnType<typeof openChat>): Promise<readonly SentMessage[]> {
  await chat.text('oi');
  return chat.tap('lodging_packages', 'list');
}

describe('a package whose minimum is a hint', () => {
  test('Hospedagem lists the whole-house, plain and strict-minimum packages alike', async () => {
    const list = await askPackagesFor(openChat());
    const ids = optionIdsOf(lastOf(list));
    expect(ids).toContain(wholeHouseId);
    expect(ids).toContain(plainId);
    expect(ids).toContain(strictHouseId);
  });

  test('the card is preceded by the cover photo with the package name, and by nothing when there is no photo', async () => {
    const withPhoto = openChat();
    await askPackagesFor(withPhoto);
    const before = context.sent.length;
    const card = await withPhoto.tap(wholeHouseId, 'list');
    const kinds = context.sent.slice(before).map((message) => message.kind);
    expect(kinds[0]).toBe('image');
    expect(context.sent[before]?.body).toBe('Recanto inteiro');
    const withoutPhoto = openChat();
    await askPackagesFor(withoutPhoto);
    const startedAt = context.sent.length;
    await withoutPhoto.tap(plainId, 'list');
    expect(context.sent.slice(startedAt).map((message) => message.kind)).not.toContain('image');
  });

  test('the server accepts a smaller party only for the flagged package', async () => {
    const body = (packageId: string) => ({
      kind: 'lodging', packageId, guestName: 'Rita Alves', guestEmail: null, guestPhone: `0097790${packageId.slice(0, 4).replace(/\D/g, '1').padEnd(4, '1')}`,
      checkIn: FRIDAY, checkOut: SUNDAY, notes: '', adults: 2, children: 0,
    });
    expect((await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: body(wholeHouseId) })).status).toBe(201);
    const refused = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: body(strictHouseId) });
    expect(refused.status).toBe(400);
    expect(JSON.stringify(refused.body)).toContain('no mínimo 6');
  });
});
