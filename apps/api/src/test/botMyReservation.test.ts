// Copyright (c) 2026 Ada Technology — Reservada. Author: Anderson Fernandes. Proprietary, all rights reserved.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test';
import { desc, eq } from 'drizzle-orm';

import { database } from '@/infra/database/connection';
import { advanceOrders, auditEvents, cancellationRequests, reservations, tenants } from '@/infra/database/schema';
import { createReservadaCatalogModule } from '@/modules/catalog/catalogModule';
import { PackagesService } from '@/modules/catalog/packages.service';
import type { ReservationKind } from '@/modules/reservations/reservation.types';

import { bodiesOf, createChatOpener, optionIdsOf, type BotChat } from './botChatHarness';
import { createTestContext, HOOK_TIMEOUT_MILLISECONDS, type SentMessage, type TestContext } from './testApplication';

// The dates below were written for Monday 2026-12-07 (stays Friday 11/12 to Sunday 13/12). The bot also reads the real clock,
// so everything moves by whole weeks to the first Monday on or after today in São Paulo: weekdays and the relative order stay the same.
const BASE_MONDAY = Date.UTC(2026, 11, 7);
const MILLISECONDS_PER_DAY = 86_400_000;
const todayInSaoPaulo = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const [todayYear = 0, todayMonth = 1, todayDay = 1] = todayInSaoPaulo.split('-').map(Number);
const DAYS_SHIFT = Math.max(0, Math.ceil((Date.UTC(todayYear, todayMonth - 1, todayDay) - BASE_MONDAY) / MILLISECONDS_PER_DAY / 7)) * 7;
const MONDAY_10_AM_SAO_PAULO = new Date(BASE_MONDAY + DAYS_SHIFT * MILLISECONDS_PER_DAY + 13 * 3_600_000);

const day = (iso: string): string => new Date(Date.parse(`${iso}T00:00:00Z`) + DAYS_SHIFT * MILLISECONDS_PER_DAY).toISOString().slice(0, 10);
const brFull = (iso: string): string => day(iso).split('-').reverse().join('/');
const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const shortRange = (from: string, to: string): string => `${Number(day(from).slice(8))}–${Number(day(to).slice(8))} ${MONTHS[Number(day(to).slice(5, 7)) - 1]}`;
const shortDay = (iso: string): string => `${Number(day(iso).slice(8))} ${MONTHS[Number(day(iso).slice(5, 7)) - 1]}`;
const brDay = (dayAndMonth: string): string => brFull(`2026-${dayAndMonth.split('/').reverse().join('-')}`).slice(0, 5);

setDefaultTimeout(30_000);

let context: TestContext;
let tenantId = '';
const openChat = createChatOpener({ getContext: () => context, phonePrefix: '55009970' });
// Mobile numbers exist with and without the ninth digit (55 + area code + 8 digits starting 6-9).
const openWithoutNinthDigit = createChatOpener({ getContext: () => context, phonePrefix: '55118123' });
const lastOf = (messages: readonly SentMessage[]): SentMessage | undefined => messages.at(-1);

const LODGING_OPTIONS = ['reschedule', 'companions', 'cancel', 'orders', 'directions', 'human', 'new', 'back'];
const TABLE_OPTIONS = ['reschedule', 'directions', 'human', 'new', 'back'];
const EVENT_OPTIONS = ['companions', 'cancel', 'directions', 'human', 'new', 'back'];

type Booking = {
  readonly kind?: ReservationKind;
  readonly checkIn: string;
  readonly checkOut: string | null;
  readonly isConfirmed?: boolean;
  readonly time?: string;
  readonly guests?: number;
  readonly packageId?: string;
};

beforeAll(async () => {
  context = await createTestContext({ now: () => MONDAY_10_AM_SAO_PAULO });
  const [tenant] = await database.select({ id: tenants.id }).from(tenants);
  tenantId = tenant?.id ?? '';
}, 30_000);
afterAll(async () => { await context.stop(); }, HOOK_TIMEOUT_MILLISECONDS);

let packageCounter = 0;

// Each booking gets a unit of its own (the database refuses two confirmed ones on the same dates); `packageId` shares one on purpose.
async function newPackage(name = 'Casa do Lago'): Promise<string> {
  packageCounter += 1;
  const input = { category: 'lodging' as const, priceCents: 45_000, priceNote: '', includes: '', capacity: '6', notes: '', position: packageCounter, isPaused: false };
  return (await new PackagesService(createReservadaCatalogModule(database)).create({ tenantId, input: { ...input, name } })).id;
}

async function book(chat: BotChat, booking: Booking): Promise<{ readonly code: string; readonly id: string }> {
  const kind = booking.kind ?? 'lodging';
  const created = await context.application.services.reservationsService.create({
    tenantId, channel: 'whatsapp',
    input: {
      kind, packageId: kind === 'restaurant' ? null : booking.packageId ?? await newPackage(), guestName: 'Maria Silva', guestPhone: `+${chat.phone}`, guestEmail: null,
      checkIn: booking.checkIn, checkOut: booking.checkOut, guests: booking.guests ?? 2, reservedTime: booking.time ?? null, notes: '',
    },
  });
  if (booking.isConfirmed) await database.update(reservations).set({ status: 'confirmed' }).where(eq(reservations.id, created.id));
  return { code: created.code, id: created.id };
}

const stay = (overrides: Partial<Booking> = {}): Booking => ({ checkIn: day('2026-12-11'), checkOut: day('2026-12-13'), ...overrides });

describe('menu entry: "Minha reserva"', () => {
  test('a number without a reservation gets the plain menu, no mention and no "Minha reserva"', async () => {
    const chat = openChat();
    const replies = await chat.text('oi');
    expect(bodiesOf(replies)).not.toContain('Vi que você tem uma reserva');
    expect(optionIdsOf(lastOf(replies))).not.toContain('my_reservation');
    expect(optionIdsOf(lastOf(replies))[0]).toBe('lodging_packages');
  });

  test('exactly one reservation is mentioned with dates and package, and "Minha reserva" comes first', async () => {
    const chat = openChat();
    await book(chat, stay());
    const replies = await chat.text('oi');
    expect(bodiesOf(replies)).toContain(`Vi que você tem uma reserva para ${shortRange('2026-12-11', '2026-12-13')} (Casa do Lago)`);
    expect(optionIdsOf(lastOf(replies))).toEqual(['my_reservation', 'lodging_packages', 'event_packages', 'restaurant_menu', 'advance_order', 'reservation_request', 'site_link', 'faq', 'human', 'language']);
    expect(lastOf(replies)?.options[0]?.title).toBe('🧳 Minha reserva');
    expect(optionIdsOf(lastOf(await chat.text('menu')))[0]).toBe('my_reservation');
  });

  test('several reservations: "Minha reserva" first, no mention', async () => {
    const chat = openChat();
    await book(chat, stay());
    await book(chat, { checkIn: day('2026-12-20'), checkOut: day('2026-12-22'), packageId: await newPackage('Chalé da Serra') });
    const replies = await chat.text('oi');
    expect(bodiesOf(replies)).not.toContain('Vi que você tem uma reserva');
    expect(optionIdsOf(lastOf(replies))[0]).toBe('my_reservation');
  });

  test('past, cancelled and other numbers\' reservations do not count; one ending today still does', async () => {
    const past = openChat();
    await book(past, { checkIn: day('2026-12-01'), checkOut: day('2026-12-06') });
    const cancelled = openChat();
    const { id } = await book(cancelled, stay());
    await database.update(reservations).set({ status: 'cancelled' }).where(eq(reservations.id, id));
    for (const chat of [past, cancelled]) expect(optionIdsOf(lastOf(await chat.text('oi')))).not.toContain('my_reservation');
    const endsToday = openChat();
    await book(endsToday, { checkIn: day('2026-12-05'), checkOut: day('2026-12-07') });
    expect(optionIdsOf(lastOf(await endsToday.text('oi')))[0]).toBe('my_reservation');
  });

  test('a reservation saved with the ninth digit is found from the number without it', async () => {
    const chat = openWithoutNinthDigit();
    const withNinth = `55119${chat.phone.slice(4)}`;
    await context.application.services.reservationsService.create({
      tenantId, channel: 'whatsapp',
      input: { kind: 'lodging', packageId: await newPackage(), guestName: 'Maria Silva', guestPhone: `+${withNinth}`, guestEmail: null, checkIn: day('2026-12-11'), checkOut: day('2026-12-13'), guests: 2, reservedTime: null, notes: '' },
    });
    expect(optionIdsOf(lastOf(await chat.text('oi')))[0]).toBe('my_reservation');
  });
});

describe('summary of the reservation', () => {
  test('one reservation: summary in blocks, code alone in monospace, then the options of a stay', async () => {
    const chat = openChat();
    const { code } = await book(chat, stay({ guests: 3 }));
    await chat.text('oi');
    const replies = await chat.tap('my_reservation', 'list');
    const summary = replies[0]?.body ?? '';
    expect(summary).toContain('*Sua reserva*');
    expect(summary).toContain('🏡 Hospedagem');
    expect(summary).toContain('Casa do Lago');
    expect(summary).toContain(`Entrada: sexta-feira, ${brFull('2026-12-11')}`);
    expect(summary).toContain(`Saída: domingo, ${brFull('2026-12-13')}`);
    expect(summary).toContain('2 noites');
    expect(summary).toContain('3 adultos');
    expect(summary).toContain('Acompanhantes informados: 0');
    expect(summary).toContain('Aguardando a confirmação da equipe');
    expect(summary).not.toContain(code);
    expect(replies[1]?.body).toBe(`\`\`\`${code}\`\`\``);
    expect(optionIdsOf(lastOf(replies))).toEqual(LODGING_OPTIONS);
    expect(lastOf(replies)?.options.every((option) => Array.from(option.title).length <= 24)).toBe(true);
  });

  test('several reservations: a list with code, type and dates; picking one shows it', async () => {
    const chat = openChat();
    const first = await book(chat, stay({ isConfirmed: true }));
    const second = await book(chat, { checkIn: day('2026-12-15'), checkOut: null, kind: 'restaurant', time: '12:00' });
    await chat.text('oi');
    const list = lastOf(await chat.tap('my_reservation', 'list'));
    expect(optionIdsOf(list)).toEqual([first.code, second.code]);
    expect(list?.options[0]?.description).toContain(shortRange('2026-12-11', '2026-12-13'));
    expect(list?.options[0]?.description).toContain('Casa do Lago');
    expect(list?.options[1]?.description).toContain(`${shortDay('2026-12-15')} às 12:00`);
    const picked = await chat.tap(second.code, 'list');
    expect(picked[0]?.body).toContain('🍽️ Mesa no restaurante');
    expect(picked[0]?.body).toContain('Horário: 12:00');
    expect(optionIdsOf(lastOf(picked))).toEqual(TABLE_OPTIONS);
  });

  test('an event offers companions but no change of date; "Voltar" returns to the menu', async () => {
    const chat = openChat();
    await book(chat, { kind: 'event', checkIn: day('2026-12-19'), checkOut: null, guests: 5 });
    await chat.text('oi');
    const replies = await chat.tap('my_reservation', 'list');
    expect(optionIdsOf(lastOf(replies))).toEqual(EVENT_OPTIONS);
    const menu = await chat.tap('back', 'list');
    expect(optionIdsOf(lastOf(menu))[0]).toBe('my_reservation');
  });

  test('"Voltar" with several reservations returns to the list; "Nova reserva" shows the main menu', async () => {
    const chat = openChat();
    await book(chat, stay());
    await book(chat, { checkIn: day('2026-12-20'), checkOut: day('2026-12-22') });
    await chat.text('oi');
    const list = await chat.tap('my_reservation', 'list');
    const picked = await chat.tap(lastOf(list)?.options[0]?.id ?? '', 'list');
    expect(optionIdsOf(lastOf(await chat.tap('back', 'list')))).toHaveLength(2);
    await chat.tap(lastOf(list)?.options[0]?.id ?? '', 'list');
    expect(picked.length).toBeGreaterThan(0);
    const menu = await chat.tap('new', 'list');
    expect(optionIdsOf(lastOf(menu))).toContain('reservation_request');
  });
});

describe('Trocar data', () => {
  async function openOptions(chat: BotChat): Promise<void> {
    await chat.text('oi');
    await chat.tap('my_reservation', 'list');
  }

  test('lodging happy path: asks the dates, confirms with weekday, shows before and after, applies and records the origin', async () => {
    const chat = openChat();
    const { code, id } = await book(chat, stay({ isConfirmed: true }));
    await openOptions(chat);
    expect(bodiesOf(await chat.tap('reschedule', 'list'))).toContain(`Hoje ela está para ${shortRange('2026-12-11', '2026-12-13')}`);
    expect(bodiesOf(await chat.text(brDay('18/12')))).toContain(`Entrada na sexta-feira, ${brFull('2026-12-18')}`);
    const summary = await chat.text(brDay('20/12'));
    expect(bodiesOf(summary)).toContain('*Troca de data*');
    expect(bodiesOf(summary)).toContain(`Entrada: sexta-feira, ${brFull('2026-12-11')}`);
    expect(bodiesOf(summary)).toContain(`Entrada: sexta-feira, ${brFull('2026-12-18')}`);
    expect(optionIdsOf(lastOf(summary))).toEqual(['confirm', 'fix', 'cancel']);
    const done = await chat.tap('confirm');
    expect(bodiesOf(done)).toContain('troquei a data da sua reserva');
    expect(bodiesOf(done)).toContain(shortRange('2026-12-18', '2026-12-20'));
    expect(bodiesOf(done)).toContain('continua confirmada');
    expect(bodiesOf(done)).toContain(`\`\`\`${code}\`\`\``);
    const [row] = await database.select().from(reservations).where(eq(reservations.id, id));
    expect(row).toMatchObject({ checkIn: day('2026-12-18'), checkOut: day('2026-12-20'), status: 'confirmed', guestRescheduleCount: 1 });
    const [audit] = await database.select().from(auditEvents).where(eq(auditEvents.targetId, id)).orderBy(desc(auditEvents.createdAt));
    expect(audit?.action).toBe('reservation.rescheduled_by_guest');
    expect(audit?.metadata).toMatchObject({ origin: 'whatsapp', changes: [{ field: 'checkIn', from: day('2026-12-11'), to: day('2026-12-18') }, { field: 'checkOut', from: day('2026-12-13'), to: day('2026-12-20') }] });
  });

  test('"Corrigir" asks the dates again and "Cancelar" leaves the reservation as it was', async () => {
    const chat = openChat();
    const { id } = await book(chat, stay());
    await openOptions(chat);
    await chat.tap('reschedule', 'list');
    await chat.text(brDay('18/12'));
    await chat.text(brDay('20/12'));
    expect(bodiesOf(await chat.tap('fix'))).toContain('data de entrada');
    await chat.text(brDay('21/12'));
    await chat.text(brDay('23/12'));
    const cancelled = await chat.tap('cancel');
    expect(bodiesOf(cancelled)).toContain('deixei a reserva como estava');
    expect(optionIdsOf(lastOf(cancelled))).toEqual(LODGING_OPTIONS);
    const [row] = await database.select().from(reservations).where(eq(reservations.id, id));
    expect(row).toMatchObject({ checkIn: day('2026-12-11'), checkOut: day('2026-12-13'), guestRescheduleCount: 0 });
  });

  test('too late: the deadline text and back to the options, nothing changes', async () => {
    const chat = openChat();
    await book(chat, { checkIn: day('2026-12-08'), checkOut: day('2026-12-10') });
    await openOptions(chat);
    const replies = await chat.tap('reschedule', 'list');
    expect(bodiesOf(replies)).toContain('até 2 dias antes da entrada');
    expect(optionIdsOf(lastOf(replies))).toEqual(LODGING_OPTIONS);
  });

  test('limit of changes reached: says how many are allowed', async () => {
    const chat = openChat();
    const { id } = await book(chat, stay());
    await database.update(reservations).set({ guestRescheduleCount: 2 }).where(eq(reservations.id, id));
    await openOptions(chat);
    expect(bodiesOf(await chat.tap('reschedule', 'list'))).toContain('já usou as 2 trocas permitidas');
  });

  test('unavailable dates are refused before the summary and asked again; invalid ones too', async () => {
    const shared = await newPackage();
    const taken = openChat();
    await book(taken, { checkIn: day('2026-12-18'), checkOut: day('2026-12-20'), isConfirmed: true, packageId: shared });
    const chat = openChat();
    await book(chat, stay({ packageId: shared }));
    await openOptions(chat);
    await chat.tap('reschedule', 'list');
    await chat.text(brDay('19/12'));
    const refused = await chat.text(brDay('21/12'));
    expect(bodiesOf(refused)).toContain('não estão livres');
    expect(bodiesOf(refused)).not.toContain('*Troca de data*');
    expect(bodiesOf(refused)).toContain('data de entrada');
    await chat.text(brDay('11/12'));
    const same = await chat.text(brDay('13/12'));
    expect(bodiesOf(same)).toContain('Escolha datas diferentes das atuais');
    await chat.text(brDay('25/12'));
    expect(bodiesOf(await chat.text(brDay('27/12')))).toContain('*Troca de data*');
  });

  test('the third refused attempt calls the team', async () => {
    const shared = await newPackage();
    const taken = openChat();
    await book(taken, { checkIn: day('2026-12-18'), checkOut: day('2026-12-20'), isConfirmed: true, packageId: shared });
    const chat = openChat();
    await book(chat, stay({ packageId: shared }));
    await openOptions(chat);
    await chat.tap('reschedule', 'list');
    for (let attempt = 0; attempt < 2; attempt += 1) {
      await chat.text(brDay('18/12'));
      expect(bodiesOf(await chat.text(brDay('20/12')))).toContain('não estão livres');
    }
    await chat.text(brDay('18/12'));
    expect(bodiesOf(await chat.text(brDay('20/12')))).toMatch(/equipe/);
  });

  test('a table moves to another day and hour inside the opening hours', async () => {
    const chat = openChat();
    const { id } = await book(chat, { kind: 'restaurant', checkIn: day('2026-12-15'), checkOut: null, time: '12:00', guests: 4 });
    await openOptions(chat);
    expect(bodiesOf(await chat.tap('reschedule', 'list'))).toContain('Para qual dia você quer a mesa');
    expect(bodiesOf(await chat.text(brDay('16/12')))).toContain(`Mesa na quarta-feira, ${brFull('2026-12-16')}`);
    expect(bodiesOf(await chat.text('20:00'))).toContain('não atende');
    const summary = await chat.text('13:00');
    expect(bodiesOf(summary)).toContain('Horário: 12:00');
    expect(bodiesOf(summary)).toContain('Horário: 13:00');
    await chat.tap('confirm');
    const [row] = await database.select().from(reservations).where(eq(reservations.id, id));
    expect(row).toMatchObject({ checkIn: day('2026-12-16'), reservedTime: '13:00', guestRescheduleCount: 1 });
  });

  test('the global commands keep working inside the change of date', async () => {
    const chat = openChat();
    await book(chat, stay());
    await openOptions(chat);
    await chat.tap('reschedule', 'list');
    await chat.text(brDay('18/12'));
    const back = await chat.text('voltar');
    expect(bodiesOf(back)).toContain('data de entrada');
    expect(bodiesOf(await chat.text('sair'))).toContain('Cancelei por aqui');
    expect(bodiesOf(await chat.text('oi'))).toContain('Que bom te ver de novo');
  });
});

describe('the other options', () => {
  test('Acompanhantes sends the guest area link, no personal data is asked in the chat', async () => {
    const chat = openChat();
    await book(chat, stay());
    await chat.text('oi');
    await chat.tap('my_reservation', 'list');
    const replies = await chat.tap('companions', 'list');
    const link = replies.find((message) => message.kind === 'cta_url');
    expect(link?.link?.displayText).toBe('Minha área');
    expect(link?.link?.url).toMatch(/\/conta\?vincular=\w+$/);
    expect(bodiesOf(replies)).not.toMatch(/nome|CPF|idade/i);
    expect(optionIdsOf(lastOf(replies))).toEqual(['menu', 'human', 'thanks']);
  });

  test('Cancelar reserva never cancels in the chat: it sends the guest area link, where the signed-in account proves who asks', async () => {
    const chat = openChat();
    await book(chat, stay());
    await chat.text('oi');
    await chat.tap('my_reservation', 'list');
    const statusesBefore = JSON.stringify((await database.select({ id: reservations.id, status: reservations.status }).from(reservations)).sort((a, b) => a.id.localeCompare(b.id)));
    const replies = await chat.tap('cancel', 'list');
    const link = replies.find((message) => message.kind === 'cta_url');
    expect(link?.link?.displayText).toBe('Minha área');
    expect(link?.link?.url).toMatch(/\/conta/);
    expect(bodiesOf(replies)).toMatch(/entre na sua área do hóspede/i);
    expect((await database.select().from(cancellationRequests))).toHaveLength(0);
    expect(JSON.stringify((await database.select({ id: reservations.id, status: reservations.status }).from(reservations)).sort((a, b) => a.id.localeCompare(b.id)))).toBe(statusesBefore);
  });

  test('Pedir pratos reuses the order flow with the days of the stay, the name and the people already filled in', async () => {
    const chat = openChat();
    const { id } = await book(chat, stay({ guests: 3 }));
    await chat.text('oi');
    await chat.tap('my_reservation', 'list');
    const days = lastOf(await chat.tap('orders', 'list'));
    expect(optionIdsOf(days)).toEqual([day('2026-12-11'), day('2026-12-12'), day('2026-12-13')]);
    expect(days?.body).toContain('Em qual dia da sua estadia');
    expect(bodiesOf(await chat.tap(day('2026-12-11'), 'list'))).toContain(`Pedido na sexta-feira, ${brFull('2026-12-11')}`);
    const categories = await chat.text('12:30');
    expect(bodiesOf(categories)).not.toContain('Para quantas pessoas');
    const items = await chat.tap(optionIdsOf(lastOf(categories))[0] ?? '', 'list');
    await chat.tap(optionIdsOf(lastOf(items))[0] ?? '', 'list');
    await chat.tap('1');
    await chat.tap('finish');
    await chat.tap('skip');
    const summary = await chat.tap('skip');
    expect(bodiesOf(summary)).toContain('*Resumo do pedido*');
    expect(bodiesOf(summary)).toContain('3 pessoas');
    expect(bodiesOf(summary)).toContain('Maria Silva');
    expect(bodiesOf(await chat.tap('confirm'))).toMatch(/```PED-\w+```/);
    const [order] = await database.select().from(advanceOrders).where(eq(advanceOrders.reservationId, id));
    expect(order).toMatchObject({ scheduledFor: day('2026-12-11'), people: 3, customerName: 'Maria Silva' });
  });

  test('a normal order after a stay order starts clean (not tied to the stay)', async () => {
    const chat = openChat();
    await book(chat, stay());
    await chat.text('oi');
    await chat.tap('my_reservation', 'list');
    await chat.tap('orders', 'list');
    await chat.text('sair');
    await chat.text('oi');
    const first = await chat.tap('advance_order', 'list');
    expect(bodiesOf(first)).toContain('Para qual dia é o pedido');
  });

  test('Como chegar: a confirmed reservation gets the native location, a pending one is told it comes after the confirmation', async () => {
    const [tenant] = await database.select({ siteSettings: tenants.siteSettings }).from(tenants).where(eq(tenants.id, tenantId));
    const original = tenant?.siteSettings;
    if (!original) throw new Error('tenant without site settings');
    await database.update(tenants).set({ siteSettings: { ...original, location: { latitude: -23.55, longitude: -46.63, routeUrl: 'https://www.google.com/maps/dir/?api=1&destination=-23.55,-46.63' } } }).where(eq(tenants.id, tenantId));
    try {
      const confirmed = openChat();
      await book(confirmed, stay({ isConfirmed: true }));
      await confirmed.text('oi');
      await confirmed.tap('my_reservation', 'list');
      const place = (await confirmed.tap('directions', 'list')).find((message) => message.kind === 'location');
      expect(place?.location).toMatchObject({ latitude: -23.55, longitude: -46.63 });
      const pending = openChat();
      await book(pending, stay());
      await pending.text('oi');
      await pending.tap('my_reservation', 'list');
      const replies = await pending.tap('directions', 'list');
      expect(replies.some((message) => message.kind === 'location')).toBe(false);
      expect(bodiesOf(replies)).toContain('Assim que a equipe confirmar');
      expect(optionIdsOf(lastOf(replies))).toEqual(LODGING_OPTIONS);
    } finally {
      await database.update(tenants).set({ siteSettings: original }).where(eq(tenants.id, tenantId));
    }
  });

  test('Falar com a equipe hands the conversation to a person', async () => {
    const chat = openChat();
    await book(chat, stay());
    await chat.text('oi');
    await chat.tap('my_reservation', 'list');
    expect(bodiesOf(await chat.tap('human', 'list'))).toMatch(/equipe/);
  });

  test('"cancelar" at the options drops the flow; "menu" shows the menu again', async () => {
    const chat = openChat();
    await book(chat, stay());
    await chat.text('oi');
    await chat.tap('my_reservation', 'list');
    expect(bodiesOf(await chat.text('cancelar'))).toContain('Cancelei por aqui');
    await chat.text('oi');
    await chat.tap('my_reservation', 'list');
    expect(optionIdsOf(lastOf(await chat.text('menu')))[0]).toBe('my_reservation');
  });
});
