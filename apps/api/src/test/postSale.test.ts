// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { evolutionLines, guestAccounts, postSaleMessages, postSaleOptOuts, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { localInstant } from '@/modules/postSale/postSaleSchedule';
import { selectMealSlot } from '@/modules/postSale/mealOffer';

import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

setDefaultTimeout(90_000);

const sent: { to: string; text: string }[] = [];
const line = { state: 'open' as 'open' | 'close' };
let context: TestContext;
let ownerToken = '';

// The Evolution server in memory: one connected line that records what it sends.
const evolutionFetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (url.pathname === '/instance/create') return Response.json({ hash: 'line-token' }, { status: 201 });
  if (url.pathname.startsWith('/instance/connectionState/')) return Response.json({ instance: { state: line.state } });
  if (url.pathname === '/instance/fetchInstances') return Response.json([{ ownerJid: '5534999990000@s.whatsapp.net' }]);
  if (url.pathname.startsWith('/message/sendText/')) {
    const body = JSON.parse(String(init?.body ?? '{}')) as { number?: string; text?: string };
    sent.push({ to: body.number ?? '', text: body.text ?? '' });
    return Response.json({ key: { id: `msg-${sent.length}` } }, { status: 201 });
  }
  return new Response(null, { status: 404 });
}) as typeof fetch;

const settingsBody = (isEnabled: boolean) => ({
  isEnabled, returnCouponCode: 'VOLTA10',
  milestones: {
    before_check_in: { isEnabled: true, dayOffset: -2, time: '10:00' }, welcome: { isEnabled: true, dayOffset: 0, time: '16:00' }, farewell: { isEnabled: true, dayOffset: 0, time: '11:00' },
    review: { isEnabled: true, dayOffset: 1, time: '10:00' }, return_coupon: { isEnabled: true, dayOffset: 30, time: '10:00' },
  },
});

async function confirmedReservation(phone: string): Promise<string> {
  const created = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: {
    kind: 'lodging', packageId: null, guestName: 'Hóspede Pós-venda Fictício', guestPhone: phone, guestEmail: null, checkIn: '2034-03-10', checkOut: '2034-03-12', adults: 2, children: 0, childrenAges: [], notes: '',
  } });
  const id = dataOf<{ id: string }>(created.body).id;
  expect((await context.request({ method: 'POST', path: `/v1/reservations/${id}/status`, token: ownerToken, body: { status: 'confirmed', note: '' } })).status).toBe(200);
  return id;
}

async function waitForPostSaleJobs(reservationId: string, minimum: number): Promise<void> {
  const deadline = Date.now() + 8_000;
  const queue = context.application.reservationJobs.queue;
  while (Date.now() < deadline) {
    const jobs = await queue.listByReference({ type: 'reservation', id: reservationId });
    if (jobs.filter((job) => job.kind === 'post_sale').length >= minimum) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('post-sale jobs were not scheduled');
}

async function runPostSaleJobs(reservationId: string): Promise<void> {
  const queue = context.application.reservationJobs.queue;
  const jobs = (await queue.listByReference({ type: 'reservation', id: reservationId })).filter((job) => job.kind === 'post_sale' && job.status === 'pending');
  await Promise.all(jobs.map((job) => queue.reschedule({ idempotencyKey: job.idempotencyKey, runAt: new Date() })));
  await context.application.reservationJobs.worker.runOnce();
}

beforeAll(async () => {
  context = await createTestContext({ environmentOverride: { EVOLUTION_BASE_URL: 'https://evolution.example.test', EVOLUTION_GLOBAL_API_KEY: 'global-key-for-tests-0001' }, evolutionFetch });
  ownerToken = await context.loginAsOwner();
  await context.request({ method: 'POST', path: '/v1/whatsapp/evolution-lines', token: ownerToken, body: { label: 'Pós-venda' } });
  await context.request({ method: 'PUT', path: '/v1/company/review-link', token: ownerToken, body: { reviewUrl: 'https://g.page/r/exemplo/review' } });
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await database.delete(postSaleMessages);
  await database.delete(postSaleOptOuts);
  await database.delete(evolutionLines);
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('post-sale on the Evolution line', () => {
  test('local time in the company zone becomes the right instant', () => {
    expect(localInstant({ isoDate: '2034-03-08', time: '10:00', timeZone: 'America/Sao_Paulo' }).toISOString()).toBe('2034-03-08T13:00:00.000Z');
  });

  test('off by default: confirming a stay schedules nothing', async () => {
    const id = await confirmedReservation('41998760001');
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await database.select().from(postSaleMessages).where(eq(postSaleMessages.reservationId, id))).toHaveLength(0);
  });

  test('turned on: each milestone of a confirmed stay is scheduled and sent through the line with the way out', async () => {
    expect((await context.request({ method: 'PUT', path: '/v1/post-sale/settings', token: ownerToken, body: settingsBody(true) })).status).toBe(200);
    const id = await confirmedReservation('41998760002');
    await waitForPostSaleJobs(id, 5);
    const rows = await database.select().from(postSaleMessages).where(eq(postSaleMessages.reservationId, id));
    expect(rows.map((row) => row.milestone).sort()).toEqual(['before_check_in', 'farewell', 'return_coupon', 'review', 'welcome']);
    await runPostSaleJobs(id);
    const after = await database.select().from(postSaleMessages).where(eq(postSaleMessages.reservationId, id));
    expect(after.every((row) => row.status === 'sent')).toBe(true);
    const mine = sent.filter((message) => message.to.endsWith('41998760002'));
    expect(mine).toHaveLength(5);
    expect(mine.some((message) => message.text.includes('VOLTA10'))).toBe(true);
    expect(mine.some((message) => message.text.includes('https://g.page/r/exemplo/review'))).toBe(true);
    expect(mine.every((message) => message.text.includes('/nao-receber?t='))).toBe(true);
    const list = (await context.request({ method: 'GET', path: '/v1/post-sale/messages?page=1&perPage=10', token: ownerToken })).body as { data: { status: string }[]; pagination: { total: number } };
    expect(list.pagination.total).toBeGreaterThanOrEqual(5);
  });

  test('the guest who taps the link gets nothing more; a cancelled stay gets nothing either', async () => {
    const optOutUrl = sent.find((message) => message.to.endsWith('41998760002'))?.text.match(/nao-receber\?t=(\S+)/)?.[1] ?? '';
    const slug = (await database.execute<{ slug: string }>(sql`SELECT slug FROM tenants LIMIT 1`))[0]?.slug ?? '';
    expect((await context.request({ method: 'POST', path: `/v1/public/${slug}/post-sale/opt-out`, body: { token: decodeURIComponent(optOutUrl) } })).status).toBe(200);
    const second = await confirmedReservation('41998760002');
    await waitForPostSaleJobs(second, 5);
    await runPostSaleJobs(second);
    expect((await database.select().from(postSaleMessages).where(eq(postSaleMessages.reservationId, second))).every((row) => row.status === 'skipped')).toBe(true);
    const third = await confirmedReservation('41998760003');
    expect((await context.request({ method: 'POST', path: `/v1/reservations/${third}/status`, token: ownerToken, body: { status: 'cancelled', note: 'teste' } })).status).toBe(200);
    expect(sent.filter((message) => message.to.endsWith('41998760003'))).toHaveLength(0);
  });

  test('no connected line: the milestone is marked failed and retried, and the team can send it again', async () => {
    line.state = 'close';
    const id = await confirmedReservation('41998760004');
    await waitForPostSaleJobs(id, 5);
    await runPostSaleJobs(id);
    const failed = await database.select().from(postSaleMessages).where(eq(postSaleMessages.reservationId, id));
    expect(failed.every((row) => row.status === 'failed')).toBe(true);
    line.state = 'open';
    const messageId = failed[0]?.id ?? '';
    expect((await context.request({ method: 'POST', path: `/v1/post-sale/messages/${messageId}/resend`, token: ownerToken })).status).toBe(204);
    await runPostSaleJobs(id);
    expect((await database.select().from(postSaleMessages).where(eq(postSaleMessages.id, messageId)))[0]?.status).toBe('sent');
  });

  test('the pre-arrival reminder offers a dish for the first eligible meal only with consent', async () => {
    const accepted = await confirmedReservation('41998760005');
    const declined = await confirmedReservation('41998760006');
    const [stay] = await database.select().from(reservations).where(eq(reservations.id, accepted));
    if (!stay) throw new Error('missing test stay');
    const tenant = await context.application.services.tenantsService.findById(stay.tenantId);
    const now = new Date();
    const [guest] = await database.insert(guestAccounts).values({ tenantId: tenant.id, name: 'Hóspede fictício', phone: stay.guestPhone, offersConsentAt: now }).returning();
    if (!guest) throw new Error('missing test guest');
    await database.update(reservations).set({ guestAccountId: guest.id, offersConsentAt: now }).where(eq(reservations.id, accepted));
    await database.update(reservations).set({ guestAccountId: guest.id }).where(eq(reservations.id, declined));

    const siteSettings = { ...tenant.siteSettings, stay: { checkIn: '14h', checkOut: '11h', breakfast: 'Café da manhã incluso' },
      tableBooking: { ...tenant.siteSettings.tableBooking, slots: [
        { label: 'Café da manhã', times: ['08:00'] }, { label: 'Almoço', times: ['12:00'] }, { label: 'Jantar', times: ['19:00'] },
      ] } };
    await database.update(tenants).set({ businessHours: [], businessExceptions: [], siteSettings }).where(eq(tenants.id, tenant.id));
    const menu = new MenuItemsService(createReservadaCatalogModule(database));
    const base = { description: '', priceCents: 3500, isAvailable: true, weekdays: [0, 1, 2, 3, 4, 5, 6], position: 0 };
    const lunch = await menu.create({ tenantId: tenant.id, input: { ...base, category: 'Almoço', name: 'Prato do almoço', serveFrom: '11:00', serveUntil: '13:00' } });
    const dinner = await menu.create({ tenantId: tenant.id, input: { ...base, category: 'Jantar', name: 'Prato do jantar', serveFrom: '18:00', serveUntil: '21:00' } });
    const breakfast = await menu.create({ tenantId: tenant.id, input: { ...base, category: 'Café da manhã', name: 'Cesta de café', serveFrom: '07:00', serveUntil: '10:00' } });
    const selection = { tenant: { ...tenant, siteSettings, businessHours: [], businessExceptions: [] },
      now, checkIn: stay.checkIn, checkOut: stay.checkOut, departure: '11:00', included: '', items: [breakfast, lunch, dinner] };
    expect(selectMealSlot({ ...selection, arrival: '07:00' })?.meal).toBe('lunch');
    expect(selectMealSlot({ ...selection, arrival: '14:00' })?.meal).toBe('dinner');
    expect(selectMealSlot({ ...selection, arrival: '14:00', items: [lunch] })?.date).toBe('2034-03-11');
    expect(selectMealSlot({ ...selection, arrival: '14:00', items: [breakfast] })).toBeUndefined();

    await waitForPostSaleJobs(accepted, 5);
    await waitForPostSaleJobs(declined, 5);
    await runPostSaleJobs(accepted);
    await runPostSaleJobs(declined);
    const forGuest = sent.filter((message) => message.to.endsWith('41998760005'));
    const offers = forGuest.filter((message) => message.text.includes('pedidoHora='));
    expect(offers).toHaveLength(1);
    expect(offers[0]?.text).toContain('Prato do jantar');
    expect(offers[0]?.text).toContain('pedidoData=2034-03-10&pedidoHora=19%3A00');
    expect(offers[0]?.text).not.toContain('Prato do almoço');
    expect(sent.filter((message) => message.to.endsWith('41998760006')).some((message) => message.text.includes('pedidoHora='))).toBe(false);
  });
});
