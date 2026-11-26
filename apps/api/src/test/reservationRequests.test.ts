// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac, randomUUID } from 'node:crypto';

import { buildInboundTextPayload } from '@adatechnology/meta-whatsapp-contracts/testing';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { advanceOrderItems, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { RealtimeHub } from '@/infra/http/realtimeHub';
import { AdvanceOrdersService } from '@/modules/catalog/advanceOrders.service';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { PackagesService } from '@/modules/catalog/packages.service';
import { ContactsRepository } from '@/modules/contacts/contacts.repository';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

type ReservationBody = {
  id: string; channel: string; status: string; packageId: string | null; packageName: string | null; guestPhone: string;
};

const SLUG = environment.DEFAULT_TENANT_SLUG;
const BASE_REQUEST = {
  guestCpf: buildValidCpf(620),
  kind: 'lodging', guestName: 'Rita Alves', guestPhone: '(00) 98888-0001', guestEmail: 'rita@teste.local',
  checkIn: '2031-02-10', checkOut: '2031-02-12', guests: 3, notes: '',
};

let context: TestContext;
let ownerToken: string;
let tenantId = '';
let catalogPackage = { id: '', name: '' };

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
  const created = await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId, input: {
    category: 'lodging', name: 'Chalé do Ipê', priceCents: 45_000, priceNote: '', includes: 'Café da manhã',
    capacity: '4', notes: '', position: 0, isPaused: false,
  } });
  catalogPackage = { id: created.id, name: created.name };
}, 30_000);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

async function guestWrites(phone: string, messageId: string): Promise<void> {
  const payload = buildInboundTextPayload({ from: phone, text: 'oi', profileName: 'Rita Alves', phoneNumberId: environment.META_PHONE_NUMBER_ID ?? '' }) as {
    entry: { changes: { value: { messages: { id: string }[] } }[] }[];
  };
  const message = payload.entry[0]?.changes[0]?.value.messages[0];
  if (message) message.id = messageId;
  const rawBody = JSON.stringify(payload);
  const signature = createHmac('sha256', environment.META_APP_SECRET ?? '').update(rawBody).digest('hex');
  await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers: { 'x-hub-signature-256': `sha256=${signature}`, 'content-type': 'application/json' } });
  await context.application.whatsapp.worker.drain();
}

async function status(reservationId: string, next: string, note = ''): Promise<ReservationBody> {
  const response = await context.request({ method: 'POST', path: `/v1/reservations/${reservationId}/status`, token: ownerToken, body: { status: next, note } });
  expect(response.status).toBe(200);
  return dataOf<ReservationBody>(response.body);
}

async function replyWithSuggestion(reservationId: string): Promise<string> {
  const suggestion = dataOf<{ text: string }>((await context.request({ method: 'GET', path: `/v1/reservations/${reservationId}/reply-suggestion`, token: ownerToken })).body);
  const reply = await context.request({ method: 'POST', path: `/v1/reservations/${reservationId}/reply`, token: ownerToken, body: { text: suggestion.text } });
  expect(reply.status).toBe(200);
  return suggestion.text;
}

describe('T3.1 reservation requests read packages from the catalog', () => {
  test('site, panel and panel-created requests keep the catalog package id and name', async () => {
    const site = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: 'site-t31',
      body: { ...BASE_REQUEST, packageId: catalogPackage.id, acceptsPrivacy: true },
    });
    expect(site.status).toBe(201);
    const panel = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: { ...BASE_REQUEST, guestPhone: '00988880002', packageId: catalogPackage.id } });
    expect(panel.status).toBe(201);
    const listed = dataOf<ReservationBody[]>((await context.request({ method: 'GET', path: '/v1/reservations', token: ownerToken })).body);
    const byChannel = new Map(listed.map((item) => [item.channel, item]));
    expect(byChannel.get('site')).toMatchObject({ status: 'pending', packageId: catalogPackage.id, packageName: catalogPackage.name });
    expect(byChannel.get('panel')).toMatchObject({ status: 'pending', packageId: catalogPackage.id, packageName: catalogPackage.name });
  });

  test('a package id that is not in the catalog is refused on the site and in the panel', async () => {
    const unknown = '00000000-0000-4000-8000-000000000001';
    const site = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: 'site-t31-bad', body: { ...BASE_REQUEST, packageId: unknown, acceptsPrivacy: true } });
    expect(site.status).toBe(400);
    const panel = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: { ...BASE_REQUEST, packageId: unknown } });
    expect(panel.status).toBe(400);
  });

  test('more guests than the package holds is refused with its capacity on the site and in the panel; the exact capacity passes', async () => {
    const tooMany = { ...BASE_REQUEST, packageId: catalogPackage.id, guests: 5 };
    const site = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: 'site-capacity', body: { ...tooMany, acceptsPrivacy: true } });
    expect(site.status).toBe(400);
    expect(JSON.stringify(site.body)).toContain('comporta até 4 pessoas');
    const panel = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: tooMany });
    expect(panel.status).toBe(400);
    expect(JSON.stringify(panel.body)).toContain('comporta até 4 pessoas');
    const exact = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: { ...tooMany, guestPhone: '00988880003', guests: 4 } });
    expect(exact.status).toBe(201);
  });

  test('confirm, refuse and cancel in the panel send the suggested reply through WhatsApp', async () => {
    const outcomes = [['confirmed', 'confirmed'], ['refused', 'refused'], ['cancelled', 'cancelled']] as const;
    for (const [index, [next]] of outcomes.entries()) {
      const phone = `0098888010${index}`;
      await guestWrites(`55${phone}`, `wamid.t31-${index}`);
      const created = dataOf<ReservationBody>((await context.request({
        method: 'POST', path: '/v1/reservations', token: ownerToken, body: { ...BASE_REQUEST, guestPhone: phone, packageId: catalogPackage.id },
      })).body);
      const updated = await status(created.id, next, 'Combinado por telefone');
      expect(updated.status).toBe(next);
      const before = context.sent.length;
      const text = await replyWithSuggestion(created.id);
      const delivered = context.sent.slice(before);
      expect(delivered).toHaveLength(1);
      expect(delivered[0]).toMatchObject({ to: `55${phone}`, kind: 'text', body: text });
    }
  });
});

describe('T3.1 reply window', () => {
  test('without a message from the guest in the last 24 h the reply is refused and nothing is sent', async () => {
    const created = dataOf<ReservationBody>((await context.request({
      method: 'POST', path: '/v1/reservations', token: ownerToken, body: { ...BASE_REQUEST, guestPhone: '00988880200', packageId: catalogPackage.id },
    })).body);
    const before = context.sent.length;
    const reply = await context.request({ method: 'POST', path: `/v1/reservations/${created.id}/reply`, token: ownerToken, body: { text: 'Oi' } });
    expect(reply.status).toBe(409);
    expect(context.sent.length).toBe(before);
  });
});

describe('T3.1 advance orders read dishes from the catalog', () => {
  test('an order with a catalog dish records the catalog id, name and price; unknown dishes are refused', async () => {
    const dish = await new MenuItemsService(createReservadaCatalogModule(database)).create({ tenantId, input: {
      category: 'Pratos', name: 'Costela no bafo', description: '', priceCents: 9_500, isAvailable: true,
      weekdays: [0, 1, 2, 3, 4, 5, 6], serveFrom: null, serveUntil: null, position: 5,
    } });
    const contact = await new ContactsRepository().upsert({ executor: database, tenantId, phone: '00988880003', name: 'Rita Alves' });
    const service = new AdvanceOrdersService(database, new RealtimeHub());
    const base = { executor: database, tenantId, contactId: contact.id, conversationId: randomUUID(), customerName: 'Rita Alves', scheduledFor: '2031-02-11', scheduledTime: '12:30', people: 2, notes: '' };
    const order = await service.create({ ...base, items: [{ menuItemId: dish.id, quantity: 2 }] });
    expect(order.totalCents).toBe(19_000);
    const lines = await database.select().from(advanceOrderItems).where(eq(advanceOrderItems.orderId, order.id));
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ menuItemId: dish.id, name: 'Costela no bafo', unitPriceCents: 9_500, quantity: 2 });
    await expect(service.create({ ...base, items: [{ menuItemId: randomUUID(), quantity: 1 }] })).rejects.toThrow('Item do cardápio indisponível');
  });
});
