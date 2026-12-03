// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, like, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { reservations, tenants, whatsappOutboundJobs, type SiteSettings } from '@/infra/database/schema';
import type { ReservationView } from '@/modules/reservations/reservation.types';
import { createGuestTemplateSender, GUEST_SITE_QUOTE_TEMPLATE, GUEST_SITE_REQUEST_TEMPLATE, isGuestMessagingDelivered, registerGuestSiteRequestWhatsApp } from '@/modules/whatsapp/guestSiteRequestWhatsApp';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const SLUG = environment.DEFAULT_TENANT_SLUG;
const KEY_PREFIX = 'wa:guest-site-request:';

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken = '';
let tenantId = '';
let originalSettings: SiteSettings | undefined;
let counter = 0;

async function setSwitch(isEnabled: boolean | undefined): Promise<void> {
  const { guestNotifications: _previous, ...rest } = originalSettings!;
  await database.update(tenants).set({ siteSettings: isEnabled === undefined ? rest : { ...rest, guestNotifications: { isSiteRequestWhatsAppEnabled: isEnabled } } }).where(eq(tenants.id, tenantId));
}

async function bookFromSite(endpoint: 'reservation-requests' | 'quote-requests' = 'reservation-requests'): Promise<{ readonly id: string; readonly phone: string }> {
  counter += 1;
  const phone = `5500977750${String(counter).padStart(2, '0')}`;
  const body = {
    kind: 'lodging', guestName: 'Maria Exemplo', guestPhone: phone, guestEmail: null, guestCpf: buildValidCpf(7500 + counter), checkIn: '2031-05-10', checkOut: '2031-05-12', guests: 2, notes: '', acceptsPrivacy: true,
  };
  expect((await context.request({ method: 'POST', path: `/v1/public/${SLUG}/${endpoint}`, ip: `guest-wa-${counter}`, body })).status).toBe(201);
  const [row] = await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.guestPhone, phone));
  return { id: row?.id ?? '', phone };
}

const jobsOf = (reservationId: string) => database.select().from(whatsappOutboundJobs).where(eq(whatsappOutboundJobs.idempotencyKey, `${KEY_PREFIX}${reservationId}`));
const templatesTo = (phone: string) => context.sent.filter((message) => message.to === phone && message.kind === 'template');

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const [tenant] = await database.select({ id: tenants.id, siteSettings: tenants.siteSettings }).from(tenants).where(eq(tenants.slug, SLUG));
  tenantId = tenant?.id ?? '';
  originalSettings = tenant?.siteSettings;
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => {
  if (originalSettings) await database.update(tenants).set({ siteSettings: originalSettings }).where(eq(tenants.id, tenantId));
  await database.delete(whatsappOutboundJobs).where(like(whatsappOutboundJobs.idempotencyKey, `${KEY_PREFIX}%`));
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('WhatsApp summary of a site request', () => {
  test('on (default): one job with only references, sent by the worker through the conversation, idempotent by reservation', async () => {
    await setSwitch(undefined);
    const { id, phone } = await bookFromSite();
    const jobs = await jobsOf(id);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ kind: 'template', reservationId: id, templateName: GUEST_SITE_REQUEST_TEMPLATE, body: '', sessionId: null, actorId: null, status: 'pending' });
    expect(templatesTo(phone)).toHaveLength(0);
    await context.application.whatsapp.outbound.drain();
    expect(templatesTo(phone)).toHaveLength(1);
    expect((await jobsOf(id))[0]?.status).toBe('sent');
    const again = await context.application.whatsapp.outbound.enqueueGuestTemplate({ tenantId, reservationId: id, templateName: GUEST_SITE_REQUEST_TEMPLATE, idempotencyKey: `${KEY_PREFIX}${id}` });
    expect(again.isNew).toBe(false);
    await context.application.whatsapp.outbound.drain();
    expect(await jobsOf(id)).toHaveLength(1);
    expect(templatesTo(phone)).toHaveLength(1);
  });

  test('off: nothing is queued', async () => {
    await setSwitch(false);
    const { id, phone } = await bookFromSite();
    expect(await jobsOf(id)).toHaveLength(0);
    await context.application.whatsapp.outbound.drain();
    expect(templatesTo(phone)).toHaveLength(0);
    const quote = await bookFromSite('quote-requests');
    expect(await jobsOf(quote.id)).toHaveLength(0);
  });

  test('a quote from the site queues orcamento_recebido once, and a stay still queues reserva_recebida', async () => {
    await setSwitch(true);
    const quote = await bookFromSite('quote-requests');
    expect(await jobsOf(quote.id)).toMatchObject([{ kind: 'template', templateName: GUEST_SITE_QUOTE_TEMPLATE, status: 'pending' }]);
    await context.application.whatsapp.outbound.drain();
    expect(templatesTo(quote.phone)).toHaveLength(1);
    await context.application.whatsapp.outbound.drain();
    expect(templatesTo(quote.phone)).toHaveLength(1);
    const stay = await bookFromSite();
    expect(await jobsOf(stay.id)).toMatchObject([{ templateName: GUEST_SITE_REQUEST_TEMPLATE }]);
  });

  test('a panel booking and a site table booking queue nothing', async () => {
    await setSwitch(true);
    const created = await context.request({ method: 'POST', path: '/v1/reservations', token: ownerToken, body: {
      kind: 'lodging', packageId: null, guestName: 'Maria Exemplo', guestPhone: '00977774001', guestEmail: null, checkIn: '2031-06-12', checkOut: '2031-06-16', guests: 2, notes: '',
    } });
    expect(created.status).toBe(201);
    expect(await jobsOf(dataOf<{ id: string }>(created.body).id)).toHaveLength(0);
    const table = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/table-bookings`, ip: 'guest-wa-table', body: {
      guestName: 'Maria Exemplo', guestPhone: '(00) 97777-4002', guestCpf: buildValidCpf(7590), date: '2031-02-10', time: '12:30', people: 2, acceptsPrivacy: true,
    } });
    expect(table.status).toBe(201);
    const [row] = await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, dataOf<{ code: string }>(table.body).code));
    expect(await jobsOf(row?.id ?? '')).toHaveLength(0);
  });

  test('a temporary failure keeps the job queued with backoff; when every try fails it is marked failed and the team is told', async () => {
    await setSwitch(true);
    const { id, phone } = await bookFromSite();
    context.failures.remaining = 100;
    await context.application.whatsapp.outbound.drain();
    expect(await jobsOf(id)).toMatchObject([{ status: 'pending', attempts: 1 }]);
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await database.execute(sql`UPDATE whatsapp_outbound_jobs SET run_at = now()`);
      await context.application.whatsapp.outbound.drain();
    }
    expect(await jobsOf(id)).toMatchObject([{ status: 'failed', failureCode: 'exhausted' }]);
    const notices = dataOf<{ title: string; payload: { link?: string } }[]>((await context.request({ method: 'GET', path: '/v1/notifications', token: ownerToken })).body);
    expect(notices.some((notice) => notice.title === 'Resumo do pedido não enviado')).toBe(true);
    context.failures.remaining = 0;
    expect(templatesTo(phone)).toHaveLength(0);
  });
});

describe('registration rules around Meta approval', () => {
  function register(approved: ReadonlySet<string> | undefined, guestPhone = '5500977749999') {
    const queued: string[] = [];
    const reservationsService = { onCreated: undefined } as unknown as Parameters<typeof registerGuestSiteRequestWhatsApp>[0]['reservationsService'];
    registerGuestSiteRequestWhatsApp({
      reservationsService,
      tenantsService: { getSiteSettings: async () => ({}) } as unknown as Parameters<typeof registerGuestSiteRequestWhatsApp>[0]['tenantsService'],
      outbound: { enqueueGuestTemplate: async (job) => { queued.push(job.idempotencyKey); return { jobId: 'job', isNew: true }; } },
      approvedTemplates: { approvedNames: async () => approved, approvedLanguages: async () => undefined, categories: async () => new Map() },
    });
    const view = { id: 'reservation-1', channel: 'site', requestType: 'reservation', status: 'pending', guestName: 'Maria Exemplo', guestPhone, code: 'R-1', checkIn: '2031-05-10', checkOut: '2031-05-12' } as unknown as ReservationView;
    return { queued, announce: () => reservationsService.onCreated?.(tenantId, view) };
  }

  test('not approved by Meta: skipped; approved: queued; unknown: queued and Meta answers', async () => {
    const notApproved = register(new Set(['outro_modelo']));
    await notApproved.announce();
    expect(notApproved.queued).toEqual([]);
    const approved = register(new Set([GUEST_SITE_REQUEST_TEMPLATE]));
    await approved.announce();
    expect(approved.queued).toEqual([`${KEY_PREFIX}reservation-1`]);
    const unknown = register(undefined);
    await unknown.announce();
    expect(unknown.queued).toEqual([`${KEY_PREFIX}reservation-1`]);
  });

  test('a demo phone and a failing queue never break the booking', async () => {
    const demo = register(undefined, '5500900003001');
    await demo.announce();
    expect(demo.queued).toEqual([]);
    const reservationsService = { onCreated: undefined } as unknown as Parameters<typeof registerGuestSiteRequestWhatsApp>[0]['reservationsService'];
    registerGuestSiteRequestWhatsApp({
      reservationsService, tenantsService: { getSiteSettings: async () => ({}) } as never,
      outbound: { enqueueGuestTemplate: async () => { throw new Error('database down'); } }, approvedTemplates: { approvedNames: async () => undefined, approvedLanguages: async () => undefined, categories: async () => new Map() },
    });
    const view = { id: 'r2', channel: 'site', requestType: 'reservation', status: 'pending', guestName: 'Maria Exemplo', guestPhone: '5500977749998', code: 'R-2', checkIn: '2031-05-10', checkOut: '2031-05-12' } as unknown as ReservationView;
    await expect(reservationsService.onCreated?.(tenantId, view)).resolves.toBeUndefined();
  });
});

describe('automatic guest messages outside production', () => {
  test('staging and development only log; production and an absent APP_ENV deliver', () => {
    expect(isGuestMessagingDelivered('staging')).toBe(false);
    expect(isGuestMessagingDelivered('development')).toBe(false);
    expect(isGuestMessagingDelivered('production')).toBe(true);
    expect(isGuestMessagingDelivered(undefined)).toBe(true);
  });

  test('with delivery off the sender never calls WhatsApp', async () => {
    await setSwitch(undefined);
    const { id } = await bookFromSite();
    const calls: unknown[] = [];
    const sender = createGuestTemplateSender({ database, conversationsService: { sendSystemTemplate: async (call) => { calls.push(call); } }, isDeliveryEnabled: false });
    await sender({ tenantId, reservationId: id, templateName: GUEST_SITE_REQUEST_TEMPLATE });
    expect(calls).toHaveLength(0);
    const delivering = createGuestTemplateSender({ database, conversationsService: { sendSystemTemplate: async (call) => { calls.push(call); } }, isDeliveryEnabled: true });
    await delivering({ tenantId, reservationId: id, templateName: GUEST_SITE_REQUEST_TEMPLATE });
    expect(calls).toHaveLength(1);
  });
});
