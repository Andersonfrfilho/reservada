// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { describe, expect, test } from 'bun:test';

import { BOT_TEXT_DEFINITIONS, BOT_TEXT_KEYS, type BotTextKey } from '../shared/botTexts.constant';
import { runConversationStep } from './conversationEngine';
import type {
  BotContext, BotMenuItem, BotPackage, ConversationData, ConversationMode, CreateOrderRequest, CreateReservationRequest,
  InboundInput, OutgoingMessage, StepResult,
} from './engine.types';

const TEXTS = Object.fromEntries(BOT_TEXT_KEYS.map((key) => [key, BOT_TEXT_DEFINITIONS[key].defaultBody])) as Record<BotTextKey, string>;
const MONDAY_10_AM_SAO_PAULO = new Date('2026-12-07T13:00:00Z');
const SUNDAY_10_PM_SAO_PAULO = new Date('2026-12-07T01:00:00Z');

const PACKAGES: BotPackage[] = [
  { id: 'p1', category: 'lodging', name: 'Fim de semana na Casa da Roça', priceCents: 450_000, priceNote: '', includes: 'Casa + Sede', capacity: '8 hóspedes', notes: '' },
  { id: 'p2', category: 'event', name: 'Master (até 200)', priceCents: null, priceNote: '', includes: 'Área + chalés', capacity: '200', notes: '' },
];
const MENU_ITEMS: BotMenuItem[] = [
  { id: 'm1', category: 'Pratos', name: 'Frango caipira', description: '', priceCents: 8_900, weekdays: [0, 1, 2, 3, 4, 5, 6], serveFrom: '11:00', serveUntil: '15:00' },
  { id: 'm2', category: 'Pratos', name: 'Leitoa à pururuca', description: '', priceCents: 12_000, weekdays: [6], serveFrom: null, serveUntil: null },
];

type Harness = {
  readonly reservations: CreateReservationRequest[];
  readonly orders: CreateOrderRequest[];
  readonly text: (text: string) => Promise<StepResult | undefined>;
  readonly reply: (replyId: string) => Promise<StepResult | undefined>;
  readonly setMode: (mode: ConversationMode) => void;
};

function createHarness(options: { readonly now?: Date } = {}): Harness {
  const reservations: CreateReservationRequest[] = [];
  const orders: CreateOrderRequest[] = [];
  let state = 'start';
  let data: ConversationData = {};
  let mode: ConversationMode = 'bot';
  const context: BotContext = {
    tenantName: 'Sítio da Véinha',
    timezone: 'America/Sao_Paulo',
    businessHours: [1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, opensAt: '08:00', closesAt: '18:00' })),
    now: options.now ?? MONDAY_10_AM_SAO_PAULO,
    texts: TEXTS,
    menuOptions: [
      { id: 'o1', title: '🏡 Hospedagem', description: '', action: 'lodging_packages', replyText: '' },
      { id: 'o2', title: '🎉 Eventos', description: '', action: 'event_packages', replyText: '' },
      { id: 'o3', title: '🍲 Restaurante', description: '', action: 'restaurant_menu', replyText: '' },
      { id: 'o4', title: '📝 Pedido de reserva', description: '', action: 'reservation_request', replyText: '' },
    ],
    contactName: 'Maria Silva',
    isFirstContact: true,
    ports: {
      listPackages: async (category) => PACKAGES.filter((item) => item.category === category),
      listMenuItems: async () => MENU_ITEMS,
      listFaq: async () => [{ id: 'f1', question: 'Aceita pet?', answer: 'Sim, na Casa da Roça 🐶', keywords: ['pet', 'cachorro'] }],
      createReservation: async (request) => { reservations.push(request); return { code: 'R-0001' }; },
      createOrder: async (request) => { orders.push(request); return { code: 'P-0001', totalCents: 0 }; },
    },
  };
  async function send(input: InboundInput): Promise<StepResult | undefined> {
    const result = await runConversationStep({ input, state, data, context, mode });
    if (result) {
      state = result.state;
      data = result.data;
      mode = result.mode ?? mode;
    }
    return result;
  }
  return {
    reservations,
    orders,
    text: (text) => send({ kind: 'text', text }),
    reply: (replyId) => send({ kind: 'reply', replyId, title: replyId }),
    setMode: (next) => { mode = next; },
  };
}

function bodies(result: StepResult | undefined): string {
  return (result?.replies ?? []).map((message: OutgoingMessage) => message.body).join('\n');
}

describe('conversation engine', () => {
  test('A1.1 first message greets by first name and shows the menu as a list', async () => {
    const result = await createHarness().text('oi');
    expect(result?.replies[0]?.body).toContain('Oi, Maria!');
    const menu = result?.replies[1];
    expect(menu?.kind).toBe('list');
    if (menu?.kind === 'list') expect(menu.options.map((option) => option.id)).toEqual(['menu:o1', 'menu:o2', 'menu:o3', 'menu:o4']);
  });

  test('A1.3 free text answered from the FAQ by keyword, without accents or case', async () => {
    const harness = createHarness();
    await harness.text('oi');
    expect(bodies(await harness.text('Posso levar meu CACHORRO?'))).toContain('Sim, na Casa da Roça');
  });

  test('A1.3 unknown text twice shows the menu again, the third time calls the team', async () => {
    const harness = createHarness();
    await harness.text('oi');
    expect(bodies(await harness.text('qual a cor do céu'))).toContain('não entendi');
    await harness.text('xpto');
    const third = await harness.text('abc');
    expect(third?.mode).toBe('waiting_human');
  });

  test('A1.4 asking for a person inside business hours goes to the queue', async () => {
    const harness = createHarness();
    await harness.text('oi');
    const result = await harness.text('quero falar com um atendente');
    expect(result?.mode).toBe('waiting_human');
    expect(bodies(result)).toContain('Já chamei alguém');
  });

  test('A1.4 out of hours tells the business hours and records the callback', async () => {
    const harness = createHarness({ now: SUNDAY_10_PM_SAO_PAULO });
    const result = await harness.reply('nav:human');
    expect(result?.handoffReason).toBe('requested:out_of_hours');
    expect(bodies(result)).toContain('de segunda a sábado, das 8h às 18h');
  });

  test('A1.4 bot stays silent while waiting or in human mode, but "menu" brings it back', async () => {
    const harness = createHarness();
    await harness.reply('nav:human');
    expect(await harness.text('alô?')).toBeUndefined();
    const back = await harness.text('menu');
    expect(back?.mode).toBe('bot');
    harness.setMode('human');
    expect(await harness.text('menu')).toBeUndefined();
  });

  test('A1.1 a greeting while browsing packages shows the menu again instead of "not understood"', async () => {
    const harness = createHarness();
    await harness.text('oi');
    await harness.reply('menu:o1');
    const result = await harness.text('Olá');
    expect(result?.state).toBe('menu');
    expect(bodies(result)).not.toContain('não entendi');
  });

  test('A1.5 "voltar" in the middle of a flow returns to the menu', async () => {
    const harness = createHarness();
    await harness.reply('menu:o4');
    const result = await harness.text('Voltar');
    expect(result?.state).toBe('menu');
  });

  test('A3.2 packages show price, quote-only label and the reserve button', async () => {
    const harness = createHarness();
    await harness.text('oi');
    expect(bodies(await harness.reply('menu:o2'))).toContain('Valor sob consulta');
    const details = await harness.reply('pkg:p2');
    const actions = details?.replies[1];
    expect(actions?.kind).toBe('buttons');
    if (actions?.kind === 'buttons') expect(actions.options.map((option) => option.id)).toContain('reserve:p2');
  });

  test('A4.1 reservation request collects the data and creates a pending request', async () => {
    const harness = createHarness();
    await harness.text('oi');
    await harness.reply('menu:o1');
    await harness.reply('pkg:p1');
    await harness.reply('reserve:p1');
    expect(bodies(await harness.text('32/13'))).toContain('Não consegui entender essa data');
    expect(bodies(await harness.text('01/01/2020'))).toContain('Essa data não dá certo');
    await harness.text('12/12');
    expect(bodies(await harness.text('11/12'))).toContain('Essa data não dá certo');
    await harness.text('14/12');
    await harness.text('4 pessoas');
    await harness.reply('name:profile');
    await harness.text('Vamos levar um cachorro');
    const done = await harness.reply('nav:confirm');
    expect(bodies(done)).toContain('R-0001');
    expect(harness.reservations[0]).toEqual({
      kind: 'lodging', packageId: 'p1', guestName: 'Maria Silva', checkIn: '2026-12-12', checkOut: '2026-12-14', guests: 4, notes: 'Vamos levar um cachorro',
    });
  });

  test('A2.2 and A2.3 advance order only offers dishes served that day and records the order', async () => {
    const harness = createHarness();
    await harness.text('oi');
    await harness.reply('menu:o3');
    await harness.reply('order:start');
    await harness.text('08/12');
    expect(bodies(await harness.text('20:00'))).toContain('horário');
    await harness.text('12:30');
    const items = await harness.text('2');
    const list = items?.replies[0];
    if (list?.kind === 'list') expect(list.options.map((option) => option.id)).toEqual(['item:m1']);
    await harness.reply('item:m1');
    await harness.reply('qty:2');
    await harness.reply('order:finish');
    const summary = await harness.reply('nav:skip');
    expect(bodies(summary)).toContain('R$ 178,00');
    const done = await harness.reply('nav:confirm');
    expect(bodies(done)).toContain('P-0001');
    expect(harness.orders[0]?.items).toEqual([{ menuItemId: 'm1', quantity: 2 }]);
    expect(harness.orders[0]?.scheduledFor).toBe('2026-12-08');
  });
});
