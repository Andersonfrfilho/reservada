// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { marketingAttributions, reservations, whatsappConversationAttributions } from '@/infra/database/schema';
import { AttributionsService } from '@/modules/marketing/attributions.service';
import { WhatsAppAttributionRecorder } from '@/modules/marketing/whatsappAttribution';

import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, type TestContext } from './testApplication';

const SLUG = environment.DEFAULT_TENANT_SLUG;
let context: TestContext;
let ownerToken: string;
let tenantId: string;
let recorder: WhatsAppAttributionRecorder;
let ipCounter = 0;

async function siteCode(fields: Record<string, string>): Promise<string> {
  ipCounter += 1;
  const response = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/attributions`, ip: `wa-${ipCounter}`, body: fields });
  return dataOf<{ code: string }>(response.body).code;
}

// A site request from this phone: the reservation is tagged by the conversation link, since it carries no code of its own.
async function reservationFor(phoneDigits: string, seed: number, checkIn = '2032-05-10') {
  ipCounter += 1;
  const local = phoneDigits.slice(2);
  const response = await context.request({
    method: 'POST', path: `/v1/public/${SLUG}/reservation-requests`, ip: `wa-${ipCounter}`,
    body: { kind: 'event', guestName: 'Paulo Reis', guestPhone: `(${local.slice(0, 2)}) ${local.slice(2, 7)}-${local.slice(7)}`, guestEmail: `wa${seed}@teste.local`, guestCpf: buildValidCpf(700 + seed), checkIn, checkOut: null, guests: 10, notes: '', acceptsPrivacy: true },
  });
  expect(response.status).toBe(201);
  const code = dataOf<{ code: string }>(response.body).code;
  const [row] = await database.select({ attributionId: reservations.attributionId }).from(reservations).where(eq(reservations.code, code));
  return { code, attributionId: row?.attributionId ?? null };
}

beforeAll(async () => {
  context = await createTestContext();
  ownerToken = await context.loginAsOwner();
  const tenant = await context.application.services.tenantsService.findBySlug(SLUG);
  tenantId = tenant.id;
  recorder = new WhatsAppAttributionRecorder(new AttributionsService(database));
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

describe('conversation attribution', () => {
  test('the code in the first message links the conversation, and a later reservation of that phone inherits the origin', async () => {
    const code = await siteCode({ utm_source: 'instagram', utm_campaign: 'verao' });
    await recorder.recordInbound({ companyId: tenantId, whatsappNumber: '5500977770201', sessionId: undefined, message: { text: { body: `Olá! (cód. ${code})` } }, text: `Olá! (cód. ${code})` });
    const reservation = await reservationFor('5500977770201', 1);
    expect(reservation.attributionId).not.toBeNull();
    const [attribution] = await database.select().from(marketingAttributions).where(eq(marketingAttributions.id, reservation.attributionId ?? ''));
    expect(attribution).toMatchObject({ code, utmSource: 'instagram' });
  });

  test('a message without a code, or with an unknown one, links nothing', async () => {
    await recorder.recordInbound({ companyId: tenantId, whatsappNumber: '5500977770202', sessionId: undefined, message: {}, text: 'Quero reservar' });
    await recorder.recordInbound({ companyId: tenantId, whatsappNumber: '5500977770202', sessionId: undefined, message: {}, text: 'Olá (cód. ZZZZZZ)' });
    expect((await reservationFor('5500977770202', 2)).attributionId).toBeNull();
  });

  test('a click-to-WhatsApp referral becomes a meta_ctwa attribution, once per click id', async () => {
    const referral = { source_type: 'ad', source_id: '120200', source_url: 'https://fb.me/x', headline: 'Fim de semana', ctwa_clid: 'AfX9-click' };
    const message = { text: { body: 'Oi' }, referral };
    await recorder.recordInbound({ companyId: tenantId, whatsappNumber: '5500977770203', sessionId: undefined, message, text: 'Oi' });
    await recorder.recordInbound({ companyId: tenantId, whatsappNumber: '5500977770203', sessionId: undefined, message, text: 'Oi' });
    const rows = await database.select().from(marketingAttributions).where(eq(marketingAttributions.ctwaClid, 'AfX9-click'));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ kind: 'meta_ctwa', referralHeadline: 'Fim de semana', referralSourceId: '120200' });
    const links = await database.select().from(whatsappConversationAttributions).where(eq(whatsappConversationAttributions.phone, '5500977770203'));
    expect(links).toHaveLength(1);
    expect((await reservationFor('5500977770203', 3)).attributionId).toBe(rows[0]?.id ?? 'missing');
  });

  test('only a link made in the last 30 days counts, and the latest one wins', async () => {
    const older = await siteCode({ utm_source: 'google' });
    const newer = await siteCode({ utm_source: 'facebook' });
    const text = (code: string): string => `Oi (cód. ${code})`;
    await recorder.recordInbound({ companyId: tenantId, whatsappNumber: '5500977770204', sessionId: undefined, message: {}, text: text(older) });
    await database.execute(sql`UPDATE whatsapp_conversation_attributions SET created_at = now() - interval '31 days' WHERE phone = '5500977770204'`);
    expect((await reservationFor('5500977770204', 4)).attributionId).toBeNull();
    await recorder.recordInbound({ companyId: tenantId, whatsappNumber: '5500977770204', sessionId: undefined, message: {}, text: text(newer) });
    const chosen = (await reservationFor('5500977770204', 4)).attributionId;
    const [row] = await database.select({ code: marketingAttributions.code }).from(marketingAttributions).where(eq(marketingAttributions.id, chosen ?? ''));
    expect(row?.code).toBe(newer);
  });
});

describe('order attribution scope', () => {
  test('the reservation origin is only read within the tenant that owns the reservation', async () => {
    const code = await siteCode({ utm_source: 'google' });
    await recorder.recordInbound({ companyId: tenantId, whatsappNumber: '5500977770207', sessionId: undefined, message: {}, text: `Oi (cód. ${code})` });
    const { code: reservationCode, attributionId } = await reservationFor('5500977770207', 7, '2032-06-14');
    expect(attributionId).not.toBeNull();
    const [row] = await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, reservationCode));
    const service = new AttributionsService(database);
    const unknownContact = '00000000-0000-4000-8000-000000000001';
    expect(await service.resolveForOrder({ tenantId, contactId: unknownContact, reservationId: row?.id })).toBe(attributionId ?? undefined);
    expect(await service.resolveForOrder({ tenantId: '00000000-0000-4000-8000-000000000002', contactId: unknownContact, reservationId: row?.id })).toBeUndefined();
  });
});

describe('origin in the panel', () => {
  test('the reservation detail and the export carry the origin, read-only', async () => {
    const code = await siteCode({ utm_source: 'newsletter', utm_medium: 'email', utm_campaign: 'natal' });
    await recorder.recordInbound({ companyId: tenantId, whatsappNumber: '5500977770205', sessionId: undefined, message: {}, text: `Oi (cód. ${code})` });
    const created = await reservationFor('5500977770205', 6);
    const detail = dataOf<{ origin: { label: string; source: string; medium: string; campaign: string } | null }>((await context.request({ method: 'GET', path: `/v1/reservations/${await idOf(created.code)}`, token: ownerToken })).body);
    expect(detail.origin).toEqual({ label: 'newsletter · natal', source: 'newsletter', medium: 'email', campaign: 'natal' });
    const exported = await context.application.router.handle(new Request('http://localhost/v1/exports/reservations?format=csv&scope=all', { headers: { authorization: `Bearer ${ownerToken}` } }), '127.0.0.1');
    const lines = (await exported?.text() ?? '').split(/\r?\n/);
    const header = lines[0] ?? '';
    for (const column of ['Origem (fonte)', 'Origem (mídia)', 'Origem (campanha)']) expect(header).toContain(column);
    const row = lines.find((line) => line.includes(created.code)) ?? '';
    expect(row).toContain('newsletter');
    expect(row).toContain('natal');
  });
});

async function idOf(reservationCode: string): Promise<string> {
  const [row] = await database.select({ id: reservations.id }).from(reservations).where(eq(reservations.code, reservationCode));
  return row?.id ?? '';
}
