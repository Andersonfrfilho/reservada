// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';

import { database } from '@/infra/database/connection';
import { reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import { eq } from 'drizzle-orm';

import { bodiesOf, createChatOpener, optionIdsOf } from './botChatHarness';
import { buildValidCpf } from './cpfFixture';
import { createTestContext, dataOf, HOOK_TIMEOUT_MILLISECONDS, signUpGuest, type TestContext } from './testApplication';
import { environment } from '@/config/environment';

// Whoever writes in the chat is only who the channel proves: the WhatsApp number (signed by Meta) or the signed-in guest account. A phone typed in a form or in the
// site chat proves nothing, so it never opens a reservation, a payment link or a boleto.
setDefaultTimeout(60_000);

const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
let context: TestContext;
let tenantId = '';
let ownerToken = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009971' });
const VICTIM_PHONE = '+5500997199001';

type WidgetRow = { direction: string; content: string; payload: { rows?: { id: string; title: string }[] } };
const widgetTranscript = async (sessionId: string) => dataOf<WidgetRow[]>((await context.request({ method: 'GET', path: `/v1/widget/sessions/${sessionId}/messages` })).body);
const widgetSay = (sessionId: string, text: string) => context.request({ method: 'POST', path: `/v1/widget/sessions/${sessionId}/messages`, body: { text } });
const startWidget = async () => dataOf<{ sessionId: string }>((await context.request({ method: 'POST', path: '/v1/widget/sessions' })).body).sessionId;
const outboundText = (rows: readonly WidgetRow[]) => rows.filter((row) => row.direction === 'outbound').map((row) => `${row.content} ${JSON.stringify(row.payload)}`).join('\n');

let victim: { code: string; id: string };

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
  ownerToken = await context.loginAsOwner();
  const switches = await context.request({ method: 'GET', path: '/v1/company/switches', token: ownerToken });
  await context.request({ method: 'PUT', path: '/v1/company/switches', token: ownerToken, body: { ...dataOf<Record<string, boolean>>(switches.body), isSiteChatEnabled: true } });
  const input = { category: 'lodging' as const, priceCents: 45_000, priceNote: '', includes: '', capacity: '6', notes: '', position: 1, isPaused: false, name: 'Casa Identidade' };
  const packageId = (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId, input })).id;
  const created = await context.application.services.reservationsService.create({
    tenantId, channel: 'whatsapp',
    input: { kind: 'lodging', packageId, guestName: 'Vitima Silva', guestPhone: VICTIM_PHONE, guestEmail: null, checkIn: '2026-12-11', checkOut: '2026-12-13', guests: 2, reservedTime: null, notes: '' },
  });
  await database.update(reservations).set({ status: 'confirmed' }).where(eq(reservations.id, created.id));
  victim = { code: created.code, id: created.id };
}, HOOK_TIMEOUT_MILLISECONDS);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

describe('WhatsApp: only the number that signed the message sees and changes its own reservation', () => {
  test('another number gets no "Minha reserva", and typing the code or asking to change the date reveals and changes nothing', async () => {
    const stranger = openChat();
    expect(optionIdsOf((await stranger.text('oi')).at(-1))).not.toContain('my_reservation');
    const replies = [...await stranger.text(victim.code), ...await stranger.text('Minha reserva'), ...await stranger.text('quero trocar a data da reserva ' + victim.code)];
    const said = bodiesOf(replies);
    for (const secret of [victim.code, 'Casa Identidade', 'Vitima', VICTIM_PHONE.slice(1)]) expect(said).not.toContain(secret);
    const [row] = await database.select().from(reservations).where(eq(reservations.id, victim.id));
    expect(row).toMatchObject({ checkIn: '2026-12-11', checkOut: '2026-12-13', status: 'confirmed' });
  });
});

describe('site chat: a typed phone proves nothing', () => {
  test('a visitor never sees a reservation of a phone typed in the chat, nor its code, package or payment link', async () => {
    const graphBefore = context.graphRequests.length;
    const sessionId = await startWidget();
    await widgetSay(sessionId, 'Oi');
    await widgetSay(sessionId, VICTIM_PHONE);
    await widgetSay(sessionId, 'Minha reserva');
    await widgetSay(sessionId, victim.code);
    await widgetSay(sessionId, 'quero o boleto e o link de pagamento da reserva ' + victim.code);
    const rows = await widgetTranscript(sessionId);
    const said = outboundText(rows);
    expect(rows.filter((row) => row.direction === 'outbound').flatMap((row) => row.payload.rows ?? []).map((option) => option.id)).not.toContain('my_reservation');
    for (const secret of [victim.code, 'Casa Identidade', 'Vitima', VICTIM_PHONE.slice(1), '/conta', 'boleto/']) expect(said).not.toContain(secret);
    expect(context.graphRequests).toHaveLength(graphBefore);
  });

  test('a chat of the signed-in guest account does not open the reservation of somebody else either', async () => {
    const cookie = await signUpGuest({ context, slug: environment.DEFAULT_TENANT_SLUG, phone: '+55 41 99876-1212', cpf: buildValidCpf(2610), ip: 'chat-identity-guest' });
    const started = await context.request({ method: 'POST', path: `/v1/public/${environment.DEFAULT_TENANT_SLUG}/guests/me/chat-session`, ip: 'chat-identity-guest', headers: { cookie } });
    const sessionId = dataOf<{ sessionId: string }>(started.body).sessionId;
    await widgetSay(sessionId, 'Minha reserva');
    await widgetSay(sessionId, victim.code);
    const said = outboundText(await widgetTranscript(sessionId));
    for (const secret of [victim.code, 'Casa Identidade', 'Vitima']) expect(said).not.toContain(secret);
  });
});

describe('links and payments of a reservation belong to the signed-in owner', () => {
  const slug = environment.DEFAULT_TENANT_SLUG;
  test('the guest area (where the card and boleto links open) answers 404 to anyone but the owner, and to nobody without a session', async () => {
    const stranger = await signUpGuest({ context, slug, phone: '+55 41 99876-3434', cpf: buildValidCpf(2611), ip: 'chat-identity-stranger' });
    for (const path of [`/v1/public/${slug}/guests/me/reservations/${victim.code}/payment`, `/v1/public/${slug}/guests/me/reservations/${victim.code}/payment/methods`]) {
      expect([401, 404]).toContain((await context.request({ method: 'GET', path, ip: 'chat-identity-1' })).status);
      expect((await context.request({ method: 'GET', path, ip: 'chat-identity-2', headers: { cookie: stranger } })).status).toBe(404);
    }
    const payer = { cpf: buildValidCpf(2612), address: { postalCode: '01001-000', street: 'Rua Ficticia', number: '10', city: 'Cidade Exemplo', state: 'sp' } };
    const boletoPath = `/v1/public/${slug}/guests/me/reservations/${victim.code}/payment/boleto`;
    expect((await context.request({ method: 'POST', path: boletoPath, ip: 'chat-identity-3', headers: { cookie: stranger }, body: payer })).status).toBe(404);
    expect((await context.request({ method: 'PUT', path: `/v1/public/${slug}/guests/me/reservations/${victim.code}/payment/method`, ip: 'chat-identity-4', headers: { cookie: stranger }, body: { paymentMethod: 'pix' } })).status).toBe(404);
  });

  test('a claim link cannot be used by a signed-in stranger to take the reservation of the owner', async () => {
    const stranger = await signUpGuest({ context, slug, phone: '+55 41 99876-5656', cpf: buildValidCpf(2613), ip: 'chat-identity-claim' });
    const claim = await context.request({ method: 'POST', path: `/v1/public/${slug}/guests/me/reservations/claim`, ip: 'chat-identity-5', headers: { cookie: stranger }, body: { token: 'not-a-real-token-0123456789abcdef' } });
    expect([400, 404]).toContain(claim.status);
  });
});
