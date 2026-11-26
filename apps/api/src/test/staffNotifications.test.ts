// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import { buildInboundTextPayload } from '@adatechnology/meta-whatsapp-contracts/testing';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { advanceOrders, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

setDefaultTimeout(30_000);

type Notice = { id: string; category: string; title: string; body: string; readAt?: string; payload: { link?: string } };

const SLUG = environment.DEFAULT_TENANT_SLUG;
const MONDAY = '2031-02-10';
const WEEKDAY_ENTRIES = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opensAt: '11:00', closesAt: '15:00' }));

let context: TestContext;
let ownerToken = '';
let frontDeskToken = '';
let tenantId = '';
let dishId = '';
let counter = 0;

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
  dishId = (await new MenuItemsService(createReservadaCatalogModule(database)).create({ tenantId, input: {
    category: 'Pratos', description: '', priceCents: 4_500, isAvailable: true, serveFrom: '11:00', serveUntil: '13:00', position: 0, name: 'Feijoada', weekdays: [1, 2, 3, 4, 5],
  } })).id;
  await context.request({ method: 'PUT', path: '/v1/settings/business-hours', token: ownerToken, body: { entries: WEEKDAY_ENTRIES } });
  await context.request({ method: 'POST', path: '/v1/staff', token: ownerToken, body: { name: 'Bia', email: 'bia-sino@teste.local', password: 'bia-12345', role: 'front_desk' } });
  const login = await context.request({ method: 'POST', path: '/v1/auth/login', body: { email: 'bia-sino@teste.local', password: 'bia-12345' }, ip: 'bia-sino' });
  frontDeskToken = dataOf<{ accessToken: string }>(login.body).accessToken;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

async function inbox(token: string): Promise<Notice[]> {
  const response = await context.request({ method: 'GET', path: '/v1/notifications', token });
  expect(response.status).toBe(200);
  return dataOf<Notice[]>(response.body);
}

async function unread(token: string): Promise<number> {
  return dataOf<{ unreadCount: number }>((await context.request({ method: 'GET', path: '/v1/notifications/unread-count', token })).body).unreadCount;
}

function bookTable(extra: Record<string, unknown> = {}) {
  counter += 1;
  return context.request({
    method: 'POST', path: `/v1/public/${SLUG}/table-bookings`, ip: `sino-${counter}`,
    body: {
      guestName: 'Hóspede Fictício', guestPhone: `(00) 97777-${String(2000 + counter)}`, guestCpf: buildValidCpf(8000 + counter),
      date: MONDAY, time: '12:00', people: 4, notes: '', acceptsPrivacy: true, ...extra,
    },
  });
}

async function openConversation(phone: string): Promise<void> {
  const payload = buildInboundTextPayload({ from: phone, text: 'oi', profileName: 'Contato Fictício', phoneNumberId: environment.META_PHONE_NUMBER_ID ?? '' });
  const rawBody = JSON.stringify(payload);
  const signature = createHmac('sha256', environment.META_APP_SECRET ?? '').update(rawBody).digest('hex');
  await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers: { 'x-hub-signature-256': `sha256=${signature}`, 'content-type': 'application/json' } });
  await context.application.whatsapp.worker.drain();
}

describe('staff bell: emission by event and recipients by role', () => {
  test('a site pre-reservation reaches the owner and the front desk with a link to the item, and no CPF', async () => {
    expect((await bookTable()).status).toBe(201);
    for (const token of [ownerToken, frontDeskToken]) {
      const notice = (await inbox(token)).find((item) => item.category === 'reservation');
      expect(notice?.title).toBe('Nova pré-reserva pelo site');
      expect(notice?.payload.link).toMatch(/^\/reservas\?q=[A-Z0-9-]+$/);
      expect(JSON.stringify(notice)).not.toMatch(/\d{3}\.?\d{3}\.?\d{3}-?\d{2}/);
    }
  });

  test('an advance order (site table booking with dishes) notifies once per person, and a repeat of the event does not duplicate', async () => {
    expect((await bookTable({ items: [{ menuItemId: dishId, quantity: 2, note: '' }] })).status).toBe(201);
    const orders = (await inbox(frontDeskToken)).filter((item) => item.category === 'order');
    expect(orders).toHaveLength(1);
    expect(orders[0]?.title).toBe('Novo pedido antecipado pelo site');
    expect(orders[0]?.payload.link).toMatch(/^\/pedidos\?q=[A-Z0-9-]+$/);
    const [stored] = await database.select({ id: advanceOrders.id }).from(advanceOrders);
    await context.application.services.notifyStaff({ tenantId, category: 'order', title: 'repetido', link: '/pedidos', dedupeKey: `order:created:${stored?.id}` });
    expect((await inbox(frontDeskToken)).filter((item) => item.category === 'order')).toHaveLength(1);
  });

  test('a quote request is its own category', async () => {
    await context.application.services.reservationsService.create({
      tenantId, channel: 'site', requestType: 'quote', ip: 'quote',
      input: { kind: 'event', packageId: null, guestName: 'Rita Alves', guestPhone: '(00) 98888-0001', guestEmail: null, checkIn: '2031-03-10', checkOut: null, guests: 40, notes: '' },
    });
    const quote = (await inbox(ownerToken)).find((item) => item.category === 'quote');
    expect(quote?.title).toBe('Novo pedido de orçamento pelo site');
  });

  test('a reservation created by the staff in the panel does not ring the bell', async () => {
    const before = (await inbox(ownerToken)).length;
    await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: {
      kind: 'lodging', packageId: null, guestName: 'Rita Alves', guestPhone: '00988880009', checkIn: '2031-04-10', checkOut: '2031-04-12', guests: 2, notes: '',
    } });
    expect((await inbox(ownerToken)).length).toBe(before);
  });

  test('a conversation asking for a person notifies with a link to the conversation and no phone number', async () => {
    const phone = '5500990000077';
    await openConversation(phone);
    await context.application.whatsapp.module.conversations.requestHuman.execute({ companyId: tenantId, whatsappNumber: phone });
    const notice = (await inbox(frontDeskToken)).find((item) => item.category === 'handoff');
    expect(notice?.title).toBe('Conversa pedindo atendente');
    expect(notice?.payload.link).toMatch(/^\/conversas\/[0-9a-f-]{36}$/);
    expect(JSON.stringify(notice)).not.toContain(phone.slice(-6));
  });

  test('the certificate notice goes only to who manages the company (owner), not to the front desk', async () => {
    await context.application.services.notifyStaff({ tenantId, category: 'certificate', title: 'O certificado digital da empresa vence em 7 dias', link: '/empresa#certificado' });
    expect((await inbox(ownerToken)).some((item) => item.category === 'certificate')).toBe(true);
    expect((await inbox(frontDeskToken)).some((item) => item.category === 'certificate')).toBe(false);
  });

  test('a person never sees another person\'s notice, and the send route is not mounted', async () => {
    const owners = await inbox(ownerToken);
    const front = await inbox(frontDeskToken);
    expect(owners.some((item) => !front.some((other) => other.id === item.id))).toBe(true);
    const intruder = await context.request({ method: 'PATCH', path: `/v1/notifications/${owners[0]?.id}/read`, token: frontDeskToken });
    expect(intruder.status).toBe(404);
    const send = await context.request({ method: 'POST', path: '/v1/notifications', token: ownerToken, body: {} });
    expect(send.status).not.toBe(201);
  });
});

describe('staff bell: counter, mark as read and real time', () => {
  test('mark one and mark all update the counter', async () => {
    const before = await unread(frontDeskToken);
    expect(before).toBeGreaterThanOrEqual(3);
    const first = (await inbox(frontDeskToken)).find((item) => !item.readAt);
    expect((await context.request({ method: 'PATCH', path: `/v1/notifications/${first?.id}/read`, token: frontDeskToken })).status).toBe(200);
    expect(await unread(frontDeskToken)).toBe(before - 1);
    expect((await context.request({ method: 'POST', path: '/v1/notifications/read-all', token: frontDeskToken })).status).toBe(200);
    expect(await unread(frontDeskToken)).toBe(0);
  });

  test('the SSE stream delivers a new notice live', async () => {
    const response = await context.application.router.handle(new Request('http://localhost/v1/notifications/stream', { headers: { authorization: `Bearer ${frontDeskToken}` } }), '127.0.0.1');
    expect(response?.status).toBe(200);
    const reader = response?.body?.getReader();
    const decoder = new TextDecoder();
    let received = '';
    const readUntil = async (needle: string): Promise<void> => {
      while (!received.includes(needle)) {
        const chunk = await reader?.read();
        if (!chunk || chunk.done) return;
        received += decoder.decode(chunk.value);
      }
    };
    await readUntil('unread-count');
    await bookTable();
    await readUntil('notification');
    await reader?.cancel();
    expect(received).toContain('Nova pré-reserva pelo site');
  });
});
