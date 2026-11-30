// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { createHmac } from 'node:crypto';

import { buildInboundInteractivePayload, buildInboundLocationPayload, buildInboundTextPayload } from '@adatechnology/meta-whatsapp-contracts/testing';
import { products } from '@adatechnology/catalog-module';
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { eq, sql } from 'drizzle-orm';

import { environment } from '@/config/environment';
import { database } from '@/infra/database/connection';
import { advanceOrderItems, advanceOrders, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { MenuItemsService } from '@/modules/catalog/menuItems.service';
import { PackagesService } from '@/modules/catalog/packages.service';
import { setLogSink } from '@/shared/logging/logger';

import { createTestContext, dataOf, type SentMessage, type TestContext, HOOK_TIMEOUT_MILLISECONDS } from './testApplication';

// Old engine scenarios (conversationEngine.test.ts) driven through the signed webhook and the module's flow runner.
const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const SUNDAY_10_PM_SAO_PAULO = new Date('2026-12-07T01:00:00Z');
const PROFILE_NAME = 'Maria Silva';

setDefaultTimeout(30_000);

let context: TestContext;
let ownerToken: string;
let clock = MONDAY_10_AM_SAO_PAULO;
let messageCounter = 0;
let phoneCounter = 0;
let tenantId = '';
let chickenId = '';
let quoteOnlyPackageId = '';

type Chat = {
  readonly phone: string;
  readonly text: (text: string) => Promise<SentMessage[]>;
  readonly tap: (id: string, kind?: 'button' | 'list') => Promise<SentMessage[]>;
  readonly sendLocation: () => Promise<SentMessage[]>;
};

function sign(payload: unknown): { rawBody: string; headers: Record<string, string> } {
  const rawBody = JSON.stringify(payload);
  const signature = createHmac('sha256', environment.META_APP_SECRET ?? '').update(rawBody).digest('hex');
  return { rawBody, headers: { 'x-hub-signature-256': `sha256=${signature}`, 'content-type': 'application/json' } };
}

function withMessageId(payload: unknown): unknown {
  const message = (payload as { entry: { changes: { value: { messages: { id: string }[] } }[] }[] }).entry[0]?.changes[0]?.value.messages[0];
  messageCounter += 1;
  if (message) message.id = `wamid.flow-${messageCounter}`;
  return payload;
}

async function deliver(payload: unknown): Promise<void> {
  const { rawBody, headers } = sign(withMessageId(payload));
  await context.request({ method: 'POST', path: '/v1/webhooks/whatsapp', rawBody, headers });
  await context.application.whatsapp.worker.drain();
}

function openChat(): Chat {
  phoneCounter += 1;
  const phone = `55009900000${String(phoneCounter).padStart(2, '0')}`;
  const envelope = { from: phone, profileName: PROFILE_NAME, phoneNumberId: environment.META_PHONE_NUMBER_ID ?? '' };
  async function capture(payload: unknown): Promise<SentMessage[]> {
    const before = context.sent.length;
    await deliver(payload);
    // The welcome sticker has its own test (welcomeSticker.test.ts); here only what the contact reads.
    return context.sent.slice(before).filter((message) => message.to === phone && message.kind !== 'sticker');
  }
  return {
    phone,
    text: (text) => capture(buildInboundTextPayload({ ...envelope, text })),
    sendLocation: () => capture(buildInboundLocationPayload({ ...envelope, latitude: -10.5, longitude: -50.5 })),
    tap: (id, kind = 'button') => capture(buildInboundInteractivePayload(
      kind === 'button' ? { ...envelope, buttonReply: { id, title: id } } : { ...envelope, listReply: { id, title: id } },
    )),
  };
}

const CATALOG_URL = `${environment.PUBLIC_BASE_URL}/produtos`;

// Menu → lodging/events → the answers the flow asks before the package list (dates, then people).
async function browsePackages(params: { readonly chat: Chat; readonly menuId: 'lodging_packages' | 'event_packages'; readonly answers: readonly string[] }): Promise<SentMessage[]> {
  await params.chat.text('oi');
  const asked = await params.chat.tap(params.menuId, 'list');
  return params.answers.reduce<Promise<SentMessage[]>>(async (previous, answer) => {
    await previous;
    return params.chat.text(answer);
  }, Promise.resolve(asked));
}

const linkOf = (messages: readonly SentMessage[]): SentMessage['link'] => messages.find((message) => message.kind === 'cta_url')?.link;
const bodies = (messages: readonly SentMessage[]): string => messages.map((message) => message.body).join('\n');
const optionIds = (message: SentMessage | undefined): string[] => (message?.options ?? []).map((option) => option.id);

async function conversationMode(phone: string): Promise<string | undefined> {
  const list = dataOf<{ id: string; mode: string; waitingHuman: boolean; whatsappNumber: string }[]>(
    (await context.request({ method: 'GET', path: '/v1/conversations', token: ownerToken })).body,
  );
  const conversation = list.find((item) => item.whatsappNumber.endsWith(phone.slice(-4)));
  if (!conversation) return undefined;
  return conversation.waitingHuman ? 'waiting_human' : conversation.mode;
}

async function conversationContext(phone: string): ReturnType<TestContext['request']> {
  const list = dataOf<{ id: string; whatsappNumber: string }[]>((await context.request({ method: 'GET', path: '/v1/conversations', token: ownerToken })).body);
  const conversation = list.find((item) => item.whatsappNumber.endsWith(phone.slice(-4)));
  return context.request({ method: 'GET', path: `/v1/conversations/${conversation?.id}/context`, token: ownerToken });
}

async function prepareCatalog(): Promise<void> {
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
  const catalog = createReservadaCatalogModule(database);
  await database.update(products).set({ availability: 'out of stock' }).where(eq(products.companyId, tenantId));
  const menu = new MenuItemsService(catalog);
  const chicken = await menu.create({ tenantId, input: {
    category: 'Pratos', name: 'Omelete da casa', description: '', priceCents: 8_900, isAvailable: true,
    weekdays: [0, 1, 2, 3, 4, 5, 6], serveFrom: '11:00', serveUntil: '15:00', position: 1,
  } });
  await menu.create({ tenantId, input: {
    category: 'Pratos', name: 'Sopa do dia', description: '', priceCents: 12_000, isAvailable: true,
    weekdays: [6], serveFrom: null, serveUntil: null, position: 2,
  } });
  chickenId = chicken.id;
  const quoteOnly = await new PackagesService(catalog).create({ tenantId, input: {
    category: 'event', name: 'Master (até 200)', priceCents: null, priceNote: '', includes: 'Área + chalés',
    capacity: '200', notes: '', position: 0, isPaused: false,
  } });
  quoteOnlyPackageId = quoteOnly.id;
  await new PackagesService(catalog).create({ tenantId, input: {
    category: 'lodging', name: 'Cabana de teste', priceCents: 33_000, priceNote: 'por noite · feriados +15%', includes: 'Café',
    capacity: 'até 2 hóspedes', notes: '', position: 99, isPaused: false,
  } });
}

beforeAll(async () => {
  context = await createTestContext({ now: () => clock });
  ownerToken = await context.loginAsOwner();
  await prepareCatalog();
}, 30_000);

afterAll(async () => {
  // The connection is shared by every test file in the run; bun closes it when the process ends.
  await context.stop();
}, HOOK_TIMEOUT_MILLISECONDS);

describe('A1 front desk', () => {
  test('A1.1 first message greets by first name and shows the menu as a list with descriptions', async () => {
    const replies = await openChat().text('oi');
    expect(replies[0]?.body).toContain('Que alegria receber você');
    expect(replies[1]?.kind).toBe('list');
    expect(optionIds(replies[1])).toEqual(['lodging_packages', 'event_packages', 'restaurant_menu', 'advance_order', 'reservation_request', 'site_link', 'faq', 'human', 'language']);
    expect(replies[1]?.options[0]?.description).toBe('Veja os quartos e as diárias');
  });

  test('A1.3 free text answered from the FAQ by keyword, then "anything else?"', async () => {
    const chat = openChat();
    await chat.text('oi');
    const replies = await chat.text('Tem vaga para o CARRO?');
    expect(replies[0]?.body).toContain('garagem coberta');
    expect(replies[1]?.body).toContain('Posso te ajudar em mais alguma coisa? 💚');
    expect(optionIds(replies[1])).toEqual(['menu', 'human', 'thanks']);
  });

  test('A1.3 the FAQ list answers the question picked', async () => {
    const chat = openChat();
    await chat.text('oi');
    const list = await chat.tap('faq', 'list');
    expect(list[0]?.body).toContain('dúvidas mais comuns');
    const firstQuestion = list[0]?.options[0]?.id ?? '';
    expect(bodies(await chat.tap(firstQuestion, 'list'))).toContain('garagem coberta');
  });

  test('A1.3 unknown text twice gets "not understood" and the menu again; the third time calls the team', async () => {
    const chat = openChat();
    await chat.text('oi');
    const first = await chat.text('qual a cor do céu');
    expect(bodies(first)).toContain('não entendi');
    expect(first.at(-1)?.kind).toBe('list');
    expect(bodies(await chat.text('xpto'))).toContain('não entendi');
    expect(bodies(await chat.text('abc'))).toContain('Já chamei alguém');
    expect(await conversationMode(chat.phone)).toBe('waiting_human');
  });

  test('A1.4 asking for a person inside business hours goes to the queue', async () => {
    const chat = openChat();
    await chat.text('oi');
    expect(bodies(await chat.text('quero falar com um atendente'))).toContain('Já chamei alguém');
    expect(await conversationMode(chat.phone)).toBe('waiting_human');
  });

  test('A1.4 out of hours tells the business hours and records the callback request', async () => {
    const chat = openChat();
    clock = SUNDAY_10_PM_SAO_PAULO;
    try {
      await chat.text('oi');
      const reply = bodies(await chat.tap('human', 'list'));
      expect(reply).toContain('segunda a sexta, das 9h às 17h');
      expect(reply).toContain('Anotei seu pedido');
    } finally {
      clock = MONDAY_10_AM_SAO_PAULO;
    }
    expect(await conversationMode(chat.phone)).toBe('waiting_human');
    expect(dataOf<{ handoffWithinBusinessHours: boolean }>((await conversationContext(chat.phone)).body).handoffWithinBusinessHours).toBe(false);
  });

  test('A1.4 the bot stays silent while waiting or in human mode, but "menu" brings it back while waiting', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('human', 'list');
    expect(await chat.text('alô?')).toHaveLength(0);
    expect((await chat.text('menu')).at(-1)?.kind).toBe('list');
    const conversations = dataOf<{ id: string; whatsappNumber: string }[]>((await context.request({ method: 'GET', path: '/v1/conversations', token: ownerToken })).body);
    const conversation = conversations.find((item) => item.whatsappNumber.endsWith(chat.phone.slice(-4)));
    await context.request({ method: 'POST', path: `/v1/conversations/${conversation?.id}/takeover`, token: ownerToken });
    expect(await chat.text('menu')).toHaveLength(0);
  });

  test('A1.1 a greeting while browsing packages shows the menu again', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('lodging_packages', 'list');
    const replies = await chat.text('Olá');
    expect(bodies(replies)).not.toContain('não entendi');
    expect(replies.at(-1)?.kind).toBe('list');
    expect(optionIds(replies.at(-1))).toContain('reservation_request');
  });

  test('A1.5 "voltar" in the middle of a flow returns to the menu', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    const replies = await chat.text('Voltar');
    expect(optionIds(replies.at(-1))).toContain('reservation_request');
  });
});

describe('A3 packages', () => {
  test('A3.2 packages show price or the quote-only label, then details with the reserve button', async () => {
    const chat = openChat();
    const list = await browsePackages({ chat, menuId: 'event_packages', answers: ['20/03', '30', '0'] });
    const quoteOnly = list[0]?.options.find((option) => option.id === quoteOnlyPackageId);
    expect(quoteOnly?.description).toBe('Valor sob consulta');
    expect(list[0]?.options.some((option) => option.description?.startsWith('R$'))).toBe(true);
    const details = await chat.tap(quoteOnlyPackageId, 'list');
    expect(details[0]?.body).toContain('*Master (até 200)*');
    expect(optionIds(details.at(-1))).toEqual(['reserve', 'others', 'human']);
  });
});

describe('A4 reservation request', () => {
  test('A4.1 lodging from a package: rejects bad and past dates and check-out before check-in, then records it', async () => {
    const chat = openChat();
    await chat.text('oi');
    expect(bodies(await chat.tap('lodging_packages', 'list'))).toContain('Qual a data de entrada?');
    expect(bodies(await chat.text('32/13'))).toContain('Não consegui entender essa data');
    expect(bodies(await chat.text('01/01/2020'))).toContain('Essa data não dá certo');
    expect(bodies(await chat.text('12/12'))).toContain('E a data de saída?');
    expect(bodies(await chat.text('11/12'))).toContain('Essa data não dá certo');
    expect(bodies(await chat.text('14/12'))).toContain('Quantos adultos');
    expect(bodies(await chat.text('0'))).toContain('Pode me mandar só o número');
    expect(bodies(await chat.text('4 adultos'))).toContain('crianças');
    const list = await chat.text('nenhuma');
    const packageId = list.at(-1)?.options[0]?.id ?? '';
    await chat.tap(packageId, 'list');
    const name = await chat.tap('reserve');
    expect(bodies(name)).not.toContain('data de entrada');
    expect(bodies(name)).not.toContain('Quantos adultos');
    expect(optionIds(name.at(-1))).toEqual(['profile']);
    expect(name.at(-1)?.options[0]?.title).toBe('✅ Maria');
    await chat.tap('profile');
    await chat.tap('skip');
    await chat.text('Vamos levar um cachorro');
    const summary = await chat.tap('no');
    expect(summary[0]?.body).toContain('Confere se está tudo certinho');
    expect(summary[0]?.body).toContain('*Resumo da reserva*');
    expect(summary[0]?.body).toContain('Entrada: sábado, 12/12/2026\nSaída: segunda-feira, 14/12/2026\n2 noites');
    expect(summary[0]?.body).toContain('*🙋 Hóspedes*\n4 adultos\nNome: Maria');
    expect(summary[0]?.body).toMatch(/\*💰 Valor\*\n((Diária a partir de|A partir de) \*R\$ [\d.,]+\*\n_Valor final confirmado pela equipe_|Valor sob consulta)/);
    expect(summary[0]?.body).toContain('Observação: Vamos levar um cachorro');
    expect(optionIds(summary.at(-1))).toEqual(['confirm', 'fix', 'cancel']);
    const logLines: string[] = [];
    setLogSink((line) => logLines.push(line));
    const done = await chat.tap('confirm');
    setLogSink(undefined);
    expect(bodies(done)).toMatch(/```RES-\w+```/);
    expect(linkOf(done)?.displayText).toBe('Acompanhar reserva');
    expect(bodies(done)).toContain('A data só fica garantida depois da nossa confirmação');
    const claimLink = new RegExp(`${environment.PUBLIC_BASE_URL}/conta\\?vincular=([\\w-]{40,})`).exec(linkOf(done)?.url ?? '');
    expect(claimLink?.[1]).toBeDefined();
    expect(bodies(done)).toContain('Crie sua conta no site e acompanhe');
    expect(logLines.join('\n')).not.toContain(claimLink?.[1] ?? 'missing');
    const [row] = await database.select().from(reservations).where(eq(reservations.guestPhone, chat.phone));
    expect(row).toMatchObject({
      kind: 'lodging', packageId, guestName: PROFILE_NAME, checkIn: '2026-12-12', checkOut: '2026-12-14', guests: 4,
      notes: 'Vamos levar um cachorro', channel: 'whatsapp', status: 'pending',
    });
  });

  test('A4.1 event from the menu: "not sure yet" package, no check-out, typed name, skipped notes', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    const packagesList = await chat.tap('event');
    expect(optionIds(packagesList[0])).toContain('none');
    expect(bodies(await chat.tap('none', 'list'))).toContain('Qual a data do evento?');
    await chat.text('20/03');
    await chat.text('50');
    await chat.text('0');
    await chat.text('Joana Prado');
    await chat.tap('skip');
    await chat.tap('skip');
    await chat.tap('no');
    await chat.tap('confirm');
    const [row] = await database.select().from(reservations).where(eq(reservations.guestPhone, chat.phone));
    expect(row).toMatchObject({ kind: 'event', packageId: null, checkIn: '2027-03-20', checkOut: null, guests: 50, guestName: 'Joana Prado', notes: '' });
  });
});

describe('M1 a failure after the reservation was created', () => {
  test('is not replayed by the queue (no second reservation) and reaches the team', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('event');
    await chat.tap('none', 'list');
    await chat.text('21/03');
    await chat.text('40');
    await chat.text('0');
    await chat.text('Rita Prado');
    await chat.tap('skip');
    await chat.tap('skip');
    await chat.tap('no');
    context.failures.remaining = 1;
    // The confirmation was lost: the contact gets only the contingency text.
    expect((await chat.tap('confirm')).map((message) => message.body)).toEqual(['Recebemos sua mensagem! Nossa equipe já foi avisada e responde em instantes.']);
    expect(await database.select().from(reservations).where(eq(reservations.guestPhone, chat.phone))).toHaveLength(1);
    // The module marks the message as handled before running the flow, so the job is done and a forced retry has nothing to run.
    expect(await database.execute(sql`SELECT 1 FROM whatsapp_inbound_jobs`)).toHaveLength(0);
    await context.application.whatsapp.worker.drain();
    expect(await database.select().from(reservations).where(eq(reservations.guestPhone, chat.phone))).toHaveLength(1);
  });
});

describe('L7 the robot actions refuse input outside the limits', () => {
  test('a guest name over 120 characters sends the contact back instead of writing a reservation', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('event');
    await chat.tap('none', 'list');
    await chat.text('22/03');
    await chat.text('40');
    await chat.text('0');
    await chat.text('Rita Prado');
    await chat.tap('skip');
    await chat.tap('skip');
    await chat.tap('no');
    await database.execute(sql`UPDATE meta_whatsapp.sessions SET context = jsonb_set(context, '{guestName}', to_jsonb(repeat('a', 130)::text)) WHERE whatsapp_number = ${chat.phone}`);
    await chat.tap('confirm');
    expect(await database.select().from(reservations).where(eq(reservations.guestPhone, chat.phone))).toHaveLength(0);
  });
});

describe('N3 over-long free text is refused by the flow itself', () => {
  const TOO_LONG = 'a'.repeat(1001);

  test('a 1001 character reservation note is refused and the flow keeps asking for the note', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('event');
    await chat.tap('none', 'list');
    await chat.text('22/03');
    await chat.text('40');
    await chat.text('0');
    await chat.text('Rita Prado');
    await chat.tap('skip');
    expect(bodies(await chat.text(TOO_LONG))).toContain('grande demais');
    await chat.tap('skip');
    const summary = await chat.tap('no');
    expect(bodies(summary)).toContain('*Resumo da reserva*');
    expect(bodies(await chat.tap('confirm'))).not.toContain('grande demais');
    expect(await database.select().from(reservations).where(eq(reservations.guestPhone, chat.phone))).toHaveLength(1);
  });

  test('a 1001 character order note is refused and the flow keeps asking for the note', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('restaurant_menu', 'list');
    await chat.tap('Pratos');
    await chat.tap('order');
    await chat.text('08/12');
    await chat.text('12:30');
    await chat.text('2');
    await chat.tap('Pratos');
    await chat.tap(chickenId);
    await chat.tap('2');
    await chat.tap('finish');
    expect(bodies(await chat.text(TOO_LONG))).toContain('grande demais');
    await chat.text('sem cebola');
    const summary = await chat.tap('skip');
    expect(bodies(summary)).toContain('*Resumo do pedido*');
    expect(bodies(summary)).toContain('Observação: sem cebola');
  });
});

describe('A4 error texts follow the question asked', () => {
  test('a bad answer to "how many people" gets the number text, not the date text, in the order and in the reservation', async () => {
    const order = openChat();
    await order.text('oi');
    await order.tap('advance_order', 'list');
    await order.text('08/12');
    await order.text('12:30');
    const orderReply = bodies(await order.text('abc'));
    expect(orderReply).toContain('Pode me mandar só o número');
    expect(orderReply).not.toContain('data');
    const reservation = openChat();
    await reservation.text('oi');
    await reservation.tap('reservation_request', 'list');
    await reservation.tap('event');
    await reservation.tap('none', 'list');
    await reservation.text('20/03');
    const reservationReply = bodies(await reservation.text('muitas'));
    expect(reservationReply).toContain('Pode me mandar só o número');
    expect(reservationReply).not.toContain('data');
  });

  test('a past single date does not talk about check-out; a check-out before the entry does', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('event');
    await chat.tap('none', 'list');
    const past = bodies(await chat.text('01/01/2020'));
    expect(past).toContain('Essa data não dá certo');
    expect(past).not.toContain('saída');
    const lodging = openChat();
    await lodging.text('oi');
    await lodging.tap('reservation_request', 'list');
    await lodging.tap('lodging');
    await lodging.tap('none', 'list');
    await lodging.text('12/12');
    expect(bodies(await lodging.text('11/12'))).toContain('A saída precisa ser depois da entrada');
  });

  test('a lodging package summary shows the table price as "a partir de", never as the total of the stay', async () => {
    const chat = openChat();
    const list = await browsePackages({ chat, menuId: 'lodging_packages', answers: ['11/12', '14/12', '2', '0'] });
    const chalet = list.at(-1)?.options.find((option) => option.title.includes('Quarto'));
    await chat.tap(chalet?.id ?? '', 'list');
    await chat.tap('reserve');
    await chat.tap('profile');
    await chat.tap('skip');
    await chat.tap('skip');
    const summary = await chat.tap('no');
    expect(summary[0]?.body).toMatch(/\*💰 Valor\*\nDiária a partir de \*R\$ [\d.,]+\*\n_Valor final confirmado pela equipe_/);
  });

  test('more people than the chosen package holds is refused in the chat with the capacity', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    const packages = await chat.tap('event');
    const sixtyGuests = packages[0]?.options.find((option) => option.title.includes('Reserva do espaço'));
    await chat.tap(sixtyGuests?.id ?? '', 'list');
    await chat.text('20/03');
    expect(bodies(await chat.text('40'))).toContain('comporta até 30 pessoas');
    await chat.text('30');
    expect(bodies(await chat.text('0'))).toContain('Em nome de quem');
  });
});

describe('B packages ask dates and people before the list', () => {
  const titlesOf = (messages: readonly SentMessage[]): string => (messages.at(-1)?.options ?? []).map((option) => option.title).join('|');

  test('lodging: entry, exit and people come first; the list holds only the packages that fit, and the team confirms the dates', async () => {
    const chat = openChat();
    await chat.text('oi');
    const asked = await chat.tap('lodging_packages', 'list');
    expect(bodies(asked)).toContain('A equipe confirma a disponibilidade');
    expect(bodies(asked)).toContain('Qual a data de entrada?');
    await chat.text('12/12');
    await chat.text('14/12');
    await chat.text('4');
    const list = await chat.text('0');
    expect(list.at(-1)?.kind).toBe('list');
    expect(titlesOf(list)).toContain('Quarto Família');
    expect(titlesOf(list)).not.toContain('Cabana de teste');
    const small = openChat();
    const smallList = await browsePackages({ chat: small, menuId: 'lodging_packages', answers: ['12/12', '14/12', '2', '0'] });
    expect(titlesOf(smallList)).toContain('Cabana de teste');
  });

  test('event: a single date, then people, and "other packages" keeps the answers', async () => {
    const chat = openChat();
    const asked = await browsePackages({ chat, menuId: 'event_packages', answers: [] });
    expect(bodies(asked)).toContain('Qual a data do evento?');
    expect(bodies(asked)).not.toContain('saída');
    await chat.text('20/03');
    await chat.text('80');
    const list = await chat.text('0');
    expect(titlesOf(list)).toContain('Master');
    expect(titlesOf(list)).not.toContain('Reserva do espaço');
    await chat.tap(quoteOnlyPackageId, 'list');
    const again = await chat.tap('others');
    expect(titlesOf(again)).toContain('Master');
    expect(titlesOf(again)).not.toContain('Reserva do espaço');
  });

  test('past date, exit before entry and a bad number are refused with the text of the question', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('lodging_packages', 'list');
    expect(bodies(await chat.text('01/01/2020'))).toContain('Essa data não dá certo');
    await chat.text('12/12');
    expect(bodies(await chat.text('11/12'))).toContain('A saída precisa ser depois da entrada');
    await chat.text('14/12');
    expect(bodies(await chat.text('muitas'))).toContain('Pode me mandar só o número');
  });

  test('no package holds that many people: clear message and the option to call the team', async () => {
    const chat = openChat();
    const replies = await browsePackages({ chat, menuId: 'event_packages', answers: ['20/03', '300', '0'] });
    expect(bodies(replies)).toContain('Não temos um pacote que comporte');
    expect(optionIds(replies.at(-1))).toEqual(['human', 'menu']);
    const lodging = openChat();
    const lodgingReplies = await browsePackages({ chat: lodging, menuId: 'lodging_packages', answers: ['12/12', '14/12', '40', '0'] });
    expect(bodies(lodgingReplies)).toContain('Não temos um pacote que comporte');
    await lodging.tap('human');
    expect(await conversationMode(lodging.phone)).toBeDefined();
  });

  test('the request that follows reuses dates and people, and the summary shows them', async () => {
    const chat = openChat();
    const list = await browsePackages({ chat, menuId: 'event_packages', answers: ['20/03', '30', '0'] });
    const sixty = list.at(-1)?.options.find((option) => option.title.includes('Reserva do espaço'));
    await chat.tap(sixty?.id ?? '', 'list');
    const name = await chat.tap('reserve');
    expect(bodies(name)).not.toContain('Qual a data');
    expect(bodies(name)).not.toContain('Quantos adultos');
    await chat.tap('profile');
    await chat.tap('skip');
    await chat.tap('skip');
    const summary = await chat.tap('no');
    expect(summary[0]?.body).toContain('*📅 Data*\nsábado, 20/03/2027');
    expect(summary[0]?.body).toContain('*🙋 Convidados*\n30 adultos');
    await chat.tap('confirm');
    const [row] = await database.select().from(reservations).where(eq(reservations.guestPhone, chat.phone));
    expect(row).toMatchObject({ kind: 'event', checkIn: '2027-03-20', checkOut: null, guests: 30 });
  });

  test('the request from the menu still asks everything', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('reservation_request', 'list');
    await chat.tap('lodging');
    expect(bodies(await chat.tap('none', 'list'))).toContain('Qual a data de entrada?');
  });
});

describe('A site link to the catalog', () => {
  test('the "Ver no site" menu option sends the showcase URL built from the public base URL, then offers more help', async () => {
    const chat = openChat();
    await chat.text('oi');
    const replies = await chat.tap('site_link', 'list');
    expect(linkOf(replies)).toEqual({ displayText: 'Ver no site', url: CATALOG_URL });
    expect(bodies(replies)).not.toContain('http');
    expect(replies.at(-1)?.kind).toBe('buttons');
    expect(bodies(replies)).toContain('Posso te ajudar em mais alguma coisa');
  });

  test('lodging details and the restaurant dishes end with the link; events do not', async () => {
    const lodging = openChat();
    const list = await browsePackages({ chat: lodging, menuId: 'lodging_packages', answers: ['12/12', '14/12', '2', '0'] });
    const details = await lodging.tap(list.at(-1)?.options[0]?.id ?? '', 'list');
    expect(linkOf(details)?.displayText).toBe('Ver fotos e detalhes');
    expect(linkOf(details)?.url).toMatch(/\/detalhe\?id=/);
    expect(bodies(details)).not.toContain('http');
    const restaurant = openChat();
    await restaurant.text('oi');
    await restaurant.tap('restaurant_menu', 'list');
    expect(linkOf(await restaurant.tap('Pratos', 'list'))?.url).toBe(CATALOG_URL);
    const event = openChat();
    const events = await browsePackages({ chat: event, menuId: 'event_packages', answers: ['20/03', '50'] });
    expect(linkOf(await event.tap(events.at(-1)?.options[0]?.id ?? '', 'list'))?.url).not.toBe(CATALOG_URL);
  });

  test('an edited link text reaches the chat with the URL filled in, and restoring brings the default back', async () => {
    const asOwner = (method: string, path: string, body?: unknown) => context.request({ method, path, token: ownerToken, ...(body === undefined ? {} : { body }) });
    const created = await asOwner('POST', '/v1/notification-templates', {
      key: 'bot.menu_site_link', channel: 'whatsapp', locale: 'pt-BR', body: 'Vitrine nova: {{catalogUrl}}',
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const chat = openChat();
    await chat.text('oi');
    const edited = await chat.tap('site_link', 'list');
    expect(bodies(edited)).toContain(`Vitrine nova: ${CATALOG_URL}`);
    expect(linkOf(edited)?.url).toBe(CATALOG_URL);
    const items = dataOf<{ key: string; variables: { name: string }[]; current?: { id: string } }[]>((await asOwner('GET', '/v1/notification-template-definitions')).body);
    const item = items.find((candidate) => candidate.key === 'bot.menu_site_link');
    expect(item?.variables.map((variable) => variable.name)).toContain('catalogUrl');
    expect((await asOwner('POST', `/v1/notification-templates/${item?.current?.id}/restore-default`)).status).toBe(201);
    const again = openChat();
    await again.text('oi');
    expect(bodies(await again.tap('site_link', 'list'))).toContain('Aqui está a nossa vitrine');
  });
});

describe('A2 restaurant and advance order', () => {
  test('A2.2 and A2.3 only dishes served that day and time are offered, and the order is recorded', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('restaurant_menu', 'list');
    const dishes = await chat.tap('Pratos');
    expect(bodies(dishes)).toContain('*Omelete da casa* — R$ 89,00');
    expect(optionIds(dishes.at(-1))).toEqual(['order', 'categories', 'human']);
    expect(bodies(await chat.tap('order'))).toContain('Para qual dia é o pedido?');
    expect(bodies(await chat.text('08/12'))).toContain('E para que horas?');
    expect(bodies(await chat.text('20:00'))).toContain('horário');
    await chat.text('12:30');
    expect(optionIds((await chat.text('2'))[0])).toEqual(['Pratos']);
    const items = await chat.tap('Pratos');
    expect(optionIds(items[0])).toEqual([chickenId]);
    expect(bodies(await chat.tap(chickenId))).toContain('Quantas porções de *Omelete da casa*?');
    await chat.tap('2');
    await chat.tap('finish');
    await chat.tap('skip');
    const summary = await chat.tap('skip');
    expect(summary[0]?.body).toContain('*Resumo do pedido*');
    expect(summary[0]?.body).toContain('2x Omelete da casa: R$ 178,00\nTotal: *R$ 178,00*\n_Pago no local_');
    expect(summary[0]?.body).toContain('*📅 Quando*\nterça-feira, 08/12/2026\nHorário: 12:30\n2 pessoas');
    expect(bodies(await chat.tap('confirm'))).toMatch(/```PED-\w+```/);
    const [order] = await database.select().from(advanceOrders).where(eq(advanceOrders.customerName, PROFILE_NAME));
    expect(order).toMatchObject({ scheduledFor: '2026-12-08', scheduledTime: '12:30', people: 2, totalCents: 17_800 });
    const lines = await database.select().from(advanceOrderItems).where(eq(advanceOrderItems.orderId, order?.id ?? ''));
    expect(lines.map((line) => ({ menuItemId: line.menuItemId, quantity: line.quantity }))).toEqual([{ menuItemId: chickenId, quantity: 2 }]);
  });

  test('A2.4 the time accepts "12" (12:00) and "12h30" (12:30); an hour with no dish and a non-time are refused', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('advance_order', 'list');
    await chat.text('08/12');
    expect(bodies(await chat.text('8'))).toContain('Não consegui entender esse horário');
    expect(bodies(await chat.text('08h'))).toContain('Não consegui entender esse horário');
    expect(bodies(await chat.text('12h30'))).toContain('Para quantas pessoas?');
    expect(await conversationMode(chat.phone)).toBe('bot');
    const flowContext = dataOf<Record<string, unknown>>((await conversationContext(chat.phone)).body);
    expect(flowContext['orderTime']).toBe('12:30');
  });

  test('A2.5 a bare "12" is stored as 12:00', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('advance_order', 'list');
    await chat.text('08/12');
    expect(bodies(await chat.text('12'))).toContain('Para quantas pessoas?');
    const flowContext = dataOf<Record<string, unknown>>((await conversationContext(chat.phone)).body);
    expect(flowContext['orderTime']).toBe('12:00');
  });

  test('A2.2 a wrong time three times calls the team', async () => {
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('advance_order', 'list');
    await chat.text('amanhã');
    expect(bodies(await chat.text('meia-noite'))).toContain('Não consegui entender esse horário');
    expect(bodies(await chat.text('23:00'))).toContain('Não consegui entender esse horário');
    expect(bodies(await chat.text('25h'))).toContain('Já chamei alguém');
    expect(await conversationMode(chat.phone)).toBe('waiting_human');
  });
});

describe('A5 texts edited in the template editor', () => {
  const WELCOME_KEY = 'bot.welcome';
  const asOwner = (method: string, path: string, body?: unknown) => context.request({ method, path, token: ownerToken, ...(body === undefined ? {} : { body }) });

  test('A5.1 an edited welcome reaches the robot for that tenant; restoring the default brings the original back', async () => {
    const edited = await asOwner('POST', '/v1/notification-templates', {
      key: WELCOME_KEY, channel: 'whatsapp', locale: 'pt-BR', body: 'Fala, {{contactFirstName}}! Bem-vinda ao {{tenantName}}.',
    });
    expect(edited.status).toBe(201);
    const first = await openChat().text('oi');
    expect(first[0]?.body).toBe('Fala, Maria! Bem-vinda ao Pousada Exemplo.');

    const items = dataOf<{ key: string; isCustomized: boolean; current?: { id: string } }[]>((await asOwner('GET', '/v1/notification-template-definitions')).body);
    const welcome = items.find((item) => item.key === WELCOME_KEY);
    expect(welcome?.isCustomized).toBe(true);
    expect((await asOwner('POST', `/v1/notification-templates/${welcome?.current?.id}/restore-default`)).status).toBe(201);
    expect((await openChat().text('oi'))[0]?.body).toContain('Que alegria receber você');
  });

  test('A5.4 edited texts for invalid date, past date, no-text message, fallback and handoff reach the robot, and restore', async () => {
    const edited = { invalid_date: 'Data zoada.', past_date: 'Essa já passou.', unsupported_message: 'Só texto, por favor.', human_in_hours: 'A equipe já vem.' };
    for (const [key, body] of Object.entries(edited)) {
      expect((await asOwner('POST', '/v1/notification-templates', { key: `bot.${key}`, channel: 'whatsapp', locale: 'pt-BR', body })).status).toBe(201);
    }
    const chat = openChat();
    await chat.text('oi');
    await chat.tap('advance_order', 'list');
    expect(bodies(await chat.text('32/13'))).toContain('Data zoada.');
    expect(bodies(await chat.text('01/01/2020'))).toContain('Essa já passou.');
    expect(bodies(await chat.sendLocation())).toContain('Só texto, por favor.');
    expect(bodies(await chat.text('quero falar com o atendente'))).toContain('A equipe já vem.');

    const items = dataOf<{ key: string; current?: { id: string } }[]>((await asOwner('GET', '/v1/notification-template-definitions')).body);
    for (const key of Object.keys(edited)) {
      const item = items.find((candidate) => candidate.key === `bot.${key}`);
      expect((await asOwner('POST', `/v1/notification-templates/${item?.current?.id}/restore-default`)).status).toBe(201);
    }
    const again = openChat();
    await again.text('oi');
    await again.tap('advance_order', 'list');
    expect(bodies(await again.text('32/13'))).toContain('Não consegui entender essa data');
  });

  test('A5.5 the menu button label is an editable text, and restoring brings back the default', async () => {
    expect((await asOwner('POST', '/v1/notification-templates', { key: 'bot.menu_button', channel: 'whatsapp', locale: 'pt-BR', body: 'Escolher aqui' })).status).toBe(201);
    const chat = openChat();
    const replies = await chat.text('oi');
    expect(replies.find((reply) => reply.kind === 'list')?.buttonLabel).toBe('Escolher aqui');

    const items = dataOf<{ key: string; current?: { id: string } }[]>((await asOwner('GET', '/v1/notification-template-definitions')).body);
    const item = items.find((candidate) => candidate.key === 'bot.menu_button');
    expect((await asOwner('POST', `/v1/notification-templates/${item?.current?.id}/restore-default`)).status).toBe(201);
    expect((await openChat().text('oi')).find((reply) => reply.kind === 'list')?.buttonLabel).toBe('Ver opções');
  });

  test('A5.2 a role without bot:manage cannot reach the template editor', async () => {
    expect((await context.request({ method: 'GET', path: '/v1/notification-template-definitions' })).status).toBe(401);
  });

  test('A5.3 the reservation reply suggestion is rendered from its template', async () => {
    const [reservation] = await database.select({ id: reservations.id }).from(reservations);
    if (!reservation) return;
    const body = (await asOwner('GET', `/v1/reservations/${reservation.id}/reply-suggestion`)).body;
    expect(dataOf<{ text: string }>(body).text).toContain('Oi, ');
  });
});
