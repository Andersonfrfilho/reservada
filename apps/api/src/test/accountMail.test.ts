// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { desc, eq } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { advanceOrders, guestAccounts, reservationClaimTokens, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';

import { bodiesOf, createChatOpener, optionIdsOf, type BotChat } from './botChatHarness';
import { buildValidCpf } from './cpfFixture';
import { listOutbox, markedSubject, settleMail, waitForMail, type CapturedMail } from './mailSupport';
import { createTestContext, dataOf, signUpGuest, HOOK_TIMEOUT_MILLISECONDS, type SentMessage, type TestContext } from './testApplication';

setDefaultTimeout(30_000);

const SLUG = environment.DEFAULT_TENANT_SLUG;
const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
let context: TestContext;
let tenantId = '';
let dishId = '';
let counter = 0;
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009971' });
const lastOf = (messages: readonly SentMessage[]): SentMessage | undefined => messages.at(-1);

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
  dishId = (await new MenuItemsService(createReservadaCatalogModule(database)).create({ tenantId, input: {
    category: 'Pratos', name: 'Feijoada', description: '', priceCents: 6_000, isAvailable: true, weekdays: [0, 1, 2, 3, 4, 5, 6], serveFrom: null, serveUntil: null, position: 1,
  } })).id;
}, HOOK_TIMEOUT_MILLISECONDS);

afterAll(async () => {
  await context.stop();
});

// An event request up to the name: the next question is the optional e-mail.
async function reachEmailQuestion(chat: BotChat, eventDay: string): Promise<SentMessage[]> {
  await chat.text('oi');
  await chat.tap('reservation_request', 'list');
  await chat.tap('event');
  await chat.tap('none', 'list');
  await chat.text(eventDay);
  await chat.text('50');
  await chat.text('0');
  return chat.tap('profile');
}

// The button of the guest e-mail: label and address (the link is HTML-escaped in the e-mail).
function accountButtonOf(mail: CapturedMail): { readonly label: string; readonly url: URL } {
  const match = /<a href="([^"]*\/conta[^"]*)"[^>]*>([^<]+)<\/a>/.exec(mail.html);
  if (!match?.[1] || !match[2]) throw new Error('no account button in the e-mail');
  return { label: match[2], url: new URL(match[1].replaceAll('&amp;', '&')) };
}

const receiptOf = (params: { readonly email: string; readonly code: string }) =>
  waitForMail((mail) => mail.toAddress === params.email && mail.subject === markedSubject(`Recebemos seu pedido de reserva ${params.code}`));

describe('the robot asks for the e-mail', () => {
  const sharedChat = openChat();

  test('it explains why, refuses a typo, shows the address in the summary and stores it', async () => {
    const asked = await reachEmailQuestion(sharedChat, '20/03');
    expect(lastOf(asked)?.body).toContain('confirmação por e-mail e o acesso à sua área do hóspede');
    expect(optionIdsOf(lastOf(asked))).toEqual(['skip']);
    expect(lastOf(asked)?.options[0]?.title).toBe('⏭️ Pular');
    expect(bodiesOf(await sharedChat.text('isso nao e um email'))).toContain('não parece certo');
    expect(bodiesOf(await sharedChat.text('Maria.Silva@Exemplo.Test'))).toContain('Quer contar mais alguma coisa');
    await sharedChat.tap('skip');
    expect(bodiesOf(await sharedChat.tap('no'))).toContain('✉️ E-mail: maria.silva@exemplo.test');
    await sharedChat.tap('confirm');
    const [row] = await database.select().from(reservations).where(eq(reservations.guestPhone, sharedChat.phone));
    expect(row).toMatchObject({ channel: 'whatsapp', guestEmail: 'maria.silva@exemplo.test' });
  });

  test('the e-mail invites to create the account with a single-use link that carries the address, and the claim links the reservation', async () => {
    const [row] = await database.select().from(reservations).where(eq(reservations.guestPhone, sharedChat.phone));
    const receipt = await receiptOf({ email: 'maria.silva@exemplo.test', code: row?.code ?? '' });
    const button = accountButtonOf(receipt);
    expect(button.label).toBe('Criar minha conta');
    expect(button.url.searchParams.get('email')).toBe('maria.silva@exemplo.test');
    expect(button.url.searchParams.get('modo')).toBe('criar');
    expect(receipt.html).toContain('Crie sua conta com este e-mail');
    const token = button.url.searchParams.get('vincular') ?? '';
    expect(token.length).toBeGreaterThan(20);
    const tokens = await database.select().from(reservationClaimTokens).where(eq(reservationClaimTokens.reservationId, row?.id ?? ''));
    expect(tokens.map((stored) => stored.channel).sort()).toEqual(['email', 'whatsapp']);
    expect(tokens.every((stored) => stored.usedAt === null)).toBe(true);
    counter += 1;
    const cookie = await signUpGuest({ context, slug: SLUG, ip: `account-mail-${counter}`, phone: `3599777${String(1000 + counter)}`, cpf: buildValidCpf(9100 + counter) });
    const claimed = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/reservations/claim`, body: { token }, ip: `account-mail-claim-${counter}`, headers: { cookie } });
    expect(claimed.status).toBe(200);
    expect(dataOf<{ code: string }>(claimed.body).code).toBe(row?.code ?? '');
    const [linked] = await database.select().from(reservations).where(eq(reservations.id, row?.id ?? ''));
    expect(linked?.guestAccountId).not.toBeNull();
    const again = await context.request({ method: 'POST', path: `/v1/public/${SLUG}/guests/me/reservations/claim`, body: { token }, ip: `account-mail-again-${counter}`, headers: { cookie } });
    expect(again.status).toBe(404);
  });

  test('a phone that already gave an address is not asked again and sees it in the summary', async () => {
    await sharedChat.text('oi');
    await sharedChat.tap('reservation_request', 'list');
    await sharedChat.tap('event');
    await sharedChat.tap('none', 'list');
    await sharedChat.text('21/03');
    await sharedChat.text('40');
    await sharedChat.text('0');
    const afterName = await sharedChat.tap('profile');
    expect(bodiesOf(afterName)).toContain('Quer contar mais alguma coisa');
    expect(bodiesOf(afterName)).not.toContain('confirmação por e-mail');
    await sharedChat.tap('skip');
    expect(bodiesOf(await sharedChat.tap('no'))).toContain('✉️ E-mail: maria.silva@exemplo.test');
  });

  test('"Pular" leaves the address empty and sends no guest e-mail', async () => {
    const chat = openChat();
    await reachEmailQuestion(chat, '22/03');
    const row = await (async () => {
      await chat.tap('skip');
      await chat.tap('skip');
      await chat.tap('no');
      await chat.tap('confirm');
      const [created] = await database.select().from(reservations).where(eq(reservations.guestPhone, chat.phone));
      return created;
    })();
    expect(row?.guestEmail).toBeNull();
    await settleMail();
    expect((await listOutbox()).filter((mail) => mail.subject.includes(`Recebemos seu pedido de reserva ${row?.code}`))).toHaveLength(0);
  });

  test('"Corrigir" can change or drop the address before sending', async () => {
    const chat = openChat();
    await reachEmailQuestion(chat, '23/03');
    await chat.text('primeiro@exemplo.test');
    await chat.tap('skip');
    await chat.tap('no');
    const ask = await chat.tap('fix');
    expect(optionIdsOf(lastOf(ask))).toContain('email');
    expect(bodiesOf(await chat.tap('email', 'list'))).toContain('confirmação por e-mail');
    expect(bodiesOf(await chat.text('segundo@exemplo.test'))).toContain('✉️ E-mail: segundo@exemplo.test');
    await chat.tap('confirm');
    const [row] = await database.select().from(reservations).where(eq(reservations.guestPhone, chat.phone));
    expect(row?.guestEmail).toBe('segundo@exemplo.test');
  });
});

describe('the robot link follows the account', () => {
  test('a contact with no account is invited to create one; one who has an account is sent to the guest area, already linked', async () => {
    const invited = openChat();
    await reachEmailQuestion(invited, '24/03');
    await invited.tap('skip');
    await invited.tap('skip');
    await invited.tap('no');
    const inviteDone = await invited.tap('confirm');
    const invite = inviteDone.find((message) => message.link !== undefined);
    expect(invite?.body).toContain('Crie sua conta no site');
    expect(invite?.link?.url).toContain('vincular=');

    const holder = openChat();
    counter += 1;
    const phone = `3599333${String(1000 + counter)}`;
    await signUpGuest({ context, slug: SLUG, ip: `account-mail-bot-${counter}`, phone, cpf: buildValidCpf(9600 + counter) });
    await database.update(guestAccounts).set({ phone: holder.phone }).where(eq(guestAccounts.email, `hospede${phone}@exemplo.test`));
    await reachEmailQuestion(holder, '25/03');
    await holder.tap('skip');
    await holder.tap('skip');
    await holder.tap('no');
    const done = await holder.tap('confirm');
    const button = done.find((message) => message.link !== undefined);
    expect(button?.body).toContain('Veja sua reserva na sua área do hóspede');
    expect(button?.link?.url).not.toContain('vincular');
    const [row] = await database.select().from(reservations).where(eq(reservations.guestPhone, holder.phone));
    expect(row?.guestAccountId).not.toBeNull();
  });
});

describe('the guest e-mail for every channel', () => {
  async function panelReservation(email: string | null, phoneDigits: string) {
    counter += 1;
    return context.application.services.reservationsService.create({
      tenantId, channel: 'panel',
      input: { kind: 'event', packageId: null, guestName: 'Joana Prado', guestPhone: `+5500997${phoneDigits}`, guestEmail: email, checkIn: `2031-0${(counter % 8) + 1}-15`, checkOut: null, guests: 2, notes: '' },
    });
  }

  test('a reservation typed in the panel with an address receives the invitation and its claim link; without an address nothing is sent', async () => {
    const withEmail = await panelReservation('painel@exemplo.test', '10001');
    const receipt = await receiptOf({ email: 'painel@exemplo.test', code: withEmail.code });
    expect(accountButtonOf(receipt).label).toBe('Criar minha conta');
    expect(accountButtonOf(receipt).url.searchParams.get('vincular')).toBeTruthy();
    const withoutEmail = await panelReservation(null, '10002');
    await settleMail();
    expect((await listOutbox()).filter((mail) => mail.subject.includes(withoutEmail.code) && mail.toAddress !== environment.SEED_OWNER_EMAIL)).toHaveLength(0);
  });

  test('someone who already has an account gets no invitation: the reservation goes to it by e-mail, and the e-mail only opens the guest area', async () => {
    counter += 1;
    const phone = `3599666${String(1000 + counter)}`;
    await signUpGuest({ context, slug: SLUG, ip: `account-mail-existing-${counter}`, phone, cpf: buildValidCpf(9300 + counter) });
    const created = await panelReservation(`hospede${phone}@exemplo.test`, '10003');
    const receipt = await receiptOf({ email: `hospede${phone}@exemplo.test`, code: created.code });
    const button = accountButtonOf(receipt);
    expect(button.label).toBe('Acessar minha área');
    expect(button.url.searchParams.has('vincular')).toBe(false);
    expect(receipt.html).not.toContain('Crie sua conta');
    const [row] = await database.select().from(reservations).where(eq(reservations.id, created.id));
    expect(row?.guestAccountId).not.toBeNull();
    expect(await database.select().from(reservationClaimTokens).where(eq(reservationClaimTokens.reservationId, created.id))).toHaveLength(0);
  });

  test('the same phone (nine digit indifferent) links the booking even with another e-mail; two candidate accounts link nothing', async () => {
    counter += 1;
    const phone = `3599555${String(1000 + counter)}`;
    await signUpGuest({ context, slug: SLUG, ip: `account-mail-phone-${counter}`, phone, cpf: buildValidCpf(9400 + counter) });
    const [account] = await database.select({ id: guestAccounts.id }).from(guestAccounts).where(eq(guestAccounts.email, `hospede${phone}@exemplo.test`));
    const linked = await context.application.services.reservationsService.create({
      tenantId, channel: 'panel',
      input: { kind: 'event', packageId: null, guestName: 'Joana', guestPhone: `+55${phone}`, guestEmail: null, checkIn: '2031-10-15', checkOut: null, guests: 2, notes: '' },
    });
    const [row] = await database.select().from(reservations).where(eq(reservations.id, linked.id));
    expect(row?.guestAccountId).toBe(account?.id ?? 'none');
    counter += 1;
    const otherPhone = `3599444${String(1000 + counter)}`;
    await signUpGuest({ context, slug: SLUG, ip: `account-mail-other-${counter}`, phone: otherPhone, cpf: buildValidCpf(9450 + counter) });
    const ambiguous = await context.application.services.reservationsService.create({
      tenantId, channel: 'panel',
      input: { kind: 'event', packageId: null, guestName: 'Joana', guestPhone: `+55${phone}`, guestEmail: `hospede${otherPhone}@exemplo.test`, checkIn: '2031-10-16', checkOut: null, guests: 2, notes: '' },
    });
    const [unlinked] = await database.select().from(reservations).where(eq(reservations.id, ambiguous.id));
    expect(unlinked?.guestAccountId).toBeNull();
    const receipt = await receiptOf({ email: `hospede${otherPhone}@exemplo.test`, code: ambiguous.code });
    expect(accountButtonOf(receipt).label).toBe('Acessar minha área');
    expect(accountButtonOf(receipt).url.searchParams.has('vincular')).toBe(false);
  });

  test('a demo phone is never e-mailed', async () => {
    counter += 1;
    const created = await context.application.services.reservationsService.create({
      tenantId, channel: 'panel',
      input: { kind: 'event', packageId: null, guestName: 'Demo', guestPhone: `+55009000030${String(10 + counter)}`, guestEmail: 'demo@exemplo.test', checkIn: '2031-09-15', checkOut: null, guests: 2, notes: '' },
    });
    await settleMail();
    expect((await listOutbox()).filter((mail) => mail.toAddress === 'demo@exemplo.test' || (mail.subject.includes(created.code) && mail.toAddress !== environment.SEED_OWNER_EMAIL))).toHaveLength(0);
  });
});

describe('the advance order e-mail', () => {
  test('the robot asks the address in the order flow and the receipt carries the sign-up link prefilled (no reservation to link)', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('advance_order', 'list');
    await chat.text('12/12');
    await chat.text('12:30');
    await chat.tap('2', 'list');
    await chat.tap('Pratos', 'list');
    await chat.tap(dishId, 'list');
    await chat.tap('2');
    await chat.tap('finish');
    const asked = await chat.tap('skip');
    expect(lastOf(asked)?.body).toContain('confirmação por e-mail');
    const summary = await chat.text('pedido.robo@exemplo.test');
    expect(bodiesOf(summary)).toContain('✉️ E-mail: pedido.robo@exemplo.test');
    expect(bodiesOf(await chat.tap('confirm'))).toMatch(/```PED-\w+```/);
    const [order] = await database.select().from(advanceOrders).where(eq(advanceOrders.guestEmail, 'pedido.robo@exemplo.test'));
    expect(order?.locale).toBe('pt-BR');
    const mail = await waitForMail((candidate) => candidate.toAddress === 'pedido.robo@exemplo.test' && candidate.subject === markedSubject(`Recebemos seu pedido antecipado ${order?.code}`));
    expect(mail.html).toContain('2x Feijoada');
    expect(mail.html).toContain('R$');
    const button = accountButtonOf(mail);
    expect(button.label).toBe('Criar minha conta');
    expect(button.url.searchParams.get('email')).toBe('pedido.robo@exemplo.test');
    expect(button.url.searchParams.has('vincular')).toBe(false);
  });

  test('an order with no address sends nothing, and a second event for the same order sends no second e-mail', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('advance_order', 'list');
    await chat.text('12/12');
    await chat.text('12:30');
    await chat.tap('2', 'list');
    await chat.tap('Pratos', 'list');
    await chat.tap(dishId, 'list');
    await chat.tap('1');
    await chat.tap('finish');
    await chat.tap('skip');
    await chat.tap('skip');
    await chat.tap('confirm');
    const [bare] = await database.select().from(advanceOrders).where(eq(advanceOrders.customerName, 'Maria Silva')).orderBy(desc(advanceOrders.createdAt)).limit(1);
    expect(bare?.guestEmail).toBeNull();
    await settleMail();
    expect((await listOutbox()).filter((mail) => mail.subject.includes(`Recebemos seu pedido antecipado ${bare?.code}`))).toHaveLength(0);
    const [withEmail] = await database.select().from(advanceOrders).where(eq(advanceOrders.guestEmail, 'pedido.robo@exemplo.test'));
    await context.application.services.mailService.sendGuestOrderMail({ tenantId, orderId: withEmail?.id ?? '' });
    await settleMail();
    expect((await listOutbox()).filter((mail) => mail.subject === markedSubject(`Recebemos seu pedido antecipado ${withEmail?.code}`))).toHaveLength(1);
  });
});

describe('the site table booking with an order', () => {
  test('the guest gets the booking receipt and the order receipt, both pointing to the guest area of the account the CPF already opened', async () => {
    const owner = await context.loginAsOwner();
    const hours = await context.request({ method: 'PUT', path: '/v1/settings/business-hours', token: owner, body: { entries: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, opensAt: '11:00', closesAt: '15:00' })) } });
    expect(hours.status).toBe(200);
    counter += 1;
    const booked = await context.request({
      method: 'POST', path: `/v1/public/${SLUG}/table-bookings`, ip: `account-mail-table-${counter}`,
      body: {
        guestName: 'Hóspede Fictício', guestPhone: `(00) 97777-${String(2000 + counter)}`, guestCpf: buildValidCpf(9500 + counter), guestEmail: 'mesa@exemplo.test',
        date: '2031-02-10', time: '12:30', people: 2, notes: '', acceptsPrivacy: true, items: [{ menuItemId: dishId, quantity: 2 }],
      },
    });
    expect(booked.status).toBe(201);
    const { code, orderCode } = dataOf<{ code: string; orderCode: string }>(booked.body);
    const reservationMail = await receiptOf({ email: 'mesa@exemplo.test', code });
    expect(accountButtonOf(reservationMail).label).toBe('Acessar minha área');
    const orderMail = await waitForMail((mail) => mail.toAddress === 'mesa@exemplo.test' && mail.subject === markedSubject(`Recebemos seu pedido antecipado ${orderCode}`));
    expect(accountButtonOf(orderMail).label).toBe('Acessar minha área');
    expect(orderMail.html).toContain('2x Feijoada');
  });
});
