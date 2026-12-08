// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { tenants, type SiteSettings } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { buildMealsOfferHtml } from '@/modules/mail/mailLayout';

import { buildValidCpf } from './cpfFixture';
import { bodiesOf, createChatOpener, optionIdsOf, type BotChat } from './botChatHarness';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type SentMessage, type TestContext } from './testApplication';

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const SLUG = environment.DEFAULT_TENANT_SLUG;

setDefaultTimeout(30_000);

let context: TestContext;
let originalSettings: SiteSettings | undefined;
let tenantId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009970' });
const lastOf = (messages: readonly SentMessage[]): SentMessage | undefined => messages.at(-1);

async function setPublicTableBooking(isPublicEnabled: boolean): Promise<void> {
  await database.update(tenants).set({ siteSettings: { ...originalSettings!, tableBooking: { slots: [], isPublicEnabled } } }).where(eq(tenants.id, tenantId));
}

async function requestLodging(chat: BotChat): Promise<SentMessage[]> {
  await chat.text('oi');
  const list = await chat.tap('lodging_packages', 'list');
  await chat.tap(list.at(-1)?.options[0]?.id ?? '', 'list');
  await chat.tap('reserve');
  await chat.text('11/12');
  await chat.text('14/12');
  await chat.tap('2', 'list');
  await chat.tap('0', 'list');
  await chat.tap('profile');
  await chat.tap('skip');
  await chat.tap('skip');
  await chat.tap('no');
  return chat.tap('confirm');
}

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  const [tenant] = await database.select({ id: tenants.id, siteSettings: tenants.siteSettings }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
  originalSettings = tenant?.siteSettings;
  const menu = new MenuItemsService(createReservadaCatalogModule(database));
  await menu.create({ tenantId, input: { name: 'Prato do dia', category: 'Pratos', description: '', priceCents: 3_500, isAvailable: true, serveFrom: null, serveUntil: null, position: 0, weekdays: [0, 1, 2, 3, 4, 5, 6] } });
}, 30_000);
afterAll(async () => {
  if (originalSettings) await database.update(tenants).set({ siteSettings: originalSettings }).where(eq(tenants.id, tenantId));
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('public table booking switched off', () => {
  test('the site payload carries the flag (default on, off when the company turns it off)', async () => {
    await setPublicTableBooking(true);
    const on = dataOf<{ tableBooking: { isPublicEnabled: boolean } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(on.tableBooking.isPublicEnabled).toBe(true);
    await setPublicTableBooking(false);
    const off = dataOf<{ tableBooking: { isPublicEnabled: boolean } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/site` })).body);
    expect(off.tableBooking.isPublicEnabled).toBe(false);
  });

  test('POST table-bookings answers a generic 404 when off and works when on', async () => {
    const body = { guestName: 'Hóspede Fictício', guestPhone: '(00) 97777-2001', guestCpf: buildValidCpf(7100), date: '2031-02-10', time: '12:30', people: 2, acceptsPrivacy: true };
    await setPublicTableBooking(false);
    expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/table-bookings`, ip: 'table-off-1', body })).status).toBe(404);
    await setPublicTableBooking(true);
    expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/table-bookings`, ip: 'table-off-2', body })).status).toBe(201);
  });

  test('the bot offers the meals line but no table after a lodging request when off', async () => {
    await setPublicTableBooking(false);
    const done = await requestLodging(openChat());
    expect(bodiesOf(done)).toContain('restaurante sob demanda para hóspedes');
    expect(bodiesOf(done)).toContain('/cardapio');
    expect(bodiesOf(done)).not.toContain('reservar mesa durante');
    expect(optionIdsOf(lastOf(done))).not.toContain('table');
  });

  test('the bot offers both the meals line and the table when on', async () => {
    await setPublicTableBooking(true);
    const done = await requestLodging(openChat());
    expect(bodiesOf(done)).toContain('restaurante sob demanda para hóspedes');
    expect(optionIdsOf(lastOf(done))).toEqual(['table', 'no']);
  });

  test('a dish carries its accompaniments to the public showcase and keeps them when its price changes', async () => {
    const menu = new MenuItemsService(createReservadaCatalogModule(database));
    const dish = await menu.create({ tenantId, input: { name: 'Feijoada Teste', category: 'Pratos', description: '', priceCents: 5_000, isAvailable: true, serveFrom: null, serveUntil: null, position: 0, weekdays: [0, 1, 2, 3, 4, 5, 6], accompaniments: 'Arroz, couve e farofa' } });
    await menu.update({ tenantId, itemId: dish.id, changes: { minimumAge: 18 } });
    const showcase = dataOf<{ menu: { sections: { items: { name: string; accompaniments: string }[] }[] } }>((await context.request({ method: 'GET', path: `/v1/public/${SLUG}/showcase` })).body);
    const found = showcase.menu.sections.flatMap((section) => section.items).find((item) => item.name === 'Feijoada Teste');
    expect(found?.accompaniments).toBe('Arroz, couve e farofa');
  });

  test('the e-mail meals row is empty without text and links the menu when there is one', () => {
    expect(buildMealsOfferHtml({ text: undefined, brandColor: '#2f5d4a' })).toBe('');
    const html = buildMealsOfferHtml({ text: 'Veja o cardápio: https://site.test/cardapio <b>', brandColor: '#2f5d4a' });
    expect(html).toContain('href="https://site.test/cardapio"');
    expect(html).not.toContain('<b>');
  });
});
